import { expect, test } from "@playwright/test";
import { DB_VERSION } from "../../src/db/schema";
import { moreAction, records, seed, tab } from "./helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

test("remembered filters, search reveal and dirty dialog keyboard protection", async ({
  page,
}) => {
  await seed(page);
  await tab(page, "Tasks").click();
  await page
    .getByRole("button", { name: "View: Open", exact: true })
    .click();
  await page.getByRole("button", { name: "Completed", exact: true }).click();
  await page.reload();
  await tab(page, "Tasks").click();
  await expect(
    page.getByRole("button", { name: "View: Completed", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search Tasks" })
    .fill("Overdue task");
  await page.getByRole("button", { name: /Overdue task/ }).click();
  await expect(page.locator("#item-task-task-a")).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("wowgoals-filters-v2")!).tasks,
    ),
  ).toBe("done");
  await page
    .locator("#item-task-task-a")
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Edit task", exact: true });
  await dialog
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Unsaved task");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("textbox", { name: "Title", exact: true }),
  ).toHaveValue("Unsaved task");
  await dialog.getByRole("button", { name: "Close", exact: true }).focus();
  await page.keyboard.press("Shift+Tab");
  expect(
    await page.evaluate(() => !!document.activeElement?.closest("dialog")),
  ).toBe(true);
  page.once("dialog", (dialog) => dialog.accept());
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
});

test("fresh create flows, task completion, review and full reset", async ({
  page,
}) => {
  await page.goto("./");
  await tab(page, "Inbox").click();
  await page
    .getByRole("textbox", { name: "Add a note..." })
    .fill("Keyboard capture");
  await page.getByRole("button", { name: "Add", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("Keyboard capture", { exact: true }),
  ).toBeVisible();
  await tab(page, "Tasks").click();
  await page.getByRole("button", { name: "New task", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Create task", exact: true });
  await dialog
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Fresh task");
  await expect(
    dialog.getByRole("radio", { name: "Normal", exact: true }),
  ).toBeChecked();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .locator(".entity-card")
    .filter({ hasText: "Fresh task" })
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Done", exact: true })
    .click();
  await expect
    .poll(async () => (await records(page, "completions")).length)
    .toBe(1);
  await tab(page, "Projects").click();
  await page.getByRole("button", { name: "New project", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Create project", exact: true });
  await dialog
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Fresh project");
  await dialog
    .getByRole("textbox", { name: "Short description", exact: true })
    .fill("Independent prose");
  await dialog
    .getByRole("textbox", { name: "TODOs, one per line", exact: true })
    .fill("[ ] Prepare\n[x] Research");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".entity-card").filter({ hasText: "Fresh project" })
    .getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("dialog").getByText(/1 TODOs left/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Goals", exact: true }).click();
  await page.getByRole("button", { name: "New goal", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Create goal", exact: true });
  await dialog
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Health");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByPlaceholder("What changed this week?").fill("A useful week");
  await page
    .getByRole("button", { name: "Save Weekly Review", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Edit", exact: true }),
  ).toBeVisible();
  await page.reload();
  await tab(page, "More").click();
  await expect(page.getByPlaceholder("What changed this week?")).toHaveValue(
    "A useful week",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Open app settings" }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete all data", exact: true })
    .click();
  await expect.poll(async () => (await records(page, "tasks")).length).toBe(0);
  expect(await records(page, "meta")).toEqual([{ id: "status-schema", data: DB_VERSION }]);
  expect(await records(page, "notes")).toEqual([]);
});

test("Archive is reversible while Delete is permanent and requires confirmation", async ({ page }) => {
  await seed(page);
  await tab(page, "Inbox").click();
  await page.locator("#item-note-note-a").getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit note", exact: true });
  await expect(editor.getByText("Danger zone", { exact: true })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Discard", exact: true })).toHaveCount(0);
  page.once("dialog", dialog => dialog.dismiss());
  await moreAction(page, "Delete note");
  expect((await records(page, "notes")).find(n => n.id === "note-a").status).toBe("inbox");
  await moreAction(page, "Archive");
  await expect.poll(async () => (await records(page, "notes")).find(n => n.id === "note-a").status).toBe("archived");
  await expect(editor).toHaveCount(0);
  await tab(page, "Library").click();
  await page.getByRole("button", { name: /^All notes/ }).click();
  await page.getByRole("button", { name: "View: Active", exact: true }).click();
  await page.getByRole("button", { name: "Archived", exact: true }).click();
  await page.locator("#item-note-note-a").getByRole("button", { name: "Edit", exact: true }).click();
  await moreAction(page, "Unarchive to Inbox");
  await expect.poll(async () => (await records(page, "notes")).find(n => n.id === "note-a").status).toBe("inbox");
  page.once("dialog", dialog => dialog.accept());
  await moreAction(page, "Delete note");
  await expect(editor).toHaveCount(0);
  expect((await records(page, "notes")).some(n => n.id === "note-a")).toBe(false);
});
