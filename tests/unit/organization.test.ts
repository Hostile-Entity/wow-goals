import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { mutateDatabase, openDatabase, Records, readSnapshot, replaceSnapshot } from "../../src/db";
import { emptyData } from "../../src/db/schema";
import {
  applyChanges, captureNote, completeTaskCommand, triageCommand, undoTriageCommand, updateCommand,
} from "../../src/state/commands";
import { nextTasksByProject, sortNotes } from "../../src/state/lifecycle";
import { taskTitleFrom } from "../../src/state/noteTask";
import { buildSearchResults, searchScope } from "../../src/state/search";
import { groupTasks, taskGroup } from "../../src/state/taskGroups";
import {
  addNotesToTopicCommand, archivedTopicNotes, createTopicCommand, deleteTopicCommand,
  libraryNotes, recentTopics, resolveNoteTopics, sortedStatus, unarchivedStatus,
  updateTopicCommand,
} from "../../src/state/topics";
import { nextTopicColor, topicColor, topicColors } from "../../src/state/topicColors";
import { captureUndo, undoActionCommand } from "../../src/state/undo";
import type { AppStateData, Note, Project, Task, Topic } from "../../src/types";

const DAY = "2026-11-18";
const at = "2026-10-01T12:00:00.000Z";
const base = { description: "Text", createdAt: at, updatedAt: at };
const note = (id: string, fields: Partial<Note> = {}): Note =>
  ({ ...base, id, title: id, status: "inbox", topicIds: [], pinned: false, ...fields });
const task = (id: string, fields: Partial<Task> = {}): Task =>
  ({ ...base, id, title: id, status: "open", priority: 2, postponedCount: 0, ...fields });
const topic = (id: string, fields: Partial<Topic> = {}): Topic =>
  ({ id, name: id, createdAt: at, updatedAt: at, ...fields });
const state = (fields: Partial<AppStateData> = {}): AppStateData => ({ ...emptyData(), ...fields });
const records = (data: AppStateData) => ({ ...data, settings: [data.settings], meta: [] }) as Records;
const byId = <T extends { id: string }>(rows: T[], id: string) => rows.find((row) => row.id === id)!;

describe("topics", () => {
  it("cleans names, and refuses blank names or duplicates that differ only by case", () => {
    const [change] = createTopicCommand(records(state()), "  Deep   Work ");
    expect(change).toMatchObject({ store: "topics", row: { name: "Deep Work" } });
    const data = records(state({ topics: [topic("a", { name: "To buy" }), topic("b", { name: "Ideas" })] }));
    expect(() => createTopicCommand(data, " TO  BUY ")).toThrow("already exists");
    expect(() => createTopicCommand(data, "   ")).toThrow("Enter a topic name");
    expect(() => updateTopicCommand(data, "b", { name: "to buy" })).toThrow("already exists");
    expect(() => updateTopicCommand(data, "gone", { name: "New" })).toThrow("no longer exists");
    expect(updateTopicCommand(data, "a", { name: "to BUY" })[0]).toMatchObject({ row: { id: "a", name: "to BUY" } });
    expect(updateTopicCommand(data, "a", { name: "To buy" })).toEqual([]);
  });

  it("gives new topics different colors, and changes a color without touching the name", () => {
    let data = state();
    for (const [index] of topicColors.entries())
      data = applyChanges(data, createTopicCommand(records(data), `Topic ${index}`));
    expect(new Set(data.topics.map(({ color }) => color)).size).toBe(topicColors.length);
    expect(createTopicCommand(records(data), "Chosen", "pink")[0]).toMatchObject({ row: { color: "pink" } });

    const before = state({ topics: [topic("a", { name: "Renamed in another tab", color: "blue" })] });
    expect(updateTopicCommand(records(before), "a", { color: "red" })[0])
      .toMatchObject({ row: { name: "Renamed in another tab", color: "red" } });
    expect(updateTopicCommand(records(before), "a", { name: "New" })[0])
      .toMatchObject({ row: { name: "New", color: "blue" } });
    expect(updateTopicCommand(records(before), "a", { color: "blue" })).toEqual([]);
  });

  it("shows topics saved without a color, or with an unknown one, in a steady color", () => {
    expect(topicColors).toContain(topicColor(topic("old")));
    expect(topicColor(topic("old"))).toBe(topicColor(topic("old", { name: "Renamed" })));
    expect(topicColor(topic("old", { color: "mauve" as never }))).toBe(topicColor(topic("old")));
    expect(nextTopicColor([topic("old")])).not.toBe(topicColor(topic("old")));
  });

  it("keeps the newest notes first when older ones are edited", () => {
    const rows = [
      note("old-edited", { updatedAt: "2099-01-01T00:00:00.000Z" }),
      note("new", { createdAt: "2026-10-05T12:00:00.000Z" }),
      note("pinned", { status: "reference", pinned: true, createdAt: "2020-01-01T00:00:00.000Z" }),
    ];
    expect(sortNotes(rows).map(({ id }) => id)).toEqual(["pinned", "new", "old-edited"]);
    expect(rows[0].id).toBe("old-edited");
  });

  it("deletes a topic without losing a note, its text, status or other topics", () => {
    const before = state({
      topics: [topic("a"), topic("b")],
      notes: [
        note("both", { status: "reference", topicIds: ["a", "b"], pinned: true }),
        note("only", { status: "reference", topicIds: ["a"] }),
        note("archived", { status: "archived", topicIds: ["a"] }),
        note("other", { status: "reference", topicIds: ["b"] }),
      ],
    });
    const after = applyChanges(before, deleteTopicCommand(records(before), "a"));
    expect(after.topics.map(({ id }) => id)).toEqual(["b"]);
    for (const row of before.notes)
      expect(byId(after.notes, row.id)).toEqual({ ...row, topicIds: row.topicIds.filter((id) => id !== "a") });
    expect(libraryNotes(after.notes, "all", "reference").map(({ id }) => id)).toContain("only");
  });

  it("adds in bulk, keeping existing topics and archived notes archived", () => {
    const before = state({
      topics: [topic("a"), topic("b")],
      notes: [
        note("inbox"), note("library", { status: "reference", topicIds: ["b"] }),
        note("archived", { status: "archived" }), note("already", { status: "reference", topicIds: ["a"] }),
      ],
    });
    const { changes } = addNotesToTopicCommand(records(before), before.notes.map(({ id }) => id), { id: "a" });
    const after = applyChanges(before, changes);
    expect(byId(after.notes, "inbox")).toMatchObject({ status: "reference", topicIds: ["a"] });
    expect(byId(after.notes, "library")).toMatchObject({ status: "reference", topicIds: ["b", "a"] });
    expect(byId(after.notes, "archived")).toMatchObject({ status: "archived", topicIds: ["a"] });
    expect(byId(after.notes, "already")).toBe(byId(before.notes, "already"));
    expect(() => addNotesToTopicCommand(records(before), ["inbox", "gone"], { id: "a" })).toThrow("no longer exists");
  });

  it("captures on a topic page straight into the Library", () => {
    expect(captureNote("Book\nAuthor", "a")).toMatchObject({
      title: "Book", description: "Author", status: "reference", topicIds: ["a"], pinned: false,
    });
    expect(captureNote("Thought")).toMatchObject({ status: "inbox", topicIds: [] });
  });

  it("resolves editor topics against changes made in another view", () => {
    const topics = [topic("a", { name: "Ideas" })];
    const current = note("n", { topicIds: ["missing-link"] });
    const result = resolveNoteTopics(topics, current, {
      topicIds: ["missing-link", "deleted-elsewhere"], newTopics: ["ideas", "Books", " books "],
    });
    expect(result.created.map(({ name }) => name)).toEqual(["Books"]);
    expect(result.topicIds).toEqual(["missing-link", "a", result.created[0].id]);
  });

  it("sorts and unarchives to where the note belongs", () => {
    expect(sortedStatus(note("n"), ["a"])).toBe("reference");
    expect(sortedStatus(note("n"), [])).toBe("inbox");
    expect(sortedStatus(note("n", { status: "archived" }), ["a"])).toBe("archived");
    expect(sortedStatus(note("n", { status: "reference" }), [])).toBe("reference");
    expect(unarchivedStatus(note("n", { topicIds: ["a"] }))).toBe("reference");
    expect(unarchivedStatus(note("n", { pinned: true }))).toBe("reference");
    expect(unarchivedStatus(note("n"))).toBe("inbox");
  });

  it("lists each view, and treats links to missing topics as no topic", () => {
    const notes = [
      note("inbox"), note("a", { status: "reference", topicIds: ["t"] }),
      note("lost", { status: "reference", topicIds: ["missing"] }),
      note("old", { status: "archived", topicIds: ["t"] }),
    ];
    const view = (...args: [Parameters<typeof libraryNotes>[1], Parameters<typeof libraryNotes>[2]]) =>
      libraryNotes(notes, ...args).map(({ id }) => id);
    expect(view("all", "reference")).toEqual(["a", "lost"]);
    expect(view("all", "archived")).toEqual(["old"]);
    expect(view("all", "all")).toEqual(["a", "lost", "old"]);
    // The filter belongs to All notes, so it never changes a topic page.
    expect(view("topic:t", "archived")).toEqual(["a"]);
    expect(archivedTopicNotes(notes, "t").map(({ id }) => id)).toEqual(["old"]);
  });

  it("shows recently used topics first", () => {
    const topics = [topic("unused"), topic("new", { updatedAt: "2026-10-03T00:00:00.000Z" }), topic("used")];
    const notes = [note("n", { topicIds: ["used"], updatedAt: "2026-10-04T00:00:00.000Z" })];
    expect(recentTopics(topics, notes).map(({ id }) => id)).toEqual(["used", "new", "unused"]);
  });

  it("keeps a converted note's topics, and returns it to the Library on Undo", () => {
    const before = state({ topics: [topic("a")], notes: [note("n")] });
    const converted = applyChanges(before, triageCommand(
      records(before), { ...before.notes[0], topicIds: ["a"] }, "task", DAY,
    ));
    expect(converted.notes[0]).toMatchObject({ status: "archived", topicIds: ["a"] });
    const undone = applyChanges(converted, undoTriageCommand(records(converted), "n", DAY));
    expect(undone.notes[0]).toMatchObject({ status: "reference", topicIds: ["a"] });

    // A result that was moved counts as changed, even with its original timestamp.
    converted.tasks = converted.tasks.map((row) => ({ ...row, status: "doing" }));
    expect(() => undoTriageCommand(records(converted), "n", DAY)).toThrow("kept safe");
  });
});

describe("Undo", () => {
  const bulk = (before: AppStateData, target: { id: string } | { name: string }) => {
    const { changes } = addNotesToTopicCommand(records(before), before.notes.map(({ id }) => id), target);
    return { action: captureUndo("Added", before, changes)!, after: applyChanges(before, changes) };
  };
  const undo = (data: AppStateData, action: Parameters<typeof undoActionCommand>[1]) =>
    applyChanges(data, undoActionCommand(records(data), action, DAY));

  it("restores every note from a bulk change, and removes a topic it created", () => {
    const before = state({ notes: [note("x"), note("y", { status: "reference", pinned: true })] });
    const { action, after } = bulk(before, { name: "New" });
    expect(after.topics).toHaveLength(1);
    const undone = undo(after, action);
    expect(undone.notes).toEqual(before.notes);
    expect(undone.topics).toEqual([]);
  });

  it("keeps a new topic that was edited or used by another note", () => {
    const before = state({ notes: [note("x")] });
    const { action, after } = bulk(before, { name: "New" });
    const [created] = after.topics;
    expect(undo({ ...after, topics: [{ ...created, name: "Renamed" }] }, action).topics).toHaveLength(1);
    const recolored = applyChanges(after, updateTopicCommand(
      records(after), created.id, { color: created.color === "red" ? "blue" : "red" },
    ));
    expect(undo(recolored, action).topics).toHaveLength(1);
    const used = { ...after, notes: [...after.notes, note("z", { topicIds: [created.id] })] };
    expect(undo(used, action).topics).toEqual([created]);
  });

  it("changes nothing if any note was edited, deleted or lost a topic since", () => {
    const before = state({ topics: [topic("a")], notes: [note("x"), note("y")] });
    const { action, after } = bulk(before, { id: "a" });
    const stopped = (data: AppStateData) =>
      expect(() => undoActionCommand(records(data), action, DAY)).toThrow("Undo was stopped");
    // The timestamp matches, so only comparing the whole note catches this edit.
    stopped({ ...after, notes: after.notes.map((row) => row.id === "y" ? { ...row, title: "Edited" } : row) });
    stopped({ ...after, notes: after.notes.filter(({ id }) => id !== "x") });
    stopped(applyChanges(after, deleteTopicCommand(records(after), "a")));
  });

  it("restores a completed task's place and removes only that completion", () => {
    const older = { id: "older", entityType: "task" as const, entityId: "t", date: DAY, completedAt: at };
    const before = state({ tasks: [task("t", { status: "someday" })], completions: [older] });
    const changes = completeTaskCommand(records(before), "t", DAY);
    const action = captureUndo("Completed", before, changes)!;
    const done = applyChanges(before, changes);
    expect(done.completions).toHaveLength(2);
    const undone = undo(done, action);
    expect(undone.tasks).toEqual(before.tasks);
    expect(undone.completions).toEqual([older]);
    expect(() => undoActionCommand(records(undone), action, DAY)).toThrow("Undo was stopped");
    const reopened = applyChanges(done, updateCommand(
      records(done), "task", "t", (row: Task) => ({ ...row, status: "open" }), DAY,
    ));
    expect(() => undoActionCommand(records(reopened), action, DAY)).toThrow("Undo was stopped");
  });

  it("only one of two tabs can undo, and neither overwrites the other", async () => {
    const name = `undo-${crypto.randomUUID()}`;
    const [first, second] = [await openDatabase(name), await openDatabase(name)];
    const before = state({ tasks: [task("t")] });
    await replaceSnapshot(first, before);
    const write = ["tasks", "completions", "logs"] as const;
    let action!: NonNullable<ReturnType<typeof captureUndo>>;
    await mutateDatabase(first, { read: ["tasks"], write }, (rows) => {
      const changes = completeTaskCommand(rows, "t", DAY);
      action = captureUndo("Completed", rows, changes)!;
      return changes;
    });
    const attempt = (db: IDBDatabase) => mutateDatabase(
      db,
      { read: ["tasks", "notes", "topics", "completions"], write: ["tasks", "notes", "topics", "completions", "logs"] },
      (rows) => undoActionCommand(rows, action, DAY),
    );
    const results = await Promise.allSettled([attempt(first), attempt(second)]);
    expect(results.map(({ status }) => status)).toEqual(["fulfilled", "rejected"]);
    const after = await readSnapshot(second);
    expect(after.tasks).toEqual(before.tasks);
    expect(after.completions).toEqual([]);
    first.close();
    second.close();
  });
});

describe("task groups", () => {
  const [past, future] = ["2026-11-17", "2026-11-19"];
  it.each<[string, Partial<Task>, string]>([
    ["Now", { status: "doing" }, "now"],
    ["Next", { status: "open" }, "next"],
    ["Someday", { status: "someday" }, "someday"],
    ["Someday but due today", { status: "someday", deadline: DAY }, "now"],
    ["Someday but planned earlier", { status: "someday", scheduledFor: past }, "now"],
    ["overdue but planned for later", { deadline: past, scheduledFor: future }, "now"],
    ["planned today but due later", { deadline: future, scheduledFor: DAY }, "now"],
    ["Now but planned for later", { status: "doing", scheduledFor: future }, "next"],
    ["Someday and planned for later", { status: "someday", scheduledFor: future }, "someday"],
    ["Now and due later", { status: "doing", deadline: future }, "now"],
    ["Someday and due later", { status: "someday", deadline: future }, "someday"],
  ])("places a task that is %s", (_name, fields, expected) => {
    expect(taskGroup(task("t", fields), DAY)).toBe(expected);
  });

  it("moves a planned task to Now on its day without changing its saved choice", () => {
    const planned = task("t", { status: "someday", scheduledFor: future });
    expect(groupTasks([planned], DAY).someday).toEqual([planned]);
    expect(groupTasks([planned], future).now).toEqual([planned]);
    expect(planned.status).toBe("someday");
  });

  it("picks a project's next task from Now, then Next, then Someday", () => {
    const rows = [
      task("someday", { status: "someday", projectId: "p", priority: 1 }),
      task("next", { projectId: "p" }), task("only-someday", { status: "someday", projectId: "q" }),
    ];
    const { now, next, someday } = groupTasks(rows, DAY);
    const chosen = nextTasksByProject([...now, ...next, ...someday]);
    expect(chosen.get("p")?.id).toBe("next");
    expect(chosen.get("q")?.id).toBe("only-someday");
  });
});

describe("search", () => {
  const project: Project = { ...base, id: "p", title: "Site", summary: "Buy a domain", status: "active" };
  const data = state({
    notes: [
      note("inbox", { title: "Headphones", description: "Compare and buy" }),
      note("library", { title: "Buy headphones", status: "reference", topicIds: ["t"] }),
      note("archived", { title: "Old headphones, buy again", status: "archived", topicIds: ["t"] }),
    ],
    tasks: [task("task", { title: "buy", status: "done" })],
    projects: [project],
    goals: [{ ...base, id: "goal", title: "buy", status: "archived", metrics: [], primaryMetricId: "" }],
    routines: [{ ...base, id: "routine", title: "buy", status: "archived" }],
  });
  const ids = (rows: { id: string }[]) => rows.map(({ id }) => id).sort();

  it("finds every word in any order, across all text fields", () => {
    expect(ids(buildSearchResults(data, "headphones buy"))).toEqual(["archived", "inbox", "library"]);
    expect(ids(buildSearchResults(data, " BUY   headphones "))).toEqual(["archived", "inbox", "library"]);
    expect(buildSearchResults(data, "buy headphones")[0].id).toBe("library");
    expect(buildSearchResults(data, "headphones missing")).toEqual([]);
  });

  it("includes project short descriptions and shows the text that matched", () => {
    expect(buildSearchResults(data, "domain site")).toMatchObject([
      { id: "p", matchedField: "description", description: "Buy a domain" },
    ]);
  });

  it.each([
    ["Inbox", { tab: "notes" }, ["inbox"]],
    ["Library", { tab: "library" }, ["archived", "library"]],
    ["To buy", { tab: "library", libraryView: "topic:t", topicName: "To buy" }, ["archived", "library"]],
    ["Other", { tab: "library", libraryView: "topic:other", topicName: "Other" }, []],
    ["Tasks", { tab: "tasks" }, ["task"]],
    ["Projects", { tab: "projects" }, ["p"]],
    ["Goals", { tab: "more", moreTab: "goals" }, ["goal"]],
    ["Routines", { tab: "more", moreTab: "routines" }, ["routine"]],
    ["everything", { tab: "more" }, ["archived", "goal", "inbox", "library", "p", "routine", "task"]],
  ] as const)("searches only %s from its screen", (label, place, expected) => {
    const scope = searchScope({ moreTab: "review", libraryView: "all", ...place });
    expect(scope.label).toBe(label);
    expect(ids(buildSearchResults(scope.select(data), "buy"))).toEqual(expected);
  });
});

describe("task titles from notes", () => {
  const text = "First line\n  Call the vendor  \n\nLast";
  it.each([
    ["the selection", 6, 10, "line"],
    ["a selection over several lines", 0, 28, "First line Call the vendor"],
    ["the first line", 0, 0, "First line"],
    ["the end of the first line", 10, 10, "First line"],
    ["the start of the second line", 11, 11, "Call the vendor"],
    ["the middle of a line", 20, 20, "Call the vendor"],
    ["an empty line", 31, 31, ""],
    ["the end of the note", text.length, text.length, "Last"],
  ])("uses %s", (_name, start, end, expected) => {
    expect(taskTitleFrom(text, start, end)).toBe(expected);
  });
  it("handles text that starts with a blank line", () => {
    expect(taskTitleFrom("\nSecond", 0, 0)).toBe("");
  });
});
