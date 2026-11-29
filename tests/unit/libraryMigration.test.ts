import "fake-indexeddb/auto";
import { IDBObjectStore } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearDatabase, openDatabase, readSnapshot, replaceSnapshot } from "../../src/db";
import {
  backupPayload, danglingReferences, parseBackup, safetyCopyPayload,
} from "../../src/db/backup";
import { DB_VERSION, emptyData, migrateLegacy, migrateV1, migrateV5, migrateV6 } from "../../src/db/schema";
import { migrateStatuses } from "../../src/db/statuses";
import { applyChanges, undoTriageCommand } from "../../src/state/commands";
import type { AppStateData, Task } from "../../src/types";
import { legacyFixture } from "../fixtures/legacy";
import { readStores } from "../fixtures/stores";

const NOW = new Date(2026, 10, 18, 12).getTime();
const at = "2026-10-01T12:00:00.000Z";

/** Schema 5 data, which has no topics, note topics or pins. */
function v5Data(): AppStateData {
  const data = migrateStatuses(migrateV1(legacyFixture() as unknown as AppStateData));
  const [inbox, converted] = data.notes;
  Object.assign(converted, { triagedTo: "task", triagedId: "made", triagePreviousStatus: "reference" });
  data.notes.push(
    { ...inbox, id: "pinned", status: "reference" },
    { ...inbox, id: "archived", status: "archived" },
  );
  const task = (id: string, fields: Partial<Task>): Task => ({
    id, title: id, description: "", createdAt: at, updatedAt: at,
    status: "open", priority: 2, postponedCount: 0, ...fields,
  });
  data.tasks.push(
    task("made", {}),
    task("focus-unplanned", {}),
    task("focus-today", { scheduledFor: "2026-11-18" }),
    task("focus-later", { scheduledFor: "2026-11-19" }),
    task("focus-done", { status: "done" }),
    task("not-focused", {}),
  );
  data.settings.focusTaskIds = ["focus-unplanned", "focus-today", "focus-later"];
  return data;
}
const statuses = (data: AppStateData) =>
  Object.fromEntries(data.tasks.map((task) => [task.id, task.status]));
const canonical = (data: object) => Object.fromEntries(Object.entries(data).map(([key, rows]) =>
  [key, Array.isArray(rows) ? [...rows].sort((a, b) => a.id.localeCompare(b.id)) : rows]));

async function seed(
  data: object, { version = 5, schema = 5 as number | null, meta = true } = {},
) {
  const name = `library-upgrade-${crypto.randomUUID()}`;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => {
      for (const [key, rows] of Object.entries(data)) {
        const store = request.result.createObjectStore(key, { keyPath: "id" });
        for (const row of Array.isArray(rows) ? rows : [rows]) store.put(row);
      }
      if (!meta) return;
      const store = request.result.createObjectStore("meta", { keyPath: "id" });
      store.put({ id: "pre-v5", data: "original pre-v5 copy" });
      if (schema !== null) store.put({ id: "status-schema", data: schema });
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  });
  return name;
}
const metadata = (db: IDBDatabase) => new Promise<any[]>((resolve) => {
  const request = db.transaction("meta").objectStore("meta").getAll();
  request.onsuccess = () => resolve(request.result);
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("schema 5 to 6 rules", () => {
  it("pins Library notes, remembers converted pins and leaves the other notes alone", () => {
    const before = v5Data();
    const original = structuredClone(before);
    const next = migrateV5(before, NOW);
    const pins = Object.fromEntries(next.notes.map((note) => [note.id, [note.status, note.pinned]]));
    expect(pins).toEqual({
      "note-a": ["inbox", false],
      "note-old": ["archived", true],
      pinned: ["reference", true],
      archived: ["archived", false],
    });
    expect(next.topics).toEqual([]);
    for (const note of next.notes) {
      const { topicIds, pinned: _pinned, ...rest } = note;
      expect(topicIds).toEqual([]);
      expect(rest).toEqual(original.notes.find((row) => row.id === note.id));
    }
    for (const key of ["projects", "goals", "completions", "reviews", "logs"] as const)
      expect(next[key]).toBe(before[key]);
    expect(before).toEqual(original);

    const undone = applyChanges(next, undoTriageCommand(next, "note-old", "2026-11-18"));
    expect(undone.notes.find((note) => note.id === "note-old"))
      .toMatchObject({ status: "reference", pinned: true });
  });

  it("moves Focus tasks to Now unless they are finished or planned for later", () => {
    const before = v5Data();
    const next = migrateV5(before, NOW);
    expect(statuses(next)).toEqual({
      ...statuses(before), "focus-unplanned": "doing", "focus-today": "doing",
    });
    expect(next.tasks.find((task) => task.id === "focus-today"))
      .toEqual({ ...before.tasks.find((task) => task.id === "focus-today"), status: "doing" });
    expect(next.settings).toEqual({ ...before.settings, focusTaskIds: [] });

    before.settings.focusTaskIds = ["focus-done"];
    expect(statuses(migrateV5(before, NOW))).toEqual(statuses(before));
  });

  it("uses the app's day, including its start time and date offset", () => {
    const before = v5Data();
    const early = new Date(2026, 10, 19, 4).getTime();
    const focusLater = (patch: object) => {
      const data = { ...before, settings: { ...before.settings, ...patch } };
      return statuses(migrateV5(data, early))["focus-later"];
    };
    expect(focusLater({ dayStartHour: 5 })).toBe("open"); // Still the 18th.
    expect(focusLater({ dayStartHour: 0 })).toBe("doing");
    expect(focusLater({ dayStartHour: 5, dayOffset: 1 })).toBe("doing");
  });
});

describe("upgrading schema 5", () => {
  it.each([5, 9])("upgrades physical version %s once and keeps both safety copies", async (version) => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const before = v5Data();
    const name = await seed(before, { version });
    let db = await openDatabase(name);
    const after = await readSnapshot(db);
    expect(canonical(after)).toEqual(canonical(migrateV6(migrateV5(before, NOW))));
    const meta = await metadata(db);
    expect(meta.find((row) => row.id === "pre-v5").data).toBe("original pre-v5 copy");
    const { data: copy } = meta.find((row) => row.id === "pre-v6");
    expect(copy.schemaVersion).toBe(5);
    expect(copy.data).not.toHaveProperty("topics");
    expect(canonical(copy.data)).toEqual(canonical(before));
    expect(canonical(parseBackup(copy))).toEqual(canonical(after));
    db.close();

    const put = vi.spyOn(IDBObjectStore.prototype, "put");
    db = await openDatabase(name);
    expect(put).not.toHaveBeenCalled();
    expect(await readSnapshot(db)).toEqual(after);
    expect(await metadata(db)).toEqual(meta);
    db.close();
  });

  it("identifies unmarked schema 5 data", async () => {
    const before = v5Data();
    const db = await openDatabase(await seed(before, { schema: null }));
    const copy = (await metadata(db)).find((row) => row.id === "pre-v6").data;
    expect(copy.schemaVersion).toBe(5);
    expect(parseBackup(copy).notes).toHaveLength(before.notes.length);
    db.close();
  });

  it.each(["tasks", "settings", "meta"])(
    "leaves the original data alone if writing %s fails, then retries", async (failing) => {
      const before = v5Data();
      const name = await seed(before);
      const put = IDBObjectStore.prototype.put;
      const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
        this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>
      ) {
        // The marker is the last write of all.
        if (this.name === failing && (failing !== "meta" || (args[0] as any).id === "status-schema"))
          throw new Error("upgrade failed");
        return put.apply(this, args);
      });
      await expect(openDatabase(name)).rejects.toThrow("upgrade failed");
      spy.mockRestore();
      const old = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
      });
      expect(old.version).toBe(5);
      expect(old.objectStoreNames.contains("topics")).toBe(false);
      expect(canonical(await readStores(old))).toEqual(canonical(before));
      expect((await metadata(old)).map((row) => row.id)).toEqual(["pre-v5", "status-schema"]);
      old.close();
      const retry = await openDatabase(name);
      expect((await readSnapshot(retry)).notes.find((note) => note.id === "pinned")?.pinned).toBe(true);
      retry.close();
    },
  );

  describe("repairing current data never runs the upgrade again", () => {
    const current = () => {
      const data = migrateV6(migrateV5(v5Data(), NOW));
      data.topics = [{ id: "topic", name: "Ideas", createdAt: at, updatedAt: at }];
      // Running the upgrade again would pin this note and clear its topic.
      data.notes.push({
        ...data.notes[0], id: "library", status: "reference", pinned: false, topicIds: ["topic"],
      });
      return data;
    };
    const without = (data: AppStateData, key: keyof AppStateData) => {
      const { [key]: _removed, ...rest } = data;
      return rest;
    };

    it("when indexes or a store are missing", async () => {
      const data = current();
      const name = await seed(without(data, "reviews"), { version: DB_VERSION, schema: DB_VERSION });
      const db = await openDatabase(name);
      expect(canonical(await readSnapshot(db))).toEqual(canonical({ ...data, reviews: [] }));
      expect((await metadata(db)).map((row) => row.id)).toEqual(["pre-v5", "status-schema"]);
      db.close();
    });

    it("when the topics store itself is missing", async () => {
      const data = current();
      const db = await openDatabase(await seed(without(data, "topics"), { version: DB_VERSION, schema: DB_VERSION }));
      expect(canonical(await readSnapshot(db))).toEqual(canonical({ ...data, topics: [] }));
      db.close();
    });

    it.each([true, false])("when the marker is missing (meta store=%s)", async (meta) => {
      const data = current();
      const db = await openDatabase(await seed(data, { version: DB_VERSION, schema: null, meta }));
      expect(canonical(await readSnapshot(db))).toEqual(canonical(data));
      const saved = await metadata(db);
      expect(saved.find((row) => row.id === "status-schema").data).toBe(DB_VERSION);
      expect(saved.some((row) => row.id === "pre-v6")).toBe(false);
      db.close();
    });

    it("when settings are damaged", async () => {
      const data = current();
      const damaged = { ...data, settings: { ...data.settings, listDensity: "compact" } };
      const db = await openDatabase(await seed(damaged, { version: DB_VERSION, schema: DB_VERSION }));
      expect(canonical(await readSnapshot(db))).toEqual(canonical(data));
      db.close();
    });
  });

  it("restores and deletes topics with everything else", async () => {
    const db = await openDatabase(`restore-${crypto.randomUUID()}`);
    const data = migrateV6(migrateV5(v5Data(), NOW));
    data.topics = [{ id: "topic", name: "Ideas", createdAt: at, updatedAt: at }];
    await replaceSnapshot(db, data);
    expect((await readSnapshot(db)).topics).toEqual(data.topics);
    await replaceSnapshot(db, emptyData());
    const copy = (await metadata(db)).find((row) => row.id === "pre-import");
    expect(canonical(parseBackup(safetyCopyPayload(copy.data, copy.schema)))).toEqual(canonical(data));
    await replaceSnapshot(db, data);
    await clearDatabase(db);
    expect(await readSnapshot(db)).toEqual(emptyData());
    db.close();
  });
});

describe("current backups", () => {
  const current = () => {
    const data = migrateV6(migrateV5(v5Data(), NOW));
    data.topics = [
      { id: "ideas", name: "Ideas", color: "teal", createdAt: at, updatedAt: at },
      { id: "buy", name: "To buy", createdAt: at, updatedAt: at },
    ];
    Object.assign(data.notes[0], { topicIds: ["ideas", "buy"], pinned: true, status: "reference" });
    Object.assign(data.tasks[0], { status: "someday", sourceNoteId: "note-a" });
    return data;
  };

  it("round trips topics with and without colors, note topics, pins, Someday and source notes", () => {
    const data = current();
    expect(parseBackup(backupPayload(data))).toEqual(data);
    expect(danglingReferences(data)).toBe(0);
  });

  it("keeps links to missing topics and notes", () => {
    const data = current();
    data.notes[0].topicIds.push("deleted-topic");
    data.tasks[0].sourceNoteId = "deleted-note";
    expect(parseBackup(backupPayload(data))).toEqual(data);
    expect(danglingReferences(data)).toBe(2);
  });

  it("upgrades schema 1–5 backups that have no topics", () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const v5 = v5Data();
    expect(parseBackup({ app: "wow-goals", schemaVersion: 5, data: v5 })).toEqual(migrateV6(migrateV5(v5, NOW)));
    const v4 = migrateV1(legacyFixture() as unknown as AppStateData);
    expect(parseBackup({ app: "wow-goals", schemaVersion: 4, data: v4 })).toEqual(migrateLegacy(v4, 4, NOW));
    const v1 = { app: "wow-goals", schemaVersion: 1, data: legacyFixture() };
    expect(parseBackup(v1)).toMatchObject({ topics: [] });
  });

  it("accepts each status only from the schema that added it", () => {
    const data = v5Data();
    data.tasks[0].status = "someday";
    expect(() => parseBackup({ app: "wow-goals", schemaVersion: 5, data })).toThrow("task has invalid status");
  });

  it("labels older safety copies with the schema they were saved in", () => {
    const v5 = v5Data();
    expect(safetyCopyPayload(v5).schemaVersion).toBe(5);
    expect(parseBackup(safetyCopyPayload(v5)).notes).toHaveLength(v5.notes.length);
    const v4 = migrateV1(legacyFixture() as unknown as AppStateData);
    expect(safetyCopyPayload(v4).schemaVersion).toBe(4);
    expect(parseBackup(safetyCopyPayload(v4)).topics).toEqual([]);
    expect(safetyCopyPayload(current()).schemaVersion).toBe(DB_VERSION);
  });

  it.each<[string, (data: any) => void]>([
    ["missing topics", (data) => { delete data.topics; }],
    ["blank or duplicate name", (data) => { data.topics[0].name = "  "; }],
    ["blank or duplicate name", (data) => { data.topics[0].name = " to  BUY"; }],
    ["invalid name", (data) => { data.topics[0].name = 1; }],
    ["invalid name/timestamps", (data) => { data.topics[0].createdAt = "never"; }],
    ["invalid color", (data) => { data.topics[0].color = "mauve"; }],
    ["duplicate ID", (data) => { data.topics[1].id = "ideas"; }],
    ["invalid topics", (data) => { delete data.notes[0].topicIds; }],
    ["invalid topics", (data) => { data.notes[0].topicIds = ["ideas", "ideas"]; }],
    ["invalid topics", (data) => { data.notes[0].topicIds = [1]; }],
    ["invalid pin", (data) => { data.notes[0].pinned = "yes"; }],
    ["invalid source note", (data) => { data.tasks[0].sourceNoteId = {}; }],
  ])("rejects %s", (message, damage) => {
    const payload = structuredClone(backupPayload(current()));
    damage(payload.data);
    expect(() => parseBackup(payload)).toThrow(message);
  });
});
