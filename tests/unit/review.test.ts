import { describe, expect, it } from "vitest";
import { backupPayload, parseBackupJson } from "../../src/db/backup";
import { emptyData } from "../../src/db/schema";
import { Records } from "../../src/db";
import { updateCommand } from "../../src/state/commands";
import { notesToSort, skipNote } from "../../src/state/noteSorting";
import {
  applyLateTaskChoice, isLate, lateTaskChoices, nextMonday, reviewItems, reviewReminderDue,
} from "../../src/state/review";
import { groupTasks } from "../../src/state/taskGroups";
import { captureUndo, undoActionCommand } from "../../src/state/undo";
import type { Goal, Note, Project, Task } from "../../src/types";

const SUNDAY = "2026-11-29";
const at = "2026-10-01T12:00:00.000Z";
const base = { description: "", createdAt: at, updatedAt: at };
const task = (id: string, fields: Partial<Task> = {}): Task =>
  ({ ...base, id, title: id, status: "open", priority: 2, postponedCount: 0, ...fields });
const project = (id: string, fields: Partial<Project> = {}): Project =>
  ({ ...base, id, title: id, status: "active", summary: "", ...fields });
const goal = (id: string, fields: Partial<Goal> = {}): Goal => ({
  ...base, id, title: id, status: "active",
  metrics: [{ id: "m", name: "Progress", current: 0, target: 10 }], primaryMetricId: "m", ...fields,
});
const note = (id: string, createdAt: string, fields: Partial<Note> = {}): Note =>
  ({ ...base, id, title: id, createdAt, status: "inbox", topicIds: [], pinned: false, ...fields });
const review = (tasks: Task[], projects: Project[] = [], goals: Goal[] = []) =>
  reviewItems({ groups: groupTasks(tasks, SUNDAY), projects, goals }, SUNDAY);

describe("review reminder", () => {
  it("shows only on the review day, which is Sunday unless changed, until it's handled", () => {
    expect(reviewReminderDue({}, SUNDAY)).toBe(true);
    expect(reviewReminderDue({}, "2026-11-28")).toBe(false);
    expect(reviewReminderDue({}, "2026-11-30")).toBe(false);
    expect(reviewReminderDue({ reviewHandledOn: SUNDAY }, SUNDAY)).toBe(false);
    expect(reviewReminderDue({ reviewHandledOn: SUNDAY }, "2026-12-06")).toBe(true);
    expect(reviewReminderDue({ reviewDay: 5 }, SUNDAY)).toBe(false);
    expect(reviewReminderDue({ reviewDay: 5 }, "2026-12-04")).toBe(true);
  });

  it("keeps its settings in backups, accepts backups without them and refuses invalid ones", () => {
    const restore = (settings: object) => {
      const data = emptyData();
      return parseBackupJson(JSON.stringify(
        backupPayload({ ...data, settings: { ...data.settings, ...settings } }),
      )).settings;
    };
    expect(restore({ reviewDay: 5, reviewHandledOn: SUNDAY }))
      .toMatchObject({ reviewDay: 5, reviewHandledOn: SUNDAY });
    expect(restore({})).not.toHaveProperty("reviewDay");
    for (const reviewDay of [-1, 7, 1.5, "0", null])
      expect(() => restore({ reviewDay })).toThrow("invalid review day");
    expect(() => restore({ reviewHandledOn: "Sunday" })).toThrow("invalid review date");
  });
});

describe("late tasks", () => {
  it("finds open tasks with a missed date, but not ones for today", () => {
    expect(isLate(task("a", { deadline: "2026-11-28" }), SUNDAY)).toBe(true);
    expect(isLate(task("a", { scheduledFor: "2026-11-28" }), SUNDAY)).toBe(true);
    expect(isLate(task("a", { deadline: SUNDAY, scheduledFor: SUNDAY }), SUNDAY)).toBe(false);
    expect(isLate(task("a", { deadline: "2026-11-28", status: "done" }), SUNDAY)).toBe(false);
  });

  it("moves planned tasks without changing deadlines, and leaves overdue ones to the editor", () => {
    expect(nextMonday(SUNDAY)).toBe("2026-11-30");
    expect(nextMonday("2026-11-30")).toBe("2026-12-07");
    const planned = task("a", { scheduledFor: "2026-11-20", deadline: "2026-12-10", status: "doing" });
    const monday = applyLateTaskChoice(planned, "monday", SUNDAY);
    expect(monday).toMatchObject({
      status: "doing", scheduledFor: "2026-11-30", deadline: "2026-12-10", postponedCount: 1,
    });
    expect(isLate(monday, SUNDAY)).toBe(false);
    const someday = applyLateTaskChoice(planned, "someday", SUNDAY);
    expect(groupTasks([someday], SUNDAY).someday).toHaveLength(1);

    const overdue = task("b", { deadline: "2026-11-20" });
    expect(lateTaskChoices(overdue, SUNDAY)).toEqual(["archive"]);
    expect(() => applyLateTaskChoice(overdue, "someday", SUNDAY)).toThrow("changed in another view");
    expect(() => applyLateTaskChoice(monday, "archive", SUNDAY)).toThrow("changed in another view");
  });

  it("can be undone, without being logged as an undone completion", () => {
    const row = task("a", { scheduledFor: "2026-11-20" });
    const records = (tasks: Task[]) => ({ ...emptyData(), tasks, settings: [], meta: [] }) as Records;
    const changes = updateCommand(records([row]), "task", "a",
      (current: Task) => applyLateTaskChoice(current, "someday", SUNDAY), SUNDAY);
    const undo = captureUndo("Moved", records([row]), changes)!;
    const restored = undoActionCommand(records([undo.updates[0].after as Task]), undo, SUNDAY);
    expect(restored).toEqual([
      { store: "tasks", row },
      { store: "logs", row: expect.objectContaining({ action: "undo", entityType: "task" }) },
    ]);
  });
});

describe("review items", () => {
  it("finds each goal's next step through tasks, projects and TODOs, but not Someday", () => {
    const { goals } = review(
      [
        task("Direct", { goalId: "direct" }),
        task("Through project", { projectId: "p" }),
        task("Own goal wins", { projectId: "other", goalId: "direct" }),
        task("Dream", { goalId: "dream", status: "someday" }),
      ],
      [
        project("p", { goalId: "project" }),
        project("other", { goalId: "none" }),
        project("todo", { goalId: "todo", description: "[x] Finished\n[ ] Write copy" }),
        project("closed", { goalId: "none", status: "archived", description: "[ ] Old" }),
      ],
      ["direct", "project", "todo", "dream", "none"].map((id) => goal(id))
        .concat(goal("done", { status: "achieved" })),
    );
    expect(goals.map(({ goal, step }) => [goal.id, step])).toEqual([
      ["direct", "Direct"], ["project", "Through project"], ["todo", "Write copy"],
      ["dream", undefined], ["none", undefined],
    ]);
  });

  it("lists stuck and overdue projects, but doesn't call planned or finished ones stuck", () => {
    const { projects } = review(
      [task("t", { projectId: "moving" }), task("later", { projectId: "someday", status: "someday" })],
      [
        project("moving"), project("stuck"), project("someday"),
        project("todo", { description: "Plain TODO" }),
        project("overdue", { description: "[ ] Left", deadline: "2026-11-28" }),
        project("planned", { status: "planned" }),
        project("done", { status: "done", deadline: "2026-11-01" }),
      ],
    );
    expect(projects.map(({ project, overdue, stuck }) => [project.id, overdue, stuck])).toEqual([
      ["stuck", false, true], ["someday", false, true], ["overdue", true, false],
    ]);
  });

  it("lists the next 7 days once per item, in date order and without late tasks", () => {
    const { late, upcoming } = review(
      [
        task("Last day", { scheduledFor: "2026-12-06", status: "someday" }),
        task("Too far", { deadline: "2026-12-07" }),
        task("Today", { scheduledFor: SUNDAY }),
        task("Both", { deadline: "2026-12-03", scheduledFor: "2026-12-01" }),
        task("Same day", { deadline: "2026-12-02", scheduledFor: "2026-12-02" }),
        task("Late", { deadline: "2026-12-01", scheduledFor: "2026-11-01" }),
      ],
      [project("Launch", { deadline: "2026-11-30", status: "planned" })],
    );
    expect(late.map(({ id }) => id)).toEqual(["Late"]);
    expect(upcoming.map(({ id, day, kind }) => [id, day, kind])).toEqual([
      ["Launch", "2026-11-30", "Due"], ["Both", "2026-12-01", "Planned"],
      ["Same day", "2026-12-02", "Due"], ["Last day", "2026-12-06", "Planned"],
    ]);
  });
});

describe("sorting notes", () => {
  const notes = [6, 2, 4, 1, 3, 5].map((n) => note(`n${n}`, `2026-10-0${n}T12:00:00.000Z`));

  it("offers the 5 oldest unsorted notes", () => {
    const others = [
      note("library", "2026-09-01T12:00:00.000Z", { status: "reference" }),
      note("converted", "2026-09-01T12:00:00.000Z", { triagedTo: "task" }),
    ];
    expect(notesToSort([...others, ...notes], [])).toEqual(["n1", "n2", "n3", "n4", "n5"]);
  });

  it("puts skipped notes last, in the order they were skipped, and forgets sorted ones", () => {
    let skipped = skipNote(notes, ["gone"], "n2");
    skipped = skipNote(notes, skipped, "n1");
    expect(skipped).toEqual(["n2", "n1"]);
    expect(notesToSort(notes, skipped)).toEqual(["n3", "n4", "n5", "n6", "n2"]);
    expect(skipNote(notes, skipped, "n2")).toEqual(["n1", "n2"]);
  });
});
