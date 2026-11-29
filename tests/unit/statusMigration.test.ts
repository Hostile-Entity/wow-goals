import "fake-indexeddb/auto";
import { IDBObjectStore } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { openDatabase, readSnapshot } from "../../src/db";
import { backupPayload, parseBackup } from "../../src/db/backup";
import { DB_VERSION, migrateLegacy, migrateV1 } from "../../src/db/schema";
import { migrateStatuses } from "../../src/db/statuses";
import { AppStateData } from "../../src/types";
import { legacyFixture } from "../fixtures/legacy";
import { readStores } from "../fixtures/stores";

function oldData() {
  const data = migrateV1(legacyFixture() as unknown as AppStateData);
  data.notes[0].status = "reference";
  data.notes[1].triagedId = "task-a";
  data.notes[1].triagePreviousStatus = "reference";
  data.notes.push({ ...data.notes[0], id: "trashed-note", status: "discarded", triagePreviousStatus: "discarded" });
  data.routines.push({ ...data.routines[0], id: "paused-routine", status: "paused" });
  data.settings.focusTaskIds = ["task-a"];
  return data;
}
const canonical = (value: AppStateData) => {
  const copy = structuredClone(value);
  for (const rows of Object.values(copy))
    if (Array.isArray(rows)) rows.sort((a, b) => a.id.localeCompare(b.id));
  return copy;
};
async function seed(version = 4, schema?: number, indexed = false) {
  const name = `status-upgrade-${crypto.randomUUID()}`;
  const data = oldData();
  if (schema === DB_VERSION) data.topics = [];
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => {
      for (const [name, rows] of Object.entries(data)) {
        const store = request.result.createObjectStore(name, { keyPath: "id" });
        for (const row of Array.isArray(rows) ? rows : [rows]) store.put(row);
        if (indexed && name === "completions") store.createIndex("by-date", "date");
        if (indexed && name === "reviews") store.createIndex("by-week", "weekKey");
      }
      const meta = request.result.createObjectStore("meta", { keyPath: "id" });
      meta.put({ id: "pre-v4", data: "original interface-upgrade snapshot" });
      meta.put({ id: "pre-v5", data: "original status-upgrade snapshot" });
      if (schema !== undefined) meta.put({ id: "status-schema", data: schema });
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  });
  return { name, data };
}
const metadata = (db: IDBDatabase) => new Promise<any[]>(resolve => {
  const request = db.transaction("meta").objectStore("meta").getAll();
  request.onsuccess = () => resolve(request.result);
});
const openRaw = (name: string) => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open(name);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

describe("status schema upgrade", () => {
  it("only remaps retired statuses and provenance, never text, timestamps, links, or history", () => {
    const before = oldData();
    const next = migrateStatuses(before);
    expect(next.notes[0].status).toBe("reference");
    expect(next.notes[1]).toMatchObject({ status: "archived", triagedTo: "task", triagedId: "task-a", triagePreviousStatus: "reference" });
    expect(next.notes[2]).toMatchObject({ status: "archived", triagePreviousStatus: "archived" });
    expect(next.projects.find(row => row.id === "project-paused")?.status).toBe("archived");
    expect(next.tasks.find(row => row.id === "task-discarded")?.status).toBe("archived");
    expect(next.routines.filter(row => row.status === "archived")).toHaveLength(2);
    expect(before.notes[1].status).toBe("processed");
    for (const key of ["notes", "tasks", "projects", "goals", "routines"] as const) {
      expect(next[key]).toHaveLength(before[key].length);
      for (const item of next[key]) {
        const original = before[key].find(row => row.id === item.id)!;
        const { status: _status, triagePreviousStatus: _previous, ...fields } = item as AppStateData["notes"][number];
        const { status: _oldStatus, triagePreviousStatus: _oldPrevious, ...oldFields } = original as AppStateData["notes"][number];
        expect(fields).toEqual(oldFields);
      }
    }
    expect(next.logs).toEqual(before.logs);
    expect(next.completions).toEqual(before.completions);
    expect(next.settings).toEqual(before.settings);
  });

  it.each([4, 9])("upgrades physical version %s once, preserving older snapshots and a restorable pre-v6 backup", async version => {
    const { name, data } = await seed(version);
    const db = await openDatabase(name);
    expect(db.version).toBe(Math.max(DB_VERSION, version + 1));
    const next = await readSnapshot(db);
    expect(canonical(next)).toEqual(canonical(migrateLegacy(data, 4)));
    const meta = await metadata(db);
    expect(meta.find(row => row.id === "pre-v4").data).toBe("original interface-upgrade snapshot");
    expect(meta.find(row => row.id === "pre-v5").data).toBe("original status-upgrade snapshot");
    expect(meta.find(row => row.id === "pre-v6").data.schemaVersion).toBe(4);
    expect(canonical(meta.find(row => row.id === "pre-v6").data.data)).toEqual(canonical(data));
    expect(canonical(parseBackup(meta.find(row => row.id === "pre-v6").data))).toEqual(canonical(next));
    expect(meta.find(row => row.id === "status-schema").data).toBe(DB_VERSION);
    const physicalVersion = db.version;
    db.close();
    const reopened = await openDatabase(name);
    expect(reopened.version).toBe(physicalVersion);
    expect(await metadata(reopened)).toEqual(meta);
    reopened.close();
  });

  it.each([DB_VERSION - 1, DB_VERSION, DB_VERSION + 1])(
    "leaves future logical schemas untouched at physical version %s",
    async (version) => {
      const { name, data } = await seed(version, DB_VERSION + 1);
      await expect(openDatabase(name)).rejects.toThrow("newer WowGoals schema");
      const db = await openRaw(name);
      try {
        expect(db.version).toBe(version);
        expect(canonical(await readStores(db))).toEqual(canonical(data));
        expect(await metadata(db)).toEqual([
          { id: "pre-v4", data: "original interface-upgrade snapshot" },
          { id: "pre-v5", data: "original status-upgrade snapshot" },
          { id: "status-schema", data: DB_VERSION + 1 },
        ]);
      } finally {
        db.close();
      }
    },
  );

  it("opens a higher physical version with the current logical marker without repairing it", async () => {
    const { name } = await seed(9, DB_VERSION, true);
    const db = await openDatabase(name);
    try {
      expect(db.version).toBe(9);
      expect((await metadata(db)).find(row => row.id === "pre-v5").data)
        .toBe("original status-upgrade snapshot");
    } finally {
      db.close();
    }
  });

  it("adds missing indexes without rewriting current-schema data or recovery snapshots", async () => {
    const { name, data } = await seed(9, DB_VERSION);
    const db = await openDatabase(name);
    try {
      expect(db.version).toBe(10);
      const tx = db.transaction(["reviews", "completions"]);
      expect(tx.objectStore("reviews").indexNames.contains("by-week")).toBe(true);
      expect(tx.objectStore("completions").indexNames.contains("by-date")).toBe(true);
      expect(canonical(await readSnapshot(db))).toEqual(canonical(data));
      expect((await metadata(db)).find(row => row.id === "pre-v5").data)
        .toBe("original status-upgrade snapshot");
    } finally {
      db.close();
    }
  });

  it("rolls back partial status writes and metadata on failure, then retries safely", async () => {
    const { name, data } = await seed();
    const put = IDBObjectStore.prototype.put;
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function(this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "tasks") throw new Error("status migration write failed");
      return put.apply(this, args);
    });
    await expect(openDatabase(name)).rejects.toThrow("status migration write failed");
    spy.mockRestore();
    const old = await openRaw(name);
    expect(old.version).toBe(4);
    expect(canonical(await readStores(old))).toEqual(canonical(data));
    expect((await metadata(old)).find(row => row.id === "pre-v5").data)
      .toBe("original status-upgrade snapshot");
    old.close();
    const retry = await openDatabase(name);
    expect(canonical(await readSnapshot(retry))).toEqual(canonical(migrateLegacy(data, 4)));
    retry.close();
  });

  it.each([2, 3, 4])("imports schema %s backups without deleting old Trash, Paused, or Archived records", schemaVersion => {
    const data = oldData();
    const before = structuredClone(data);
    expect(parseBackup({ app: "wow-goals", schemaVersion, data })).toEqual(migrateLegacy(data, schemaVersion));
    expect(data).toEqual(before);
    const next = parseBackup({ app: "wow-goals", schemaVersion, data });
    expect(parseBackup(backupPayload(next))).toEqual(next);
  });
});
