import "fake-indexeddb/auto";
import { IDBObjectStore } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openDatabase, readSnapshot } from "../../src/db";
import { backupPayload, parseBackup, safetyCopyPayload } from "../../src/db/backup";
import { DB_VERSION, emptyData, LegacyData } from "../../src/db/schema";
import { readStores } from "../fixtures/stores";

const at = "2026-10-01T12:00:00.000Z";
const base = (id: string, status: string) =>
  ({ id, title: id, description: `About ${id}`, createdAt: at, updatedAt: at, status });
const completion = (id: string, entityType: string) =>
  ({ id, entityType, entityId: "x", date: "2026-10-01", completedAt: at });

/** Schema 6 data, as saved by v0.1.5. A second v5 to v6 upgrade would pin "library". */
function v6Data(withRoutines = true): LegacyData {
  const note = (id: string, status: string, fields = {}) =>
    ({ ...base(id, status), topicIds: [], pinned: false, ...fields });
  return {
    ...emptyData(),
    topics: [{ id: "t", name: "Ideas", createdAt: at, updatedAt: at }],
    notes: [
      note("library", "reference", { topicIds: ["t"] }),
      note("to-task", "archived", { triagedTo: "task", triagedId: "task", triagePreviousStatus: "inbox" }),
      ...(withRoutines ? [note("to-routine", "archived", {
        topicIds: ["t"], triagedTo: "routine", triagedId: "routine", triagePreviousStatus: "reference",
      })] : []),
    ],
    tasks: [{ ...base("task", "someday"), priority: 2, postponedCount: 0 }],
    routines: withRoutines ? [base("routine", "enabled")] : [],
    completions: [
      completion("a-task", "task"),
      ...(withRoutines ? [completion("b-routine", "routine")] : []),
      completion("c-task", "task"),
      ...(withRoutines ? [completion("d-routine", "routine")] : []),
    ],
    logs: [{ id: "log", at, action: "complete", entityType: "routine", entityId: "routine", detail: "{}" }],
  } as unknown as LegacyData;
}

// Spelled out, rather than calling the upgrade, so this checks its result.
function expected(before: LegacyData) {
  const { routines: _routines, ...next } = structuredClone(before);
  next.completions = next.completions.filter((row) => row.id.endsWith("-task"));
  for (const note of next.notes)
    if (note.id === "to-routine") {
      delete note.triagedTo;
      delete note.triagedId;
      delete note.triagePreviousStatus;
    }
  return next;
}
const canonical = (data: object) => Object.fromEntries(Object.entries(data).map(([key, rows]) =>
  [key, Array.isArray(rows) ? [...rows].sort((a, b) => a.id.localeCompare(b.id)) : rows]));

async function seed(
  data: object, { version = 6, marker = true, meta = true, keyless = false } = {},
) {
  const name = `routine-removal-${crypto.randomUUID()}`;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const [key, rows] of Object.entries(data)) {
        const store = db.createObjectStore(key, keyless ? undefined : { keyPath: "id" });
        for (const row of Array.isArray(rows) ? rows : [rows])
          // The oldest stores did not have to use the ID as their key.
          if (keyless) store.put(row, key === "settings" ? row.id : `key-${row.id}`);
          else store.put(row);
        if (key === "completions") store.createIndex("by-date", "date");
        if (key === "reviews") store.createIndex("by-week", "weekKey");
      }
      if (!meta) return;
      const store = db.createObjectStore("meta", { keyPath: "id" });
      store.put({ id: "pre-v6", data: "original pre-v6 copy" });
      if (marker) store.put({ id: "status-schema", data: 6 });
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
afterEach(() => { vi.restoreAllMocks(); });

describe("upgrading schema 6", () => {
  it.each([6, 9])("removes only routine data at physical version %s, once, after saving a copy", async (version) => {
    const before = v6Data();
    const name = await seed(before, { version });
    let db = await openDatabase(name);
    expect(db.version).toBe(Math.max(DB_VERSION, version + 1));
    expect(db.objectStoreNames.contains("routines")).toBe(false);
    expect(Array.from(db.transaction("completions").objectStore("completions").indexNames)).toEqual([]);
    const after = await readSnapshot(db);
    expect(canonical(after)).toEqual(canonical(expected(before)));
    const meta = await metadata(db);
    expect(meta.find((row) => row.id === "pre-v6").data).toBe("original pre-v6 copy");
    expect(meta.find((row) => row.id === "status-schema").data).toBe(DB_VERSION);
    const { data: copy } = meta.find((row) => row.id === "pre-v7");
    expect(copy.schemaVersion).toBe(6);
    expect(canonical(copy.data)).toEqual(canonical(before));
    expect(canonical(parseBackup(copy))).toEqual(canonical(after));
    db.close();

    const put = vi.spyOn(IDBObjectStore.prototype, "put");
    db = await openDatabase(name);
    expect(put).not.toHaveBeenCalled();
    expect(await readSnapshot(db)).toEqual(after);
    db.close();
  });

  it("removes an empty routines store without rewriting records or saving a copy", async () => {
    const before = v6Data(false);
    const name = await seed(before);
    const put = vi.spyOn(IDBObjectStore.prototype, "put");
    const db = await openDatabase(name);
    expect(put.mock.calls.map(([row]) => (row as { id: string }).id)).toEqual(["status-schema"]);
    expect(db.objectStoreNames.contains("routines")).toBe(false);
    expect(canonical(await readSnapshot(db))).toEqual(canonical(expected(before)));
    expect((await metadata(db)).map((row) => row.id)).toEqual(["pre-v6", "status-schema"]);
    db.close();
  });

  it("finds routine completions whatever key they were saved under", async () => {
    const before = v6Data();
    const db = await openDatabase(await seed({ ...before, notes: [] }, { keyless: true }));
    expect((await readSnapshot(db)).completions.map((row) => row.id)).toEqual(["a-task", "c-task"]);
    db.close();
  });

  it.each([true, false])("recognizes schema 6 without its marker (meta store=%s)", async (meta) => {
    const before = v6Data();
    const db = await openDatabase(await seed(before, { marker: false, meta }));
    expect(canonical(await readSnapshot(db))).toEqual(canonical(expected(before)));
    const saved = await metadata(db);
    expect(saved.find((row) => row.id === "pre-v7").data.schemaVersion).toBe(6);
    expect(saved.find((row) => row.id === "pre-v6")?.data).toBe(meta ? "original pre-v6 copy" : undefined);
    db.close();
  });

  it.each(["topics", "routines", "reviews", "settings"] as const)(
    "upgrades safely when the %s store is missing", async (missing) => {
      const before = v6Data();
      const { [missing]: _missing, ...rest } = before;
      const db = await openDatabase(await seed(rest));
      expect(canonical(await readSnapshot(db))).toEqual(canonical({
        ...expected(before), ...(missing === "routines" ? {} : { [missing]: emptyData()[missing] }),
      }));
      db.close();
    },
  );

  it("restores the routines store and every record if the upgrade fails, then retries", async () => {
    const before = v6Data();
    const name = await seed(before);
    const put = IDBObjectStore.prototype.put;
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
      this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>
    ) {
      // The marker is written after the routines store is deleted.
      if ((args[0] as any).id === "status-schema") throw new Error("upgrade failed");
      return put.apply(this, args);
    });
    await expect(openDatabase(name)).rejects.toThrow("upgrade failed");
    spy.mockRestore();
    const old = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
    });
    expect(old.version).toBe(6);
    expect(canonical(await readStores(old))).toEqual(canonical(before));
    expect((await metadata(old)).map((row) => row.id)).toEqual(["pre-v6", "status-schema"]);
    old.close();
    const retry = await openDatabase(name);
    expect(canonical(await readSnapshot(retry))).toEqual(canonical(expected(before)));
    retry.close();
  });
});

describe("backups with routines", () => {
  it("restores schema 6 backups and safety copies without their routines", () => {
    const before = v6Data();
    const original = structuredClone(before);
    const backup = { app: "wow-goals", schemaVersion: 6, data: before };
    expect(parseBackup(backup)).toEqual(expected(before));
    expect(before).toEqual(original);
    expect(safetyCopyPayload(before).schemaVersion).toBe(6);
    expect(parseBackup(safetyCopyPayload(before))).toEqual(expected(before));
    expect(parseBackup(backupPayload(parseBackup(backup)))).toEqual(expected(before));
  });

  it("rejects routine data in current backups", () => {
    const data = expected(v6Data()) as any;
    expect(() => parseBackup(backupPayload({ ...data, completions: [completion("r", "routine")] })))
      .toThrow("invalid completion");
    data.notes[0].triagedTo = "routine";
    expect(() => parseBackup(backupPayload(data))).toThrow("invalid conversion type");
  });
});
