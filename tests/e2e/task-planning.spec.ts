import { expect, test } from "@playwright/test";
import { NOW, at, find, open, task } from "./currentData";
import { records, tab } from "./helpers";

test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

test("planned tasks return on the custom day, and Undo after Done leaves nothing in Review", async ({ page }) => {
  await page.clock.install({ time: NOW });
  await open(page, {
    tasks: [task("Dream", { status: "someday" }), task("Plan me"), task("Working", { status: "doing" })],
  }, { dayStartHour: 5 });
  await tab(page, "Tasks").click();
  const region = (name: string) => page.getByRole("region", { name: new RegExp(`^${name}`) });
  await expect(region("Now")).toContainText("Working");
  await expect(page.locator("#item-task-Dream")).toBeHidden();
  await page.getByText("Someday 1").click();
  await expect(page.locator("#item-task-Dream")).toBeVisible();

  const editor = page.getByRole("dialog", { name: "Edit task" });
  const plan = page.locator("[id='item-task-Plan me']");
  await plan.getByRole("button", { name: "Edit", exact: true }).click();
  await editor.getByLabel("Planned date").fill("2026-11-19");
  await editor.getByRole("radio", { name: "Now", exact: true }).check();
  await expect(editor.getByText("Its dates show it in Next.", { exact: false })).toBeVisible();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(region("Next")).toContainText("Plan me");
  expect(await find(page, "tasks", "Plan me")).toMatchObject({ status: "doing", scheduledFor: "2026-11-19" });
  expect(await find(page, "tasks", "Plan me")).not.toHaveProperty("deadline", expect.any(String));
  await page.clock.fastForward(16 * 3600000 + 58 * 60000); // 04:58 is still the day before.
  await expect(region("Next")).toContainText("Plan me");
  await page.clock.fastForward(3 * 60000);
  await expect(region("Now")).toContainText("Plan me");

  const before = await find(page, "tasks", "Working");
  const completions = await records(page, "completions");
  await page.getByRole("button", { name: "Complete Working" }).click();
  await expect(page.locator("#item-task-Working")).toHaveCount(0);
  expect(await records(page, "completions")).toHaveLength(completions.length + 1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(region("Now")).toContainText("Working");
  expect(await find(page, "tasks", "Working")).toEqual(before);
  expect(await records(page, "completions")).toEqual(completions);
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Past weeks" }).click();
  await expect(page.locator(".review-grid")).toBeVisible();
  await expect(page.locator(".review-grid-value").filter({ hasText: /^1$/ })).toHaveCount(0);
});

test("a task's goal and project are in a closed section that names them, and stay saved", async ({ page }) => {
  const goal = { id: "g", title: "Health", description: "", createdAt: at, updatedAt: at, status: "active",
    metrics: [{ id: "m", name: "Progress", current: 0, target: 10 }], primaryMetricId: "m" };
  const project = { id: "p", title: "Website", description: "", createdAt: at, updatedAt: at, status: "active" };
  await open(page, { goals: [goal], projects: [project], tasks: [task("linked", { goalId: "g" })] });
  await tab(page, "Tasks").click();
  const edit = () => page.locator("#item-task-linked").getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit task" });
  const goals = editor.getByRole("combobox", { name: "Goal", exact: true });
  const projects = editor.getByRole("combobox", { name: "Project", exact: true });
  await edit();
  await expect(goals).toBeHidden();
  await expect(projects).toBeHidden();
  await expect(editor.locator(".editor-links summary")).toContainText("Health");
  await editor.getByText("Project and goal", { exact: true }).click();
  await expect(goals).toHaveValue("g");
  await projects.selectOption("p");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await edit();
  await expect(projects).toBeHidden();
  await editor.getByRole("textbox", { name: "Title" }).fill("Renamed");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(await find(page, "tasks", "linked")).toMatchObject({ title: "Renamed", goalId: "g", projectId: "p" });
});
