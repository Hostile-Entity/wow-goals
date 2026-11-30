import { expect, test } from "@playwright/test";
import { moreAction, openMore, records, seed, tab } from "./helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

test("goal primary update, chart history and achievement preserve linked work", async ({
  page,
}) => {
  await seed(page);
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Goals", exact: true }).click();
  const card = page.locator("#item-goal-goal-a");
  await expect(card.getByText(/Published pages:/)).toBeVisible();
  await expect(card.getByText(/Contacts:/)).toHaveCount(0);
  await card.getByRole("button", { name: "Open", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "goal-a", exact: true });
  await dialog
    .getByRole("spinbutton", { name: "Primary metric value" })
    .fill("5");
  await dialog
    .getByRole("button", { name: "Update value", exact: true })
    .click();
  await expect
    .poll(async () => (await records(page, "goals"))[0].metrics[0].current)
    .toBe(5);
  await dialog
    .getByRole("button", { name: "Chart history", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Metric Charts", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Metric Charts", exact: true }),
  ).not.toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await moreAction(page, "Complete goal");
  await expect(dialog.getByText("Completed", { exact: true })).toBeVisible();
  await expect((await openMore(page)).getByRole("button", { name: "Reopen as Active", exact: true })).toBeVisible();
  expect(
    (await records(page, "tasks")).find((t) => t.id === "task-a").status,
  ).toBe("open");
});

test("tasks in a closed project stay visible and say that it is closed", async ({ page }) => {
  await seed(page);
  await tab(page, "Projects").click();
  await page.locator("#item-project-project-a").getByRole("button", { name: "Open", exact: true }).click();
  await moreAction(page, "Archive");
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await tab(page, "Tasks").click();
  const task = page.getByRole("region", { name: /^Now/ }).locator("#item-task-task-a");
  await expect(task).toContainText("Website project (project archived)");
  await expect(task.getByText(/Overdue by/)).toBeVisible();
});

test("goal metrics can be added, chosen and removed, but one always remains", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("./");
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Goals", exact: true }).click();
  await page.getByRole("button", { name: "New goal", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Create goal", exact: true });
  await editor.getByRole("textbox", { name: "Title", exact: true }).fill("Run");
  await expect(editor.getByRole("button", { name: /^Remove metric/ })).toHaveCount(0);
  await editor.getByRole("button", { name: "Add metric", exact: true }).click();
  await editor.getByRole("textbox", { name: "Metric name" }).last().fill("Distance");
  await editor.getByRole("radio", { name: "Show on the goal" }).last().check();
  await editor.getByRole("button", { name: "Add metric", exact: true }).click();
  await editor.getByRole("radio", { name: "Show on the goal" }).last().check();
  // Removing the chosen metric chooses another one.
  await editor.getByRole("button", { name: "Remove metric Metric" }).click();
  await expect(editor.getByRole("radio", { name: "Show on the goal" }).first()).toBeChecked();
  await editor.getByRole("radio", { name: "Show on the goal" }).last().check();
  expect(await editor.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  const [goal] = await records(page, "goals");
  expect(goal.metrics.map((metric: { name: string }) => metric.name)).toEqual(["Progress", "Distance"]);
  expect(goal.primaryMetricId).toBe(goal.metrics[1].id);
});
