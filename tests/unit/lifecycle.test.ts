import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  completionsForDay, defaultFilters, filterLabel, filterOptions, isOpen, lifecycle, savedStatusFilter,
  sortNotes, sortRoutines, statusActionLabel, statusLabel,
} from "../../src/state/lifecycle";
import { migrateLegacy } from "../../src/db/schema";
import { completeTaskCommand, triageCommand, undoTriageCommand, applyChanges } from "../../src/state/commands";
import { Records } from "../../src/db";
import { AppStateData, ItemStatus } from "../../src/types";
import { legacyFixture } from "../fixtures/legacy";

const data = () => migrateLegacy(legacyFixture() as unknown as AppStateData, 1);
const records = (state: AppStateData) => ({ ...state, settings: [state.settings], meta: [] }) as Records;

describe("simplified lifecycle", () => {
  it("offers exactly the requested views, including All items, without aggregate duplicates", () => {
    const labels = (key: keyof typeof defaultFilters) => filterOptions(key).map(value => filterLabel(key, value));
    expect(labels("library")).toEqual(["Active", "Archived", "All items"]);
    expect(labels("tasks")).toEqual(["Open", "Completed", "Archived", "All items"]);
    expect(labels("projects")).toEqual(["Planned", "Active", "Completed", "Archived", "All items"]);
    expect(labels("goals")).toEqual(["Active", "Completed", "Archived", "All items"]);
    expect(labels("routines")).toEqual(["On", "Completed", "Archived", "All items"]);
    expect(defaultFilters).toEqual({ library: "reference", tasks: "actionable", projects: "planned", goals: "active", routines: "enabled" });
    for (const statuses of Object.values(lifecycle))
      expect(statuses.some(status => ["discarded", "paused", "processed"].includes(status))).toBe(false);
  });

  it("keeps valid saved views and maps retired filters without exposing Trash", () => {
    expect(savedStatusFilter("tasks", "done")).toBe("done");
    for (const retired of ["open", "doing", "someday"])
      expect(savedStatusFilter("tasks", retired)).toBe("actionable");
    expect(savedStatusFilter("tasks", "all")).toBe("all");
    expect(savedStatusFilter("tasks", "actionable")).toBe("actionable");
    expect(savedStatusFilter("projects", "actionable")).toBe("planned");
    expect(savedStatusFilter("tasks", "discarded")).toBe("archived");
    expect(savedStatusFilter("projects", "paused")).toBe("archived");
    expect(savedStatusFilter("routines", "paused")).toBe("archived");
    expect(savedStatusFilter("routines", "completed-today")).toBe("completed-today");
    expect(savedStatusFilter("goals", "invalid")).toBe("active");
  });

  it("keeps pinned notes on top without treating every Library note as pinned", () => {
    const note = data().notes[0];
    const rows = [
      { ...note, id: "new", status: "reference" as ItemStatus, createdAt: "2026-11-13T12:00:00Z" },
      { ...note, id: "archived", status: "archived" as ItemStatus, pinned: true },
      { ...note, id: "pin", status: "reference" as ItemStatus, pinned: true },
    ];
    expect(sortNotes(rows).map(row => row.id)).toEqual(["pin", "new", "archived"]);
    expect(statusLabel("reference")).toBe("Library");
    expect(statusLabel("achieved")).toBe("Completed");
  });

  it("treats Now, Next and Someday as open, but not Archived or Completed", () => {
    expect(isOpen({ status: "open" })).toBe(true);
    expect(isOpen({ status: "doing" })).toBe(true);
    expect(isOpen({ status: "someday" })).toBe(true);
    expect(isOpen({ status: "archived" })).toBe(false);
    expect(isOpen({ status: "done" })).toBe(false);
    const state = data();
    const task = state.tasks[0];
    task.status = "archived";
    expect(() => completeTaskCommand(records(state), task.id, "2026-11-13")).toThrow("Unarchive");
  });

  it("derives routine Completed from today's history, never from a permanent status", () => {
    const state = data();
    const routine = state.routines[0];
    const completions = [{
      id: "today", entityType: "routine" as const, entityId: routine.id,
      date: "2026-11-13", completedAt: "2026-11-13T12:00:00Z",
    }];
    const ids = (day: string) => completionsForDay(completions, day).routines;
    expect(sortRoutines(state.routines, ids("2026-11-13"), "enabled")).toEqual([]);
    expect(sortRoutines(state.routines, ids("2026-11-13"), "completed-today")).toEqual([routine]);
    expect(sortRoutines(state.routines, ids("2026-11-14"), "enabled")).toEqual([routine]);
    expect(sortRoutines(state.routines, ids("2026-11-14"), "completed-today")).toEqual([]);
    routine.status = "archived";
    expect(sortRoutines(state.routines, ids("2026-11-13"), "completed-today")).toEqual([]);
    expect(sortRoutines(state.routines, ids("2026-11-13"), "all")).toHaveLength(2);
    expect(completions).toHaveLength(1);
  });

  it("archives converted pinned notes while preserving their link and undo destination", () => {
    const state = data();
    Object.assign(state.notes[0], { status: "reference", pinned: true });
    const converted = applyChanges(state, triageCommand(records(state), state.notes[0], "task", "2026-11-13"));
    const note = converted.notes.find(row => row.id === state.notes[0].id)!;
    expect(note.status).toBe("archived");
    expect(note.triagePreviousStatus).toBe("reference");
    expect(note.triagedId).toBeTruthy();
    const undone = applyChanges(converted, undoTriageCommand(records(converted), note.id, "2026-11-13"));
    expect(undone.notes.find(row => row.id === note.id)).toMatchObject({ status: "reference", pinned: true });
    expect(undone.tasks).toEqual(state.tasks);
  });

  it("uses distinct archive, unarchive, and completion actions", () => {
    expect(statusActionLabel("note", "archived", "reference")).toBe("Unarchive to Library");
    expect(statusActionLabel("task", "done", "doing")).toBe("Reopen as Now");
    expect(statusActionLabel("task", "open", "archived")).toBe("Archive");
    expect(statusActionLabel("note", "archived", "inbox")).toBe("Unarchive to Inbox");
    expect(statusActionLabel("goal", "active", "achieved")).toBe("Complete goal");
    expect(statusActionLabel("project", "done", "active")).toBe("Reopen as Active");
  });
});
