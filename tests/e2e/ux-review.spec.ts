import { expect, test } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";
import { moreAction, records, seedDatabase, tab, turnInto } from "./helpers";

test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

test("capture, process and pause an inbox of about 100 notes without losing mixed notes", async ({ page }) => {
  const data = legacyFixture();
  for (let i = 0; i < 98; i++) {
    data.notes.push({
      ...data.notes[0], id: `inbox-${i}`, title: `Inbox note ${i}`,
      createdAt: new Date(Date.UTC(2026, 9, 2, 0, i)).toISOString(),
    });
  }
  await seedDatabase(page, data);
  await page.goto("./");
  await expect(tab(page, "Inbox")).toHaveAttribute("aria-current", "page");
  await page.getByRole("textbox", { name: "Add a note..." }).fill("Mixed notes\nCall the vendor\nSave the link");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Mixed notes", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review inbox" })).toHaveCount(0);
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Review inbox" }).click();

  const note = page.getByRole("dialog", { name: "Edit note" });
  const title = note.getByRole("textbox", { name: "Title" });
  await expect(title).toHaveValue("Mixed notes");
  await note.getByRole("button", { name: "Add task" }).click();
  const task = page.getByRole("dialog", { name: "Create task" });
  await task.getByRole("textbox", { name: "Title" }).fill("Call the vendor");
  await task.getByRole("button", { name: "Save", exact: true }).click();
  await expect(title).toHaveValue("Mixed notes");
  await expect(note.getByRole("textbox", { name: "Description" })).toHaveValue("Call the vendor\nSave the link");
  await moreAction(page, "Archive");
  await expect(title).toHaveValue("Inbox note 97");
  await turnInto(page, "Task");
  await expect(title).toHaveValue("Inbox note 96");
  await expect(note.getByRole("button", { name: "Undo conversion" })).toBeVisible();
  await note.getByRole("button", { name: "Open result" }).click();
  const result = page.getByRole("dialog", { name: "Edit task" });
  await expect(result.getByRole("textbox", { name: "Title" })).toHaveValue("Inbox note 97");
  await result.getByRole("radio", { name: "Now", exact: true }).check();
  await result.getByRole("button", { name: "Save", exact: true }).click();
  await expect(title).toHaveValue("Inbox note 96");
  await note.getByRole("button", { name: "Undo conversion" }).click();
  await expect(note.getByRole("alert")).toContainText("has been used or changed");
  await note.getByRole("button", { name: "Dismiss" }).click();
  await turnInto(page, "Task");
  await expect(title).toHaveValue("Inbox note 95");
  await note.getByRole("button", { name: "Undo conversion" }).click();
  await expect(note.getByRole("button", { name: "Undo conversion" })).toHaveCount(0);
  await expect(title).toHaveValue("Inbox note 95");
  await note.getByRole("button", { name: "Close", exact: true }).click();
  await expect(note).toHaveCount(0);
  expect((await records(page, "notes")).find(row => row.title === "Mixed notes"))
    .toMatchObject({ status: "archived", description: "Call the vendor\nSave the link" });
  expect((await records(page, "tasks")).map(row => row.title)).toContain("Call the vendor");
  expect((await records(page, "tasks")).map(row => row.title)).not.toContain("Inbox note 96");
});

test("a stale disposition stays on the note and the final successful disposition closes triage", async ({ page, context }) => {
  await seedDatabase(page);
  await page.goto("./");
  await tab(page, "More").click();
  const review = page.getByRole("button", { name: "Review inbox" });
  await review.click();
  const note = page.getByRole("dialog", { name: "Edit note" });
  const other = await context.newPage();
  await other.goto("./");
  await tab(other, "More").click();
  await other.getByRole("button", { name: "Review inbox" }).click();
  const otherNote = other.getByRole("dialog", { name: "Edit note" });
  await otherNote.getByRole("textbox", { name: "Title" }).fill("Revised elsewhere");
  await otherNote.getByRole("button", { name: "Save", exact: true }).click();
  await expect(otherNote).toHaveCount(0);
  await moreAction(page, "Archive");
  await expect(note.getByRole("alert")).toContainText("changed in another view");
  await expect(note.getByRole("textbox", { name: "Title" })).toHaveValue("Saved message");
  await note.getByRole("button", { name: "Close", exact: true }).click();
  await review.click();
  await expect(note.getByRole("textbox", { name: "Title" })).toHaveValue("Revised elsewhere");
  await moreAction(page, "Archive");
  await expect(note).toHaveCount(0);
  await expect(review).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Weekly Review" })).toBeVisible();
});

test("weekly review and Projects show one linked task, advance after completion and ignore local checklists", async ({ page }) => {
  const data = legacyFixture();
  data.projects.push({ ...data.projects[0], id: "local", title: "Only a checklist" });
  data.tasks.push({ ...data.tasks[1], id: "next", title: "Second linked task", projectId: "project-a" });
  await page.clock.setFixedTime(new Date("2026-11-18T12:00:00Z"));
  await seedDatabase(page, data);
  await page.goto("./");
  await tab(page, "More").click();
  const website = page.locator(".review-project-row").filter({ hasText: "Website project" });
  await expect(website.getByRole("button", { name: "Second linked task" })).toHaveCount(0);
  await expect(page.locator(".review-project-row").filter({ hasText: "Only a checklist" }))
    .toContainText("No open task");
  await website.getByRole("button", { name: "Overdue task" }).click();
  const editor = page.getByRole("dialog", { name: "Edit task" });
  await editor.getByRole("button", { name: "Done", exact: true }).click();
  await expect(website.getByRole("button", { name: "Second linked task" })).toBeVisible();
  await tab(page, "Projects").click();
  const card = page.locator("#item-project-project-a");
  await card.getByRole("button", { name: "Second linked task" }).click();
  await moreAction(page, "Archive");
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(card).toContainText("No open task");
});

for (const theme of ["light", "wow"]) {
  test(`priority rails and footer deadlines fit and stay keyboard accessible in ${theme}`, async ({ page }) => {
    const data = legacyFixture();
    data.settings.theme = theme;
    data.tasks.push({
      ...data.tasks[1], id: "normal", title: "Normal due now", priority: 2, deadline: "2026-11-18",
    });
    await page.setViewportSize({ width: 320, height: 700 });
    await page.clock.setFixedTime(new Date("2026-11-18T12:00:00Z"));
    await seedDatabase(page, data);
    await page.goto("./");
    await tab(page, "Tasks").press("Enter");
    await page.getByRole("button", { name: "New task", exact: true }).press("Enter");
    const editor = page.getByRole("dialog", { name: "Create task" });
    await editor.getByRole("textbox", { name: "Title" }).fill("Optional follow-up");
    const priority = editor.getByRole("group", { name: "Priority" });
    await expect(priority.getByRole("radio")).toHaveCount(4);
    await expect(priority.getByRole("radio", { name: "Normal", exact: true })).toBeChecked();
    // Arrow keys move between the choices, as in any group of radio buttons.
    await priority.getByRole("radio", { name: "Normal", exact: true }).press("ArrowRight");
    await expect(priority.getByRole("radio", { name: "Low", exact: true })).toBeChecked();
    await page.keyboard.press("ArrowRight");
    await expect(priority.getByRole("radio", { name: "Optional", exact: true })).toBeChecked();
    for (const choice of await editor.locator(".choice").all()) {
      const box = (await choice.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      expect(await choice.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await editor.getByRole("button", { name: "Save", exact: true }).press("Enter");
    const cards = page.locator(".task-list article");
    await expect(cards).toHaveCount(4);
    await expect(cards.getByText(/^(Normal|Low|High|Optional)$/)).toHaveCount(0);
    await expect(page.locator("#item-task-normal .card-footer-left .task-deadline-today")).toHaveText("Due today");
    await expect(page.locator("#item-task-task-a .card-footer-left .task-deadline-overdue")).toHaveText(/Overdue by/);
    await expect(page.locator("#item-task-task-b .task-deadline")).toHaveCount(0);
    // Labels stand out, but fit in the normal 18px line.
    for (const label of await page.locator(".task-deadline").all())
      expect((await label.boundingBox())!.height).toBeLessThanOrEqual(18);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const rails = await cards.evaluateAll(items => items.map(card => {
      const style = getComputedStyle(card, "::before");
      return [style.width, style.backgroundColor];
    }));
    expect(rails.map(([width]) => width)).toEqual(["5px", "5px", "5px", "5px"]);
    const colors = rails.map(([, color]) => color);
    expect(new Set(colors).size).toBe(4);
    if (theme === "wow")
      expect(colors).toEqual(["rgb(243, 218, 92)", "rgb(111, 209, 132)", "rgb(255, 125, 112)", "rgb(169, 176, 184)"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
