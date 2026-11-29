import { AppSettings, AppStateData, ItemStatus } from "../types";
import { logicalDayAt } from "./days";
import { hasRetiredStatuses, mapChangedRows, migrateStatuses, normalizeArchivedStatus } from "./statuses";

export const DB_NAME = "wow-goals-db";
export const DB_VERSION = 7;
/** Data from schemas 1–6 may also have routines, which are only kept in safety copies. */
export type LegacyData = AppStateData & { routines?: unknown[] };

export const dataStores = [
  "notes",
  "topics",
  "tasks",
  "projects",
  "goals",
  "completions",
  "reviews",
  "logs",
] as const;
export const defaultSettings: AppSettings = {
  id: "settings",
  dayOffset: 0,
  dayStartHour: 5,
  soundVolume: 0,
  showStatus: false,
  theme: "light",
  listDensity: "comfortable",
  focusTaskIds: [],
};
export const emptyData = (): AppStateData => ({
  notes: [],
  topics: [],
  tasks: [],
  projects: [],
  goals: [],
  completions: [],
  reviews: [],
  logs: [],
  settings: { ...defaultSettings, focusTaskIds: [] },
});

/** v2/v3 -> current: comfortable is now the only layout. Records stay untouched. */
export function migrateV2(data: AppStateData): AppStateData {
  const settings: AppSettings = { ...defaultSettings, ...data.settings, listDensity: "comfortable" };
  return Object.keys(settings).every((key) => Object.is(
    settings[key as keyof AppSettings], data.settings[key as keyof AppSettings],
  )) ? data : { ...data, settings };
}

/** Single v1 -> v2 transition. Never reinterpret or normalize legacy text/history. */
export function migrateV1(data: AppStateData): AppStateData {
  return migrateV1Rows(data, false);
}

function migrateV1Rows(data: AppStateData, current: boolean): AppStateData {
  const settings = { ...defaultSettings, ...data.settings, focusTaskIds: [] };
  const status = (old: string, target: ItemStatus): ItemStatus => {
    const next = old === "discarded" ? old : target;
    return current ? normalizeArchivedStatus(next) : next;
  };
  const dayString = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const notes = mapChangedRows(data.notes, (row) => {
    const old: string = row.status;
    const nextStatus = status(old, old === "completed" ? "processed" : "inbox");
    const previous = row.triagePreviousStatus;
    const normalized = current && previous ? normalizeArchivedStatus(previous) : previous;
    if (normalized !== previous)
      return { ...row, status: nextStatus, triagePreviousStatus: normalized };
    return nextStatus === row.status ? row : { ...row, status: nextStatus };
  });
  return {
    ...data,
    settings,
    notes,
    tasks: data.tasks.map((row) => {
      const old: string = row.status;
      const next = {
        ...row,
        status: status(old, old === "completed" ? "done" : old === "in_progress" ? "doing" : "open"),
        legacyPriority: row.priority,
        priority: row.priority <= 1 ? 1 : row.priority === 2 ? 2 : 3,
      };
      // The old deadline has already been moved. Preserve it rather than guess its original value.
      if (row.lastPostponedAt) {
        const date = new Date(`${row.lastPostponedAt}T12:00:00`);
        date.setDate(date.getDate() + 1);
        next.scheduledFor = dayString(date);
      }
      return next;
    }),
    projects: data.projects.map((row) => {
      const { isActive, ...fields } = row as typeof row & { isActive?: boolean };
      const old: string = row.status;
      return {
        ...fields,
        status: status(old, old === "completed" ? "done" :
          isActive === false ? "paused" : old === "in_progress" ? "active" : "planned"),
        summary: "",
      };
    }),
    goals: mapChangedRows(data.goals, (row) => {
      const old: string = row.status;
      const nextStatus = status(old, old === "completed" ? "achieved" : "active");
      return nextStatus === row.status ? row : { ...row, status: nextStatus };
    }),
    logs: mapChangedRows(data.logs, (log) => {
      if (log.action === "project-todo") {
        try {
          const detail = JSON.parse(log.detail);
          if (!detail.occurredDay) {
            const date = new Date(log.at);
            if (date.getHours() < settings.dayStartHour)
              date.setDate(date.getDate() - 1);
            detail.occurredDay = dayString(date);
            return { ...log, detail: JSON.stringify(detail) };
          }
        } catch {
          /* Unstructured legacy audit events are retained byte-for-byte. */
        }
      }
      return log;
    }),
  };
}

/**
 * v5 -> v6: Pinned notes become pinned Library notes and Focus tasks move to Now.
 * Never run this on schema 6 or later data: it would pin every Library note.
 */
export function migrateV5(data: AppStateData, now = Date.now()): AppStateData {
  const focused = new Set(data.settings.focusTaskIds);
  const day = logicalDayAt(now, data.settings);
  return {
    ...data,
    topics: [],
    notes: data.notes.map((row) => ({
      ...row,
      topicIds: [],
      // A converted note needs its pin back if its conversion is undone.
      pinned: row.status === "reference" ||
        (!!row.triagedTo && row.triagePreviousStatus === "reference"),
    })),
    tasks: mapChangedRows(data.tasks, (row) =>
      focused.has(row.id) && row.status === "open" &&
      !(row.scheduledFor && row.scheduledFor > day)
        ? { ...row, status: "doing" } : row),
    settings: focused.size ? { ...data.settings, focusTaskIds: [] } : data.settings,
  };
}

const isRoutine = (type?: string) => type === "routine";

/** Whether removing routines would lose anything. */
export const hasRoutineData = (data: LegacyData): boolean =>
  !!data.routines?.length ||
  data.completions.some((row) => isRoutine(row.entityType)) ||
  data.notes.some((row) => isRoutine(row.triagedTo));

/**
 * v6 -> v7: Remove routines, their completions and links from converted notes.
 * Those notes stay archived with their text. Task completions and the log stay.
 */
export function migrateV6({ routines: _routines, ...data }: LegacyData): AppStateData {
  return {
    ...data,
    notes: mapChangedRows(data.notes, (row) => {
      if (!isRoutine(row.triagedTo)) return row;
      const { triagedTo: _to, triagedId: _id, triagePreviousStatus: _status, ...note } = row;
      return note;
    }),
    completions: data.completions.some((row) => isRoutine(row.entityType))
      ? data.completions.filter((row) => !isRoutine(row.entityType)) : data.completions,
  };
}

/** Identify unlabelled v2–v7 data. Schema 4 data without retired statuses is valid as 5. */
export function inferSchema(data: LegacyData): number {
  if (data.topics?.length || data.notes.some((row) => Array.isArray(row.topicIds)))
    return data.routines ? 6 : DB_VERSION;
  const density: string | undefined = data.settings.listDensity;
  if (density === undefined) return 2;
  if (density !== "comfortable") return 3;
  return hasRetiredStatuses(data) ? 4 : 5;
}

/** Build one copy-on-write migration result, keeping the recovery data intact. */
export function migrateLegacy(data: LegacyData, version: number, now?: number): AppStateData {
  if (version >= DB_VERSION) return data;
  return migrateV6(version >= 6 ? migrateV2(data) : migrateV5(
    version === 1 ? migrateV1Rows(data, true) : migrateStatuses(migrateV2(data)), now,
  ));
}
