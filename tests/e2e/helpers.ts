import { expect, Page } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";

export const tab = (page: Page, name: string) =>
  page.getByRole("navigation").getByRole("button", { name, exact: true });

export async function seedDatabase(
  page: Page,
  data = legacyFixture(),
  // Most legacy fixture projects are Active; default to that explicit view.
  filters: Record<string, string> = { projects: "active" },
) {
  await createDatabase(page, data, 1);
  await page.evaluate((filters) => {
    localStorage.setItem("wowgoals-filters-v2", JSON.stringify(filters));
  }, filters);
}

/** Create an older database without opening the app, which would upgrade it. */
export async function createDatabase(page: Page, data: object, version: number, meta?: object) {
  await page.goto("icons/icon.svg");
  await page.evaluate(async ({ data, version, meta }) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("wow-goals-db", version);
      request.onupgradeneeded = () => {
        for (const [name, values] of Object.entries(data)) {
          const store = request.result.createObjectStore(name, { keyPath: "id" });
          for (const row of Array.isArray(values) ? values : [values]) store.put(row);
        }
        if (meta) request.result.createObjectStore("meta", { keyPath: "id" }).put(meta);
      };
      request.onsuccess = () => { request.result.close(); resolve(); };
      request.onerror = () => reject(request.error);
    });
  }, { data, version, meta });
}

/** Save rows in one transaction, without telling the app. */
export async function writeRecords(page: Page, rows: Record<string, unknown[]>) {
  await page.evaluate((rows) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("wow-goals-db");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(Object.keys(rows), "readwrite");
      for (const [name, values] of Object.entries(rows))
        for (const row of values) tx.objectStore(name).put(row);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), rows);
}

export async function databaseInfo(page: Page) {
  return page.evaluate(() => new Promise<{ version: number; stores: string[] }>((resolve, reject) => {
    const request = indexedDB.open("wow-goals-db");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      resolve({ version: db.version, stores: [...db.objectStoreNames] });
      db.close();
    };
  }));
}

export async function records(page: Page, store: string) {
  return page.evaluate(async store => new Promise<any[]>((resolve, reject) => {
    const request = indexedDB.open("wow-goals-db");
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction(store).objectStore(store).getAll();
      read.onsuccess = () => { resolve(read.result); db.close(); };
      read.onerror = () => { reject(read.error); db.close(); };
    };
    request.onerror = () => reject(request.error);
  }), store);
}

/** Open the More menu of the item that is open. */
export async function openMore(page: Page) {
  await page.locator("dialog[open] .editor-actions").last()
    .getByRole("button", { name: "More", exact: true }).click();
  return page.getByRole("dialog", { name: "More", exact: true });
}

export async function moreAction(page: Page, name: string) {
  await (await openMore(page)).getByRole("button", { name, exact: true }).click();
}

export async function turnInto(page: Page, name: "Task" | "Project" | "Goal") {
  await page.getByRole("dialog", { name: "Edit note", exact: true })
    .getByRole("button", { name: "Turn into…", exact: true }).click();
  await page.getByRole("dialog", { name: "Turn this note into…", exact: true })
    .getByRole("button", { name, exact: true }).click();
}

export function canonical<T>(data: T): T {
  const copy = structuredClone(data) as any;
  if (Array.isArray(copy)) copy.sort((a, b) => a.id.localeCompare(b.id));
  for (const value of Object.values(copy))
    if (Array.isArray(value)) value.sort((a, b) => a.id.localeCompare(b.id));
  return copy;
}

/** Start from the legacy data and let the app upgrade it. */
export async function seed(page: Page) {
  await seedDatabase(page);
  await page.goto("./");
  await expect(
    page.getByRole("heading", { name: "Inbox", exact: true }),
  ).toBeVisible();
}

/** Start sorting and go past the related notes, to one note at a time. */
export async function sortOneAtATime(page: Page, sort = page.getByRole("button", { name: "Sort notes" })) {
  await sort.click();
  await page.getByRole("dialog", { name: "Related notes" })
    .getByRole("button", { name: /^Next: one at a time/ }).click();
}
