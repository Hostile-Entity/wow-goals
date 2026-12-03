import { expect, test } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";
import { openMore, records, seed, seedDatabase, tab } from "./helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

test("Escape closes a note menu before the editor, and returns focus without losing edits", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seed(page);
  await page.locator("#item-note-note-a").getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit note", exact: true });
  const description = editor.getByRole("textbox", { name: "Description", exact: true });
  await description.fill("Unsaved");
  for (const [button, title, last] of [["More", "More", "Delete note"], ["Turn into…", "Turn this note into…", "Goal"]]) {
    const opener = editor.getByRole("button", { name: button, exact: true });
    await opener.press("Enter");
    const menu = page.getByRole("dialog", { name: title, exact: true });
    await expect(menu).toBeInViewport({ ratio: 1 });
    await expect(menu.getByRole("button", { name: "Close", exact: true })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(menu.getByRole("button", { name: last, exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(description).toHaveValue("Unsaved");
  }
  // Declining to lose the edits leaves the menu open and the note unchanged.
  const menu = await openMore(page);
  page.once("dialog", dialog => dialog.dismiss());
  await menu.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  page.once("dialog", dialog => dialog.accept());
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  expect((await records(page, "notes")).find(n => n.id === "note-a"))
    .toMatchObject({ status: "inbox", description: "Line one\nLine two\n🙂" });
});

test("phone editor keeps stacked fields, a separate reachable Save bar, and no horizontal overflow", async ({ page }) => {
  await seed(page);
  await tab(page, "Tasks").click();
  await page.getByRole("button", { name: "New task", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Create task", exact: true });
  for (const size of [{ width: 390, height: 780 }, { width: 320, height: 640 }, { width: 360, height: 420 }]) {
    await page.setViewportSize(size);
    await expect(editor).toBeVisible();
    await expect.poll(async () => editor.evaluate(el => Math.round(el.getBoundingClientRect().height))).toBe(size.height);
    const metrics = await editor.evaluate(el => {
      const body = el.querySelector(".modal-body") as HTMLElement;
      const header = el.querySelector(".card-top")!.getBoundingClientRect();
      const footer = el.querySelector(".modal-footer")!.getBoundingClientRect();
      const content = body.getBoundingClientRect();
      const deadline = el.querySelector("input[type=date]")!;
      const label = deadline.previousElementSibling!.getBoundingClientRect();
      const input = deadline.getBoundingClientRect();
      return { overflow: body.scrollWidth > body.clientWidth, stacked: label.bottom <= input.top,
        unobscured: content.top >= header.bottom && content.bottom <= footer.top,
        inputFont: parseFloat(getComputedStyle(deadline).fontSize) };
    });
    expect(metrics).toEqual({ overflow: false, stacked: true, unobscured: true, inputFont: 16 });
    const project = editor.getByRole("combobox", { name: "Project", exact: true });
    if (!await project.isVisible()) await editor.getByText("Project and goal", { exact: true }).click();
    await project.selectOption("project-a");
    const save = editor.getByRole("button", { name: "Save", exact: true });
    await expect(save).toBeInViewport();
    const footer = editor.locator(".modal-footer");
    expect((await footer.boundingBox())!.y + (await footer.boundingBox())!.height).toBeLessThanOrEqual(size.height + 1);
  }
  await editor.getByRole("textbox", { name: "Title", exact: true }).fill("Created from small phone");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect((await records(page, "tasks")).find(t => t.title === "Created from small phone").projectId).toBe("project-a");
});

test("task editing shows the planned date, keeps compact actions, and preserves scheduled dates", async ({ page }) => {
  const data = legacyFixture();
  await seedDatabase(page, data);
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  const scheduledFor = (await records(page, "tasks")).find(task => task.id === "task-a").scheduledFor;
  expect(scheduledFor).toBeTruthy();
  await expect(page.getByRole("button", { name: "View all tasks", exact: true })).toHaveCount(0);
  await tab(page, "Tasks").click();
  await page.locator("#item-task-task-a").getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit task", exact: true });
  await expect(editor.getByLabel("Planned date", { exact: true })).toHaveValue(scheduledFor);
  // Done and Snooze stay one tap away. Everything else is under More.
  const bottoms = [];
  for (const name of ["Done", "Snooze", "More", "Save"]) {
    const box = (await editor.getByRole("button", { name, exact: true }).boundingBox())!;
    expect(box.height).toBeCloseTo(46);
    bottoms.push(Math.round(box.y + box.height));
  }
  expect(new Set(bottoms).size).toBe(1);
  const more = await openMore(page);
  for (const text of ["Created", "Updated", "Postponed"])
    await expect(more.getByText(text, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await editor.getByRole("textbox", { name: "Title", exact: true }).fill("Renamed scheduled task");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect((await records(page, "tasks")).find(task => task.id === "task-a").scheduledFor).toBe(scheduledFor);
});

test("project details keep the new TODO box and actions in reach below the list", async ({ page }) => {
  await page.setViewportSize({ width: 337, height: 420 });
  const data = legacyFixture();
  data.projects[0].description = Array.from({ length: 20 }, (_, i) => `[ ] TODO ${i + 1}`).join("\n");
  await seedDatabase(page, data);
  await page.goto("./");
  await tab(page, "Projects").click();
  await page.locator("#item-project-project-a").getByRole("button", { name: "Open", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Website project", exact: true });
  for (const name of ["Add TODO", "Edit project", "More", "Close"])
    await expect(dialog.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
  await dialog.getByRole("textbox", { name: "New TODO" }).fill("One more");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("checkbox", { name: "One more" })).toHaveCount(1);
  await expect(dialog.getByRole("textbox", { name: "New TODO" })).toHaveValue("");
});

test("a deleted project TODO can be put back in the same place", async ({ page }) => {
  const data = legacyFixture();
  data.projects[0].description = "Notes first\n[ ] Order parts\n[ ] Call supplier\n[x] Pick a date";
  await seedDatabase(page, data);
  await page.goto("./");
  await tab(page, "Projects").click();
  await page.locator("#item-project-project-a").getByRole("button", { name: "Open", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Website project", exact: true });
  await dialog.locator(".detail-todo").filter({ hasText: "Order parts" })
    .getByRole("button", { name: "Edit", exact: true }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Deleted “Order parts”.");
  await expect(dialog.getByRole("checkbox", { name: "Order parts" })).toHaveCount(0);
  const project = async () => (await records(page, "projects")).find(row => row.id === "project-a");
  expect((await project()).description).toBe("Notes first\n[ ] Call supplier\n[x] Pick a date");

  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveCount(0);
  await expect(dialog.getByRole("checkbox", { name: "Order parts" })).toHaveCount(1);
  expect((await project()).description).toBe(data.projects[0].description);
});

for (const type of ["task", "project"] as const) {
  test(`the ${type} editor has a six-line box that copies unsaved text, with a fallback`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 360, height: 800 });
    await seed(page);
    if (type === "task") {
      await tab(page, "Tasks").click();
      await page.locator("#item-task-task-a").getByRole("button", { name: "Edit", exact: true }).click();
    } else {
      await tab(page, "Projects").click();
      await page.locator("#item-project-project-a").getByRole("button", { name: "Open", exact: true }).click();
      await page.getByRole("button", { name: "Edit project", exact: true }).click();
    }
    const editor = page.getByRole("dialog", { name: `Edit ${type}`, exact: true });
    const field = editor.getByRole("textbox", {
      name: type === "task" ? "Description" : "TODOs, one per line", exact: true,
    });
    expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(155);
    await editor.getByRole("textbox", { name: "Title", exact: true }).fill("Unsaved title");
    await field.fill("[ ] One\n[ ] Two");
    const copy = editor.getByRole("button", { name: "Copy text", exact: true });
    const box = (await editor.locator(".text-box").boundingBox())!;
    const button = (await copy.boundingBox())!;
    expect(box.x + box.width - button.x - button.width).toBeLessThanOrEqual(6);
    expect(box.y + box.height - button.y - button.height).toBeLessThanOrEqual(6);
    await copy.click();
    await expect(editor.getByRole("status")).toHaveText("Copied.");
    // A task is copied whole. A project's button copies only its TODOs.
    const expected = type === "task" ? "Unsaved title\n[ ] One\n[ ] Two" : "[ ] One\n[ ] Two";
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    await page.evaluate(() => Object.defineProperty(navigator.clipboard, "writeText", {
      value: () => Promise.reject(new DOMException("Denied", "NotAllowedError")), configurable: true,
    }));
    await copy.click();
    await expect(editor.getByRole("textbox", { name: "Message to copy" })).toHaveValue(expected);
    expect(await editor.locator(".modal-body").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}

test("note description grows with the viewport while title and actions stay visible", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await seed(page);
  await tab(page, "Inbox").click();
  await page.locator("#item-note-note-a").getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit note", exact: true });
  const description = editor.getByRole("textbox", { name: "Description", exact: true });
  const heights: number[] = [];
  for (const height of [780, 980]) {
    await page.setViewportSize({ width: 390, height });
    await expect.poll(() => editor.evaluate(el => Math.round(el.getBoundingClientRect().height))).toBe(height);
    await expect(description).toBeInViewport({ ratio: 1 });
    await expect(editor.getByRole("textbox", { name: "Title", exact: true })).toBeInViewport({ ratio: 1 });
    for (const name of ["Close", "Copy text", "Add task", "Turn into…", "More", "Save"]) {
      await expect(editor.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
    heights.push((await description.boundingBox())!.height);
    expect(await editor.locator(".modal-body").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  }
  expect(heights[0]).toBeGreaterThan(96);
  expect(heights[1] - heights[0]).toBeCloseTo(200, 0);
  await expect(editor.getByRole("button", { name: "Other types", exact: true })).toHaveCount(0);
  // Only the text scrolls, so two scroll areas never compete.
  const scrolls = () => editor.evaluate(el => [".modal-body", "textarea[aria-label=Description]"].map(selector => {
    const area = el.querySelector(selector)!;
    return area.scrollHeight - area.clientHeight > 1;
  }));
  await description.fill(Array.from({ length: 80 }, (_, i) => `Line ${i + 1}`).join("\n"));
  expect(await scrolls()).toEqual([false, true]);
  // About the space left above a phone keyboard
  await page.setViewportSize({ width: 320, height: 340 });
  await expect(editor.getByRole("button", { name: "Save", exact: true })).toBeInViewport({ ratio: 1 });
  expect((await description.boundingBox())!.height).toBeGreaterThanOrEqual(72);
  expect(await scrolls()).toEqual([false, true]);
  await page.setViewportSize({ width: 320, height: 420 });
  const remove = (await openMore(page)).getByRole("button", { name: "Delete note", exact: true });
  await remove.scrollIntoViewIfNeeded();
  await expect(remove).toBeInViewport({ ratio: 1 });
});

test("note composer centers one line and still grows, scrolls and captures multiline text", async ({ page }) => {
  await page.goto("./");
  await tab(page, "Inbox").click();
  const composer = page.getByRole("textbox", { name: "Add a note...", exact: true });
  async function checkSingleLine() {
    await expect.poll(async () => composer.evaluate(el => Math.round(el.getBoundingClientRect().height))).toBe(46);
    const geometry = await composer.evaluate(el => {
      const s = getComputedStyle(el);
      return { top: parseFloat(s.paddingTop), bottom: parseFloat(s.paddingBottom),
        content: el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom),
        line: parseFloat(s.lineHeight), font: parseFloat(s.fontSize) };
    });
    expect(geometry.top).toBe(geometry.bottom);
    expect(geometry.content).toBe(geometry.line);
    expect(geometry.font).toBe(16);
  }
  await checkSingleLine();
  await composer.fill("One line");
  await checkSingleLine();
  await composer.fill("Multiline title\nSecond line\nThird line");
  await expect.poll(async () => composer.evaluate(el => el.clientHeight)).toBeGreaterThan(46);
  expect(await composer.evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true);
  await composer.fill(Array.from({ length: 9 }, (_, i) => `Line ${i + 1}`).join("\n"));
  await expect(composer).toHaveCSS("overflow-y", "auto");
  expect((await composer.boundingBox())!.height).toBe(166);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".note-card").getByText("Line 1", { exact: true })).toBeVisible();
  expect((await records(page, "notes"))[0].description).toBe(Array.from({ length: 8 }, (_, i) => `Line ${i + 2}`).join("\n"));
  await checkSingleLine();
});
