import { AppStateData, EntityType } from "../types";
import { entityStores, lifecycle } from "../state/lifecycle";
import { isTopicColor } from "../state/topicColors";
import { topicKey } from "../state/topicNames";
import { dataStores, DB_VERSION, inferSchema, LegacyData, migrateLegacy } from "./schema";
import { legacyLifecycle, schema5Lifecycle } from "./statuses";

export const backupPayload = (data: AppStateData) => ({
  app: "wow-goals" as const,
  schemaVersion: DB_VERSION,
  exportedAt: new Date().toISOString(),
  data,
});
/** Safety copies made before schema 6 were not labelled with their schema. */
export const safetyCopyPayload = (data: LegacyData, schema = inferSchema(data)) => ({
  ...backupPayload(data),
  schemaVersion: schema,
});
const object = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === "object" && !Array.isArray(value);
function fail(message: string): never {
  throw new Error(`Invalid backup: ${message}`);
}
const text = (value: unknown) => typeof value === "string";
const dateTime = (value: unknown) =>
  text(value) && Number.isFinite(Date.parse(value as string));
const day = (value: unknown) =>
  text(value) &&
  /^\d{4}-\d{2}-\d{2}$/.test(value as string) &&
  new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

/** Validate before ANY destructive writes. Also accepts the single user's old exported backup. */
export function parseBackup(raw: unknown): AppStateData {
  // Callers may reuse an input object; keep the returned data independent.
  const { data, version } = validateBackup(raw);
  return migrateLegacy(structuredClone(data), version);
}

export function parseBackupJson(json: string): AppStateData {
  // JSON.parse already allocated a private copy; preserve untouched rows by reference.
  const { data, version } = validateBackup(JSON.parse(json));
  return migrateLegacy(data, version);
}

function validateBackup(raw: unknown): { data: LegacyData; version: number } {
  if (
    !object(raw) ||
    raw.app !== "wow-goals" ||
    ![1, 2, 3, 4, 5, 6, DB_VERSION].includes(raw.schemaVersion) ||
    !object(raw.data)
  )
    fail("wrong app or unsupported schema");
  const data = raw.data;
  // Migration drops routines from older backups, so they are not checked.
  const hadRoutines = raw.schemaVersion < 7;
  for (const store of dataStores) {
    // Migration adds the empty list to older backups.
    if (store === "topics" && raw.schemaVersion < 6) continue;
    if (!Array.isArray(data[store])) fail(`missing ${store}`);
    const ids = new Set();
    for (const row of data[store]) {
      if (!object(row) || !text(row.id) || !row.id.trim() || ids.has(row.id))
        fail(`${store} has an invalid/duplicate ID`);
      ids.add(row.id);
    }
  }
  const allowedStatuses = (type: EntityType): string[] =>
    raw.schemaVersion === 1
      ? ["active", "in_progress", "completed", "discarded"]
      : raw.schemaVersion < 5
        ? [...legacyLifecycle[type], "discarded"]
        : raw.schemaVersion === 5 ? schema5Lifecycle[type] : lifecycle[type];
  for (const type of Object.keys(entityStores) as EntityType[])
    for (const row of data[entityStores[type]]) {
      if (
        ![row.title, row.description].every(text) ||
        !dateTime(row.createdAt) ||
        !dateTime(row.updatedAt)
      )
        fail(`${type} has invalid text/timestamps`);
      if (!allowedStatuses(type).includes(row.status)) fail(`${type} has invalid status`);
      if (row.deadline !== undefined && !day(row.deadline))
        fail("invalid deadline");
      if (type === "project" && raw.schemaVersion >= 2 && !text(row.summary))
        fail("project has no short description");
      if (row.completedAt !== undefined && !dateTime(row.completedAt))
        fail("invalid completion timestamp");
    }
  if (raw.schemaVersion >= 6) validateTopics(data);
  for (const note of data.notes) {
    if (
      note.triagedTo !== undefined &&
      !Object.keys(entityStores)
        .filter((type) => type !== "note")
        .includes(note.triagedTo) &&
      !(hadRoutines && note.triagedTo === "routine")
    )
      fail("invalid conversion type");
    if (note.triagedId !== undefined && !text(note.triagedId))
      fail("invalid conversion reference");
    if (
      note.triagePreviousStatus !== undefined &&
      !(raw.schemaVersion < 5
        ? [...legacyLifecycle.note, "discarded"]
        : schema5Lifecycle.note).includes(note.triagePreviousStatus)
    )
      fail("invalid conversion provenance");
  }
  for (const task of data.tasks) {
    if (
      !Number.isInteger(task.priority) ||
      task.priority < 1 ||
      (raw.schemaVersion >= 2 && task.priority > (raw.schemaVersion >= 5 ? 4 : 3)) ||
      !Number.isInteger(task.postponedCount) ||
      task.postponedCount < 0
    )
      fail("invalid task priority/counter");
    if (task.scheduledFor !== undefined && !day(task.scheduledFor))
      fail("invalid scheduled date");
    if (raw.schemaVersion >= 6 && task.sourceNoteId !== undefined && !text(task.sourceNoteId))
      fail("invalid source note reference");
    if (
      task.legacyPriority !== undefined &&
      (!Number.isInteger(task.legacyPriority) || task.legacyPriority < 1)
    )
      fail("invalid legacy priority");
  }
  for (const goal of data.goals) {
    if (!Array.isArray(goal.metrics) || !goal.metrics.length)
      fail("goal has no metrics");
    const ids = new Set();
    for (const metric of goal.metrics) {
      if (
        !object(metric) ||
        !text(metric.id) ||
        !metric.id ||
        ids.has(metric.id) ||
        !text(metric.name) ||
        !Number.isFinite(metric.current) ||
        !Number.isFinite(metric.target)
      )
        fail("invalid goal metric");
      ids.add(metric.id);
    }
    if (!ids.has(goal.primaryMetricId)) fail("missing primary metric");
  }
  for (const item of data.completions)
    if (
      !(item.entityType === "task" || (hadRoutines && item.entityType === "routine")) ||
      !text(item.entityId) ||
      !day(item.date) ||
      !dateTime(item.completedAt)
    )
      fail("invalid completion");
  for (const review of data.reviews)
    if (
      !/^\d{4}-W\d{2}$/.test(review.weekKey) ||
      ![
        review.inboxCleared,
        review.tasksPrioritized,
        review.weekPlanned,
        review.goalsChecked,
      ].every((v) => typeof v === "boolean") ||
      !text(review.note) ||
      !dateTime(review.createdAt) ||
      (review.revision !== undefined && !text(review.revision))
    )
      fail("invalid review");
  for (const log of data.logs)
    if (
      ![log.action, log.entityType, log.detail].every(text) ||
      !dateTime(log.at)
    )
      fail("invalid log");
  const s = data.settings;
  if (
    !object(s) ||
    s.id !== "settings" ||
    !Number.isInteger(s.dayOffset) ||
    !Number.isInteger(s.dayStartHour) ||
    s.dayStartHour < 0 ||
    s.dayStartHour > 23 ||
    !Number.isFinite(s.soundVolume) ||
    s.soundVolume < 0 ||
    s.soundVolume > 100 ||
    typeof s.showStatus !== "boolean" ||
    !["light", "wow"].includes(s.theme)
  )
    fail("invalid settings");
  if (s.lastBackupAt !== undefined && !dateTime(s.lastBackupAt))
    fail("invalid backup timestamp");
  if (s.reviewDay !== undefined &&
      (!Number.isInteger(s.reviewDay) || s.reviewDay < 0 || s.reviewDay > 6))
    fail("invalid review day");
  if (s.reviewHandledOn !== undefined && !day(s.reviewHandledOn))
    fail("invalid review date");
  if (
    raw.schemaVersion >= 2 &&
    (!Array.isArray(s.focusTaskIds) ||
      s.focusTaskIds.length > 3 ||
      !s.focusTaskIds.every(text) ||
      new Set(s.focusTaskIds).size !== s.focusTaskIds.length)
  )
    fail("invalid focus list");
  if ((raw.schemaVersion === 3 && !["compact", "comfortable"].includes(s.listDensity)) ||
      (raw.schemaVersion >= 4 && s.listDensity !== "comfortable"))
    fail("invalid list density");
  for (const group of ["tasks", "projects"])
    for (const row of data[group]) {
      if (row.goalId !== undefined && !text(row.goalId))
        fail("invalid goal reference");
      if (row.projectId !== undefined && !text(row.projectId))
        fail("invalid project reference");
    }
  // Dangling legacy references can result from permanent deletion. Preserve and report them, never erase their records.
  return { data: data as LegacyData, version: raw.schemaVersion };
}

function validateTopics(data: Record<string, any>) {
  const names = new Set<string>();
  for (const topic of data.topics) {
    if (!text(topic.name) || !dateTime(topic.createdAt) || !dateTime(topic.updatedAt))
      fail("topic has an invalid name/timestamps");
    // Optional: topics saved before colors existed don't have one.
    if (topic.color !== undefined && !isTopicColor(topic.color))
      fail("topic has an invalid color");
    const key = topicKey(topic.name);
    if (!key || names.has(key)) fail("topic has a blank or duplicate name");
    names.add(key);
  }
  for (const note of data.notes) {
    // Unknown topic IDs are kept, like other links to missing items.
    if (
      !Array.isArray(note.topicIds) ||
      !note.topicIds.every(text) ||
      new Set(note.topicIds).size !== note.topicIds.length
    )
      fail("note has invalid topics");
    if (typeof note.pinned !== "boolean") fail("note has an invalid pin");
  }
}

export function danglingReferences(data: AppStateData): number {
  const goals = new Set(data.goals.map((item) => item.id));
  const projects = new Set(data.projects.map((item) => item.id));
  const topics = new Set(data.topics.map((item) => item.id));
  const notes = new Set(data.notes.map((item) => item.id));
  let count = 0;
  for (const note of data.notes)
    count += note.topicIds.filter((id) => !topics.has(id)).length;
  for (const task of data.tasks)
    if (task.sourceNoteId && !notes.has(task.sourceNoteId)) count++;
  for (const rows of [data.tasks, data.projects])
    for (const row of rows)
      if (row.goalId && !goals.has(row.goalId)) count++;
  for (const row of data.tasks)
    if (row.projectId && !projects.has(row.projectId)) count++;
  return count;
}
