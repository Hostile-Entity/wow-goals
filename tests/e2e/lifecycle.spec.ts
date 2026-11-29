import { expect, Page, test } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";
import { records, seedDatabase, tab } from "./helpers";

test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});
async function view(page: Page, name: string) {
  await page.locator(".filter-btn").click();
  await page.locator(".filter-menu").getByRole("button", { name, exact: true }).click();
}

test("each category offers exactly its statuses and All items, and keeps migrated archived items", async ({ page }) => {
  await seedDatabase(page, legacyFixture(), {});
  await page.goto("./");
  const categories = [
    { tab: "Tasks", initial: "Open", labels: ["Open", "Completed", "Archived", "All items"] },
    { tab: "Projects", initial: "Planned", labels: ["Planned", "Active", "Completed", "Archived", "All items"] },
    { tab: "More", sub: "Goals", initial: "Active", labels: ["Active", "Completed", "Archived", "All items"] },
    { tab: "More", sub: "Routines", initial: "On", labels: ["On", "Completed", "Archived", "All items"] },
  ];
  for (const category of categories) {
    await tab(page, category.tab).click();
    if (category.sub) await page.getByRole("button", { name: category.sub, exact: true }).click();
    await expect(page.locator(".filter-btn")).toHaveText(`View: ${category.initial}`);
    await page.locator(".filter-btn").click();
    await expect(page.locator(".filter-menu").getByRole("button")).toHaveText(category.labels);
    await page.locator(".filter-menu").getByRole("button", { name: "All items", exact: true }).click();
    const expectedCount = category.tab === "Tasks" ? 4 : category.tab === "Projects" ? 3 : category.sub === "Goals" ? 1 : 2;
    await expect(page.locator("[id^='item-']")).toHaveCount(expectedCount);
    if (category.sub !== "Goals") {
      await view(page, "Archived");
      await expect(page.locator("[id^='item-']")).toHaveCount(1);
    }
  }
  expect((await records(page, "tasks")).find(row => row.id === "task-discarded").status).toBe("archived");
  expect((await records(page, "projects")).find(row => row.id === "project-paused").status).toBe("archived");
  expect((await records(page, "routines")).find(row => row.id === "routine-discarded").status).toBe("archived");
});

test("pinned notes sort first, conversion archives them, and undo restores the pin", async ({ page }) => {
  const data = legacyFixture();
  data.notes.push({ ...data.notes[0], id: "newer-note", title: "Newer note", createdAt: "2099-01-01T12:00:00Z" });
  await seedDatabase(page, data, {});
  await page.goto("./");
  await page.getByRole("button", { name: "Select notes" }).click();
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: "Add to topic" }).click();
  await page.getByRole("textbox", { name: "New topic" }).fill("Ideas");
  await page.getByRole("button", { name: "Create and add" }).click();
  await tab(page, "Library").click();
  await page.getByRole("button", { name: /^Ideas/ }).click();
  const note = page.locator("#item-note-note-a");
  await expect(page.locator(".note-card").first()).toHaveAttribute("id", "item-note-newer-note");
  await note.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit note", exact: true });
  await editor.getByRole("button", { name: "Pin", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Unpin", exact: true })).toBeVisible();
  // Pinning from this editor must not make its own later edits look stale.
  await editor.getByRole("textbox", { name: "Title" }).fill("Edited after pinning");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.locator(".note-card").first()).toHaveAttribute("id", "item-note-note-a");
  await note.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.getByRole("button", { name: "Task", exact: true }).click();
  const result = page.getByRole("dialog", { name: "Edit task", exact: true });
  await expect(result.getByRole("button", { name: "Back to Library" })).toBeVisible();
  expect((await records(page, "notes")).find(row => row.id === "note-a"))
    .toMatchObject({ status: "archived", triagePreviousStatus: "reference", pinned: true });
  await page.getByRole("button", { name: "Undo conversion", exact: true }).click();
  await expect(note).toContainText("Pinned");
  await expect(page.getByRole("heading", { name: "Ideas", exact: true })).toBeVisible();
  const saved = (await records(page, "notes")).find(row => row.id === "note-a");
  expect(saved).toMatchObject({ status: "reference", pinned: true });
  expect(saved.topicIds).toHaveLength(1);
  expect(saved.triagedId).toBeUndefined();
});

test("routine Completed means today, survives archive/unarchive, and resets at the logical day boundary", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-13T12:00:00Z") });
  await seedDatabase(page, legacyFixture(), {});
  await page.goto("./");
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Routines", exact: true }).click();
  const routine = page.locator("#item-routine-routine-a");
  await routine.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit routine", exact: true });
  await editor.getByRole("button", { name: "Done today", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Undo today's completion", exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(routine).toHaveCount(0);
  await view(page, "Completed");
  await expect(routine).toBeVisible();
  expect((await records(page, "routines")).find(row => row.id === "routine-a").status).toBe("enabled");
  const completions = await records(page, "completions");
  expect(completions.some(row => row.entityId === "routine-a" && row.date === "2026-11-13")).toBe(true);
  await routine.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Done today", exact: true })).toHaveCount(0);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(routine).toHaveCount(0);
  await view(page, "Archived");
  await routine.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.getByRole("button", { name: "Unarchive to On", exact: true }).click();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await view(page, "Completed");
  await expect(routine).toBeVisible();
  expect(await records(page, "completions")).toEqual(completions);
  // Midnight alone must not reset a day that starts at 05:00.
  await page.clock.fastForward(16 * 3600000 + 59 * 60000);
  await expect(routine).toBeVisible();
  await page.clock.fastForward(60000);
  await expect(routine).toHaveCount(0);
  await view(page, "On");
  await expect(routine).toBeVisible();
  expect(await records(page, "completions")).toEqual(completions);
  await view(page, "All items");
  await expect(page.locator("[id^='item-routine-']")).toHaveCount(2);
});

test("tasks move between lists, archive, complete with history, and delete", async ({ page }) => {
  const data = legacyFixture();
  Object.assign(data.tasks[0], { deadline: undefined, lastPostponedAt: undefined });
  await seedDatabase(page, data, { tasks: "doing" }); // A view that no longer exists.
  await page.goto("./");
  await tab(page, "Tasks").click();
  await expect(page.locator(".filter-btn")).toHaveText("View: Open");
  const task = page.locator("#item-task-task-a");
  const editor = page.getByRole("dialog", { name: "Edit task", exact: true });
  await expect(page.getByRole("region", { name: /^Next/ }).locator("#item-task-task-a")).toBeVisible();
  await task.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.getByRole("combobox", { name: "List" }).selectOption("Now");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("region", { name: /^Now/ }).locator("#item-task-task-a")).toBeVisible();
  await task.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Done", exact: true })).toBeDisabled();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(task).toHaveCount(0);
  await view(page, "Archived");
  await task.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.getByRole("button", { name: "Unarchive to Now", exact: true }).click();
  await editor.getByRole("button", { name: "Done", exact: true }).click();
  await view(page, "Completed");
  await expect(task).toBeVisible();
  expect((await records(page, "completions")).filter(row => row.entityId === "task-a")).toHaveLength(1);
  await task.getByRole("button", { name: "Edit", exact: true }).click();
  page.once("dialog", dialog => dialog.accept());
  await editor.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(task).toHaveCount(0);
  expect((await records(page, "tasks")).some(row => row.id === "task-a")).toBe(false);
});
