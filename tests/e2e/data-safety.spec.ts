import { expect, test } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";
import { records, seed, tab, writeRecords } from "./helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

test("invalid backup is non-destructive and valid restore is atomic", async ({
  page,
}) => {
  await seed(page);
  const before = await records(page, "notes");
  await page.getByRole("button", { name: "Open app settings" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ data: {} })),
  });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Import failed");
  expect(await records(page, "notes")).toEqual(before);
  await page.getByRole("button", { name: "Open app settings" }).click();
  let confirms = 0;
  page.on("dialog", (dialog) => {
    confirms += 1;
    void (confirms === 1 ? dialog.accept() : dialog.dismiss());
  });
  const fixture = legacyFixture();
  fixture.notes[0].title = "Restored note";
  await page.locator('input[type="file"]').setInputFiles({
    name: "good.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ app: "wow-goals", schemaVersion: 1, data: fixture }),
    ),
  });
  await expect
    .poll(
      async () =>
        (await records(page, "notes")).find((n) => n.id === "note-a").title,
    )
    .toBe("Restored note");
  expect(
    (await records(page, "meta")).find((m) => m.id === "pre-import").data.notes,
  ).toEqual(before);
});

test("storage write failure keeps the draft and original data for a successful retry", async ({
  page,
}) => {
  await seed(page);
  await tab(page, "Inbox").click();
  const card = page.locator("#item-note-note-a");
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Edit note", exact: true });
  await dialog
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Retained draft");
  await page.evaluate(() => {
    const original: any = IDBObjectStore.prototype.put;
    (window as any).__restorePut = () => {
      IDBObjectStore.prototype.put = original;
    };
    IDBObjectStore.prototype.put = function (...args: any[]) {
      if (this.name === "notes")
        throw new DOMException("Simulated full disk", "QuotaExceededError");
      return original.apply(this, args);
    };
  });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Simulated full disk");
  expect(
    (await records(page, "notes")).find((note) => note.id === "note-a").title,
  ).toBe("Saved message");
  await expect(
    dialog.getByRole("textbox", { name: "Title", exact: true }),
  ).toHaveValue("Retained draft");
  await page.evaluate(() => (window as any).__restorePut());
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(
    (await records(page, "notes")).find((note) => note.id === "note-a").title,
  ).toBe("Retained draft");
});

test("stale editor refuses to overwrite a changed record", async ({ page }) => {
  await seed(page);
  await tab(page, "Tasks").click();
  await page
    .locator("#item-task-task-a")
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Edit task", exact: true });
  await dialog
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("My unsaved draft");
  const saved = (await records(page, "tasks")).find((task) => task.id === "task-a");
  await writeRecords(page, {
    tasks: [{ ...saved, title: "Other view edit", updatedAt: "2099-01-01T00:00:00.000Z" }],
  });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "changed in another view",
  );
  expect(
    (await records(page, "tasks")).find((task) => task.id === "task-a").title,
  ).toBe("Other view edit");
  await expect(
    dialog.getByRole("textbox", { name: "Title", exact: true }),
  ).toHaveValue("My unsaved draft");
});
