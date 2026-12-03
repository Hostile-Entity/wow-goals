import { expect, Page, test } from "@playwright/test";
import { at, find, note, open, task, topic } from "./currentData";
import { moreAction, records, sortOneAtATime, tab, turnInto, writeRecords } from "./helpers";

test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

const SUNDAY = new Date("2026-11-29T12:00:00Z");
const reminder = (page: Page) => page.getByRole("region", { name: "Weekly review reminder" });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const item = (page: Page, id: string) => page.locator(`[data-item="${id}"]`);
const goal = (id: string, title: string) => ({
  id, title, description: "", createdAt: at, updatedAt: at, status: "active",
  metrics: [{ id: "m", name: "Progress", current: 2, target: 10 }], primaryMetricId: "m",
});
const project = (id: string, title: string, fields = {}) => ({
  id, title, description: "", summary: "", createdAt: at, updatedAt: at, status: "active", ...fields,
});

test("the Inbox reminder shows only on the review day, until it's hidden or the review is finished", async ({ page }) => {
  await page.clock.setFixedTime(SUNDAY);
  await open(page, {});
  await expect(reminder(page)).toBeVisible();
  await page.getByRole("button", { name: "Hide until next week" }).click();
  await expect(reminder(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Your Inbox is empty.")).toBeVisible();
  await expect(reminder(page)).toHaveCount(0);

  // A missed review day doesn't carry over.
  for (const [day, shown] of [["2026-12-05", 0], ["2026-12-06", 1], ["2026-12-07", 0]] as const) {
    await page.clock.setFixedTime(new Date(`${day}T12:00:00Z`));
    await page.reload();
    await expect(page.getByText("Your Inbox is empty.")).toBeVisible();
    await expect(reminder(page)).toHaveCount(shown);
  }

  await page.getByRole("button", { name: "Open app settings" }).click();
  const day = page.getByRole("combobox", { name: "Weekly review reminder" });
  await expect(day).toHaveValue("0");
  await day.selectOption("Monday");
  await expect.poll(async () => (await records(page, "settings"))[0].reviewDay).toBe(1);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await reminder(page).getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Weekly Review" })).toBeVisible();
  await expect(page.getByText("Nothing needs attention.")).toBeVisible();
  await page.getByRole("button", { name: "Finish review" }).click();
  await expect(tab(page, "Inbox")).toHaveAttribute("aria-current", "page");
  await expect(reminder(page)).toHaveCount(0);
  await tab(page, "More").click();
  await expect(page.getByRole("heading", { name: "Weekly Review" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Finish review" })).toHaveCount(0);
});

test("sorting takes the 5 oldest notes, keeps its place through every action, and puts skipped notes last", async ({ page }) => {
  await open(page, {
    topics: [topic("ideas", "Ideas")],
    notes: [1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
      note(`n${n}`, { createdAt: `2026-10-0${n}T12:00:00.000Z` })),
  });
  const sort = page.getByRole("button", { name: "Sort notes" });
  const editor = page.getByRole("dialog", { name: "Edit note" });
  const title = editor.getByRole("textbox", { name: "Title" });
  const skip = editor.getByRole("button", { name: "Skip", exact: true });
  const at = async (id: string, position: number) => {
    await expect(title).toHaveValue(id);
    await expect(editor.getByText(`Note ${position} of 5`)).toBeVisible();
  };
  // The related notes step opens even when nothing is related, and says so.
  await sort.click();
  const groups = page.getByRole("dialog", { name: "Related notes" });
  await expect(groups.getByText("No notes look related this time.", { exact: false })).toBeVisible();
  const unrelated = groups.getByRole("region", { name: "Not related" });
  await expect(unrelated.getByRole("heading")).toHaveText("Not related · 8 notes");
  await expect(unrelated.getByRole("listitem")).toHaveText(["n1", "n2", "n3", "n4", "n5"]);
  await expect(unrelated.getByText("and 3 more")).toBeVisible();
  await groups.getByRole("button", { name: "Next: one at a time (5)" }).click();
  await at("n1", 1);
  await title.fill("Unsaved");
  page.once("dialog", (dialog) => dialog.dismiss());
  await skip.click();
  await expect(title).toHaveValue("Unsaved");
  page.once("dialog", (dialog) => dialog.accept());
  await skip.click();
  await at("n2", 2);
  page.once("dialog", (dialog) => dialog.accept());
  await moreAction(page, "Delete note");
  await at("n3", 3);
  await turnInto(page, "Task");
  await at("n4", 4);
  await editor.getByRole("button", { name: "Open result" }).click();
  await page.getByRole("dialog", { name: "Edit task" }).getByRole("button", { name: "Close", exact: true }).click();
  await at("n4", 4);
  await editor.getByRole("button", { name: "Ideas" }).click();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await at("n5", 5);
  // Saving without a topic leaves the note to sort later.
  await editor.getByRole("textbox", { name: "Description" }).fill("More detail");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(await find(page, "notes", "n1")).toMatchObject({ title: "n1", status: "inbox" });
  expect(await find(page, "notes", "n5")).toMatchObject({ description: "More detail", status: "inbox" });

  await page.reload();
  await sortOneAtATime(page, sort);
  for (const id of ["n6", "n7", "n8", "n1", "n5"]) {
    await expect(title).toHaveValue(id);
    await skip.click();
  }
  await expect(editor).toHaveCount(0);

  // Opening a note normally isn't sorting.
  await page.locator("#item-note-n6").getByRole("button", { name: "Edit", exact: true }).click();
  await expect(title).toHaveValue("n6");
  await expect(skip).toHaveCount(0);
});

test("sorting starts with related notes, which can be sorted together, undone or skipped", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const time = (day: number, minute: number) => `2026-10-0${day}T21:${String(minute).padStart(2, "0")}:00.000Z`;
  const filed = (id: string, topicId: string) => note(id, { status: "reference", topicIds: [topicId] });
  await open(page, {
    topics: [topic("garden", "Garden"), topic("work", "Work")],
    notes: [
      { ...filed("g1", "garden"), title: "Plant tomatoes in April" },
      { ...filed("g2", "garden"), title: "Greenhouse needs new glass" },
      { ...filed("w1", "work"), title: "Ask Dana about the budget review" },
      { ...note("flights", { createdAt: time(1, 2) }), title: "Trip to Lisbon: book flights" },
      { ...note("hotel", { createdAt: time(1, 5) }), title: "Lisbon hotel options" },
      { ...note("tomatoes", { createdAt: time(2, 0) }), title: "Tomato varieties to try" },
      { ...note("budget", { createdAt: time(3, 0) }), title: "Budget review slides" },
      { ...note("door", { createdAt: time(4, 0) }), title: "Fix greenhouse door" },
      { ...note("shade", { createdAt: time(5, 0) }), title: "Greenhouse tomatoes need shade" },
    ],
  });
  await page.getByRole("button", { name: "Sort notes" }).click();
  const groups = page.getByRole("dialog", { name: "Related notes" });
  const lisbon = groups.getByRole("region", { name: "Group 1" });
  const garden = groups.getByRole("region", { name: "Group 2" });
  await expect(lisbon.getByRole("listitem")).toHaveText(["Trip to Lisbon: book flights", "Lisbon hotel options"]);
  await expect(garden.getByRole("listitem"))
    .toHaveText(["Tomato varieties to try", "Fix greenhouse door", "Greenhouse tomatoes need shade"]);
  const unrelated = groups.getByRole("region", { name: "Not related" });
  await expect(unrelated.getByRole("listitem")).toHaveText(["Budget review slides"]);
  expect(await groups.locator(".modal-body").evaluate((body) => body.scrollWidth <= body.clientWidth)).toBe(true);

  // One tap sorts a whole group, and Undo brings it back.
  await garden.getByRole("button", { name: "Garden suggested" }).click();
  await expect(groups.getByRole("status")).toHaveText("Added 3 notes to Garden.");
  await expect(groups.getByRole("region", { name: /^Group/ })).toHaveCount(1);
  expect(await find(page, "notes", "door")).toMatchObject({ status: "reference", topicIds: ["garden"] });
  await groups.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(groups.getByRole("region", { name: /^Group/ })).toHaveCount(2);
  expect(await find(page, "notes", "door")).toMatchObject({ status: "inbox", topicIds: [] });

  // A group that fits no topic can start one. A skipped group is sorted one note at a time.
  await lisbon.getByRole("button", { name: "New topic “Lisbon”" }).click();
  await expect(groups.getByRole("status")).toHaveText("Added 2 notes to Lisbon.");
  expect((await records(page, "topics")).map((row) => row.name).sort()).toEqual(["Garden", "Lisbon", "Work"]);
  await groups.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(groups.getByText("All groups are done.")).toBeVisible();
  // Skipped notes join the ones sorted one at a time.
  await expect(unrelated.getByRole("listitem")).toHaveText([
    "Tomato varieties to try", "Budget review slides", "Fix greenhouse door", "Greenhouse tomatoes need shade",
  ]);
  await groups.getByRole("button", { name: "Next: one at a time (4)" }).click();
  await expect(groups).toHaveCount(0);

  const editor = page.getByRole("dialog", { name: "Edit note" });
  const title = editor.getByRole("textbox", { name: "Title" });
  await expect(title).toHaveValue("Tomato varieties to try");
  await editor.getByRole("button", { name: "Skip", exact: true }).click();
  // The topic that fits is first and marked, but not chosen for you.
  await expect(title).toHaveValue("Budget review slides");
  const suggested = editor.locator(".topic-choice").first();
  await expect(suggested).toHaveAccessibleName("Work suggested");
  await expect(suggested).toHaveAttribute("aria-pressed", "false");
  await suggested.click();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(title).toHaveValue("Fix greenhouse door");
  expect(await find(page, "notes", "budget")).toMatchObject({ status: "reference", topicIds: ["work"] });
});

test("late tasks can be moved, archived and undone without changing deadlines", async ({ page }) => {
  await page.clock.setFixedTime(SUNDAY);
  await open(page, {
    tasks: [
      task("planned", { scheduledFor: "2026-11-20", deadline: "2026-12-20", status: "doing" }),
      task("overdue", { deadline: "2026-11-25" }),
      task("later", { scheduledFor: "2026-12-02" }),
      ...[1, 2, 3, 4].map((n) => task(`missed-${n}`, { scheduledFor: `2026-11-1${n}`, priority: 4 })),
    ],
  });
  await tab(page, "More").click();
  const late = region(page, "Late tasks");
  await expect(late.locator("[data-item]")).toHaveCount(5);
  await late.getByRole("button", { name: "Show all 6" }).click();
  await expect(late.locator("[data-item]")).toHaveCount(6);

  const overdue = item(page, "overdue");
  await expect(overdue.getByRole("button", { name: "Someday" })).toHaveCount(0);
  await overdue.getByRole("button", { name: "Change date" }).click();
  const editor = page.getByRole("dialog", { name: "Edit task" });
  await editor.getByLabel("Deadline").fill("2026-12-01");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(overdue).toHaveCount(0);
  await expect(region(page, "Next 7 days")).toContainText("Due Tue 1 Dec");

  const before = await find(page, "tasks", "planned");
  for (const [choice, after] of [
    ["Someday", { status: "someday", deadline: "2026-12-20" }],
    ["Archive", { status: "archived", deadline: "2026-12-20" }],
    ["Mon 30 Nov", { status: "doing", scheduledFor: "2026-11-30", deadline: "2026-12-20", postponedCount: 1 }],
  ] as const) {
    await item(page, "planned").getByRole("button", { name: choice, exact: true }).click();
    await expect(item(page, "planned")).toHaveCount(0);
    expect(await find(page, "tasks", "planned")).toMatchObject(after);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(item(page, "planned")).toBeVisible();
    expect(await find(page, "tasks", "planned")).toEqual(before);
  }
  expect((await records(page, "logs")).filter((log) => log.action === "undo-complete")).toEqual([]);

  // A change this screen missed is never overwritten.
  const changed = { ...before, title: "Changed elsewhere", updatedAt: "2026-11-29T11:00:00.000Z" };
  await writeRecords(page, { tasks: [changed] });
  await item(page, "planned").getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.locator(".review-wrap").getByRole("alert")).toContainText("changed in another view");
  expect(await find(page, "tasks", "planned")).toEqual(changed);

  await item(page, "missed-1").getByRole("button", { name: "Complete missed-1" }).click();
  await expect(item(page, "missed-1")).toHaveCount(0);
  expect(await records(page, "completions")).toHaveLength(1);
});

test("goals and projects without a next step get a task that's already linked", async ({ page }) => {
  await page.clock.setFixedTime(SUNDAY);
  await open(page, {
    goals: [goal("g1", "Grow revenue"), goal("g2", "Hire two people")],
    projects: [
      project("p1", "Website", { goalId: "g1", description: "[x] Pick host\n[ ] Write copy" }),
      project("p2", "Office move", { deadline: "2026-11-25" }),
    ],
  });
  await tab(page, "More").click();
  await expect(item(page, "g1")).toContainText("Next: Write copy");
  await expect(item(page, "g1").getByRole("button", { name: "Add task" })).toHaveCount(0);
  await expect(item(page, "g2")).toContainText("No next step");
  await expect(item(page, "p2")).toContainText("Overdue by 4 days · No next step");
  await expect(item(page, "p1")).toHaveCount(0);

  const create = page.getByRole("dialog", { name: "Create task" });
  for (const [id, title] of [["g2", "Write job post"], ["p2", "Call movers"]]) {
    await item(page, id).getByRole("button", { name: "Add task" }).click();
    await create.getByRole("textbox", { name: "Title" }).fill(title);
    await create.getByRole("button", { name: "Save", exact: true }).click();
    await expect(create).toHaveCount(0);
  }
  await expect(item(page, "g2")).toContainText("Next: Write job post");
  await expect(item(page, "p2")).toContainText("Overdue by 4 days");
  await expect(item(page, "p2")).not.toContainText("No next step");
  const tasks = await records(page, "tasks");
  expect(tasks.find((row) => row.title === "Write job post")).toMatchObject({ goalId: "g2" });
  expect(tasks.find((row) => row.title === "Call movers")).toMatchObject({ projectId: "p2" });
  expect(tasks.every((row) => !("sourceNoteId" in row))).toBe(true);
});

test("Past weeks keeps older saved reviews readable", async ({ page }) => {
  await page.clock.setFixedTime(SUNDAY);
  const review = {
    id: "r", weekKey: "2026-W47", inboxCleared: true, tasksPrioritized: false,
    weekPlanned: true, goalsChecked: false, note: "A useful week", createdAt: "2026-11-20T12:00:00.000Z",
  };
  await open(page, { reviews: [review] });
  await tab(page, "More").click();
  const past = page.getByRole("button", { name: "Past weeks" });
  await expect(past).toHaveAttribute("aria-expanded", "false");
  await past.click();
  await expect(page.getByRole("heading", { name: "2026 W48" })).toBeVisible();
  await page.getByRole("button", { name: "Prev", exact: true }).click();
  await expect(region(page, "Saved review")).toContainText("A useful week");
  await expect(region(page, "Saved review")).toContainText("Notes cleaned · Week planned");
  expect(await records(page, "reviews")).toEqual([review]);
});

for (const theme of ["light", "wow"]) {
  test(`the reminder, sorting and review fit a narrow phone in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.clock.setFixedTime(SUNDAY);
    const long = "A long title for something important ".repeat(3).trim();
    await open(page, {
      notes: [note("n", { title: long })],
      tasks: [task("t", { title: long, scheduledFor: "2026-11-20" }), task("soon", { title: long, deadline: "2026-12-01" })],
      goals: [goal("g", long)],
      projects: [project("p", long)],
    }, { theme });
    const fits = () => page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll(
        ".section-head, .review-reminder, .sorting-row, .main, .review-row, .link-row",
      )].every((element) => element.scrollWidth <= element.clientWidth + 1));
    await expect(reminder(page)).toBeVisible();
    expect(await fits()).toBe(true);
    for (const button of await reminder(page).getByRole("button").all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.getByRole("button", { name: "Sort notes" }).click();
    await expect(page.getByRole("dialog", { name: "Related notes" })).toBeVisible();
    expect(await fits()).toBe(true);
    await page.getByRole("button", { name: "Next: one at a time (1)" }).click();
    await expect(page.getByText("Note 1 of 1")).toBeVisible();
    expect(await fits()).toBe(true);
    await page.keyboard.press("Escape");
    await reminder(page).getByRole("button", { name: "Start", exact: true }).click();
    await expect(region(page, "Next 7 days")).toBeVisible();
    expect(await fits()).toBe(true);
  });
}
