import { expect, test } from "@playwright/test";
import { migrateLegacy, migrateV1 } from "../../src/db/schema";
import { AppStateData } from "../../src/types";
import { legacyFixture } from "../fixtures/legacy";
import { canonical, createDatabase, databaseInfo, moreAction, records, seed, seedDatabase, tab } from "./helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

test("real v1 transition, compact projects, checklist edits, complete and reopen", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await seed(page);
  const raw = legacyFixture();
  expect(
    (await records(page, "projects")).find((p) => p.id === "project-a")
      .description,
  ).toBe(raw.projects[0].description);
  expect(
    canonical(
      (await records(page, "meta")).find((p) => p.id === "pre-v2").data.data,
    ),
  ).toEqual(canonical(raw));
  await tab(page, "Projects").click();
  const card = page.locator("#item-project-project-a");
  await expect(card.getByRole("button", { name: "Overdue task", exact: true })).toBeVisible();
  await expect(card.getByRole("checkbox")).toHaveCount(0);
  await card.getByRole("button", { name: "Open", exact: true }).click();
  let dialog = page.getByRole("dialog", {
    name: "Website project",
    exact: true,
  });
  await dialog
    .getByRole("checkbox", { name: "Write introduction", exact: true })
    .click();
  await expect(dialog.getByText("Active · 1 TODOs left")).toBeVisible();
  await dialog
    .getByRole("textbox", { name: "New TODO", exact: true })
    .fill("Publish the website");
  await dialog.getByRole("button", { name: "Add TODO", exact: true }).click();
  await expect(
    dialog.getByRole("checkbox", { name: "Publish the website" }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Edit project", exact: true })
    .click();
  const editor = page.getByRole("dialog", {
    name: "Edit project",
    exact: true,
  });
  await editor
    .getByRole("textbox", { name: "Short description", exact: true })
    .fill("A portfolio that makes contact easy.");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    card.getByText("A portfolio that makes contact easy."),
  ).toBeVisible();
  await card.getByRole("button", { name: "Open", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Website project", exact: true });
  page.once("dialog", (dialog) => dialog.accept());
  await moreAction(page, "Complete project");
  await expect(dialog.getByText("Completed · 2 TODOs left")).toBeVisible();
  expect(
    (await records(page, "tasks")).find((t) => t.id === "task-a").status,
  ).toBe("open");
  await moreAction(page, "Reopen as Active");
  await expect(dialog.getByText("Active · 2 TODOs left")).toBeVisible();
  const changed = (await records(page, "projects")).find(
    (p) => p.id === "project-a",
  );
  expect(changed.description.split("\n")[0]).toBe(
    raw.projects[0].description.split("\n")[0],
  );
  expect(changed.description).toContain("\n\n");
  expect(errors).toEqual([]);
});

test("blocked one-time upgrade waits for the old window without resetting data", async ({
  page,
  context,
}) => {
  await seedDatabase(page);
  const old = await context.newPage();
  await old.goto("icons/icon.svg");
  await old.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const request = indexedDB.open("wow-goals-db", 1);
      request.onsuccess = () => {
        (window as any).__legacyConnection = request.result;
        resolve();
      };
    });
  });
  await page.goto("./");
  await expect(
    page.getByText(/Close the other WowGoals tab\/window/),
  ).toBeVisible();
  expect(
    await old.evaluate(() => (window as any).__legacyConnection.version),
  ).toBe(1);
  await old.close();
  await expect(
    page.getByRole("heading", { name: "Inbox", exact: true }),
  ).toBeVisible();
  expect(await records(page, "notes")).toHaveLength(2);
  expect(
    (await records(page, "meta")).some((item) => item.id === "pre-v2"),
  ).toBe(true);
});

test("a real failed upgrade preserves v1 data and can retry without a reset", async ({
  page,
}) => {
  await seedDatabase(page);
  await page.addInitScript(() => {
    const original: any = IDBObjectStore.prototype.put;
    (window as any).__restoreMigrationPut = () => {
      IDBObjectStore.prototype.put = original;
    };
    IDBObjectStore.prototype.put = function (...args: any[]) {
      if (this.name === "tasks")
        throw new DOMException(
          "Simulated migration failure",
          "QuotaExceededError",
        );
      return original.apply(this, args);
    };
  });
  await page.goto("./");
  await expect(
    page.getByText("Simulated migration failure", { exact: true }),
  ).toBeVisible();
  const { version, stores } = await databaseInfo(page);
  expect(version).toBe(1);
  expect(stores).not.toContain("meta");
  expect(await records(page, "notes")).toEqual(legacyFixture().notes);
  await page.evaluate(() => (window as any).__restoreMigrationPut());
  await page
    .getByRole("button", { name: "Retry opening data", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Inbox", exact: true }),
  ).toBeVisible();
  expect(await records(page, "tasks")).toHaveLength(4);
  expect((await records(page, "notes"))[0].status).toBe("inbox");
});

for (const version of [2, 3]) {
test(`v${version} upgrade preserves everything but routines, uses only comfortable cards and records completion`, async ({ page }) => {
  const data = migrateV1(legacyFixture() as unknown as AppStateData);
  data.notes[0].status = "reference";
  data.settings.focusTaskIds = ["task-b"];
  delete (data.settings as Partial<AppStateData["settings"]>).listDensity;
  if (version === 3) Object.assign(data.settings, { listDensity: "compact" });
  await createDatabase(page, data, version, { id: "existing-safety", data: "keep" });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  expect((await databaseInfo(page)).stores).not.toContain("routines");
  for (const [store, before] of Object.entries(data)) {
    if (store === "routines") continue;
    const after = await records(page, store);
    if (store === "settings") expect(after[0]).toEqual({ ...before, listDensity: "comfortable", focusTaskIds: [] });
    else expect(canonical(after)).toEqual(canonical(migrateLegacy(data, version)[store as keyof AppStateData]));
  }
  const meta = await records(page, "meta");
  expect(canonical(meta.find(row => row.id === "pre-v4").data.data)).toEqual(canonical(data));
  expect(meta.find(row => row.id === "existing-safety").data).toBe("keep");
  await tab(page, "Tasks").click();
  await expect(page.getByRole("group", { name: "List density", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Compact|Comfortable/ })).toHaveCount(0);
  await page.reload();
  await tab(page, "Tasks").click();
  const card = page.locator("#item-task-task-b");
  await expect(card).not.toContainText("postponed");
  await expect(card.locator(".item-timestamp")).toHaveCount(0);
  await card.getByRole("button", { name: "Complete task-b", exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);
  expect((await records(page, "tasks")).find(t => t.id === "task-b").status).toBe("done");
  const completions = await records(page, "completions");
  expect(completions).toHaveLength(data.completions.length + 1);
  expect(completions).toEqual(expect.arrayContaining([
    ...data.completions,
    expect.objectContaining({ entityType: "task", entityId: "task-b" }),
  ]));
  await tab(page, "Inbox").click();
  await expect(page.locator("#item-note-note-a")).toHaveCount(0);
  await tab(page, "Library").click();
  await page.getByRole("button", { name: /^All notes/ }).click();
  await expect(page.locator("#item-note-note-a")).toContainText("Pinned");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
}
