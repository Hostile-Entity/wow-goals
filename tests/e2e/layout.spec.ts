import { expect, Page, test } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";
import { openMore, records, seed, seedDatabase, tab } from "./helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

for (const theme of ["light", "wow"]) {
  test(`compact ${theme} spacing is shared by collections, More, review, and settings`, async ({ page }) => {
    const data = legacyFixture();
    data.settings.theme = theme;
    data.notes.push({ ...data.notes[0], id: "note-next", title: "Next note" });
    data.tasks[0].description = "Short description";
    await seedDatabase(page, data);
    await page.goto("./");
    async function checkCard(selector: string, dated = true) {
      const card = page.locator(selector);
      await expect(card).toHaveCSS("padding", dated ? "8px 14px" : "8px 14px 8px 6px");
      await expect(card.locator(".item-timestamp")).toHaveCount(dated ? 1 : 0);
      // The text below the title starts close to it, on every kind of card.
      expect(await card.locator(".title").evaluate(element => {
        const next = element.nextElementSibling;
        return next?.matches(".note-description, .entity-description, .project-summary")
          ? next.getBoundingClientRect().top - element.getBoundingClientRect().bottom : 2;
      })).toBeCloseTo(2, 0);
    }
    await tab(page, "Inbox").click();
    await checkCard("#item-note-note-a");
    await expect(page.locator(".notes-virtual-row").first()).toHaveCSS("padding-bottom", "8px");
    await expect.poll(() => page.evaluate(() =>
      document.querySelector("#item-note-note-next")!.getBoundingClientRect().top -
      document.querySelector("#item-note-note-a")!.getBoundingClientRect().bottom,
    )).toBeCloseTo(8, 0);
    await tab(page, "Tasks").click();
    await checkCard("#item-task-task-a", false);
    await expect(page.locator(".task-list").first()).toHaveCSS("gap", "8px");
    await tab(page, "Projects").click();
    await checkCard("#item-project-project-a");
    await expect(page.locator(".cards:has(> #item-project-project-a)")).toHaveCSS("gap", "8px");
    await tab(page, "More").click();
    await expect(page.locator(".more-tabs")).toHaveCSS("margin-top", "8px");
    await expect(page.locator(".more-tabs")).toHaveCSS("margin-bottom", "8px");
    const review = page.locator(".review-wrap > .card").first();
    await expect(review).toHaveCSS("padding", "8px 14px");
    await expect(review.getByRole("heading", { name: "Active projects" })).toHaveCSS("margin-top", "0px");
    await expect(page.locator(".review-wrap")).toHaveCSS("gap", "12px");
    await page.getByRole("button", { name: "Goals", exact: true }).click();
    await checkCard("#item-goal-goal-a");
    await page.getByRole("button", { name: "Open app settings" }).click();
    const settings = page.getByRole("dialog", { name: "Settings", exact: true });
    await expect(settings.locator(".modal-body")).toHaveCSS("gap", "12px");
    await expect(settings.locator(".settings-row").first()).toHaveCSS("padding", "7px 14px");
    for (const row of await settings.locator(".settings-row").all())
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test(`compact ${theme} editor and detail spacing avoids stacked gaps without shrinking controls`, async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 390, height: 780 });
    const data = legacyFixture();
    data.settings.theme = theme;
    data.projects[0].description = Array.from({ length: 5 }, (_, index) => `[ ] TODO ${index + 1}`).join("\n");
    await seedDatabase(page, data);
    await page.goto("./");
    await tab(page, "Inbox").click();
    await page.locator("#item-note-note-a").getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Edit note", exact: true });
    const body = editor.locator(".modal-body");
    const description = editor.getByRole("textbox", { name: "Description", exact: true });
    const initialDescriptionHeight = (await description.boundingBox())!.height;
    // Copy is always visible, inside the description's border at the bottom right.
    const box = (await editor.locator(".text-box").boundingBox())!;
    const copyButton = editor.getByRole("button", { name: "Copy text", exact: true });
    await expect(copyButton).toHaveText("");
    const copyBox = (await copyButton.boundingBox())!;
    expect(copyBox.width).toBe(copyBox.height);
    expect(box.x + box.width - copyBox.x - copyBox.width).toBeLessThanOrEqual(6);
    expect(box.y + box.height - copyBox.y - copyBox.height).toBeLessThanOrEqual(6);
    // Close is at the top right, beside the title. The bottom panel stays small.
    const title = (await editor.getByRole("textbox", { name: "Title", exact: true }).boundingBox())!;
    const close = (await editor.getByRole("button", { name: "Close", exact: true }).boundingBox())!;
    expect(close.x).toBeGreaterThanOrEqual(title.x + title.width);
    expect(Math.abs(close.y - title.y)).toBeLessThan(1);
    expect((await editor.locator(".modal-footer").boundingBox())!.height).toBeCloseTo(103, 0);
    // The message appears beside Copy, without moving the text.
    await copyButton.click();
    await expect(editor.getByRole("status")).toHaveText("Copied.");
    expect((await description.boundingBox())!.height).toBeCloseTo(initialDescriptionHeight, 0);
    expect(await body.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
    await expect(editor.getByRole("button", { name: "Save", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(editor.locator("time, .note-dates")).toHaveCount(0);
    const more = await openMore(page);
    await expect(more.getByText("Created", { exact: true })).toBeVisible();
    await expect(more.getByText("Updated", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await editor.getByRole("button", { name: "Close", exact: true }).click();

    await tab(page, "Projects").click();
    await page.locator("#item-project-project-a").getByRole("button", { name: "Open", exact: true }).click();
    const detail = page.getByRole("dialog", { name: "Website project", exact: true });
    await expect(detail.locator(".modal-body")).toHaveCSS("padding", "0px 20px 20px");
    await expect(detail.locator(".entity-description")).toHaveCSS("margin-top", "0px");
    const rows = detail.locator(".detail-todo");
    await expect(rows).toHaveCount(5);
    for (const row of await rows.all()) {
      const box = (await row.boundingBox())!;
      expect(box.height).toBeLessThanOrEqual(54);
      expect((await row.locator("label").boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await row.getByRole("button", { name: "Edit", exact: true }).boundingBox())!.height).toBe(44);
    }
    const first = (await rows.nth(0).boundingBox())!;
    const second = (await rows.nth(1).boundingBox())!;
    expect(second.y - first.y - first.height).toBeCloseTo(0, 0);
    await rows.nth(0).getByRole("button", { name: "Edit", exact: true }).click();
    await expect(detail.getByRole("textbox", { name: "Edit TODO text" })).toBeVisible();
    expect(await detail.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await detail.getByRole("button", { name: "Cancel", exact: true }).click();
    await detail.getByRole("button", { name: "Close", exact: true }).click();
    await tab(page, "More").click();
    await page.getByRole("button", { name: "Goals", exact: true }).click();
    await page.locator("#item-goal-goal-a").getByRole("button", { name: "Open", exact: true }).click();
    const goalBody = page.getByRole("dialog").locator(".modal-body");
    await expect(goalBody.locator(".entity-description")).toHaveCount(0);
    await expect(goalBody.locator("> *").first()).toHaveCSS("margin-top", "0px");
  });
}

test("cards keep titles and dates clear of their button, and only tasks have no date", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await seed(page);
  async function checkCard(selector: string, dated = true) {
    const card = page.locator(selector);
    await expect(card.locator(".item-timestamp")).toHaveCount(dated ? 1 : 0);
    const gaps = await card.evaluate(element => {
      const button = element.querySelector(".manage-btn span")!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element.querySelector(".title")!);
      const date = element.querySelector(".item-timestamp")?.getBoundingClientRect();
      return {
        title: button.left - range.getBoundingClientRect().right,
        date: date ? date.top - button.bottom : 1,
        right: element.getBoundingClientRect().right - (date?.right ?? 0),
      };
    });
    expect(gaps.title).toBeGreaterThan(0);
    expect(gaps.date).toBeGreaterThan(0);
    if (dated) expect(gaps.right).toBeCloseTo(15, 0);
  }
  for (const [name, selector] of [["Inbox", "#item-note-note-a"], ["Tasks", "#item-task-task-a"], ["Projects", "#item-project-project-a"]]) {
    await tab(page, name).click();
    await checkCard(selector, name !== "Tasks");
  }
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Goals", exact: true }).click();
  await checkCard("#item-goal-goal-a");
  await tab(page, "Inbox").click();
  const card = page.locator("#item-note-note-a");
  // Tapping a card doesn't open it.
  await card.locator(".title").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Title", exact: true }).fill("Updated phone note");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card.locator(".item-timestamp")).toHaveText("Edited today");
  await checkCard("#item-note-note-a");
  await expect(card.locator("time")).toHaveAttribute("datetime", (await records(page, "notes")).find(n => n.id === "note-a").updatedAt);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("project and goal detail popups use the full-height editor layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await seed(page);
  await tab(page, "Projects").click();
  await page.locator("#item-project-project-a").getByRole("button", { name: "Open", exact: true }).click();
  const dialog = page.getByRole("dialog");
  for (const type of ["project", "goal"]) {
    if (type === "goal") {
      await tab(page, "More").click();
      await page.getByRole("button", { name: "Goals", exact: true }).click();
      await page.locator("#item-goal-goal-a").getByRole("button", { name: "Open", exact: true }).click();
    }
    for (const height of [780, 420]) {
      await page.setViewportSize({ width: 390, height });
      await expect.poll(() => dialog.evaluate(el => Math.round(el.getBoundingClientRect().height))).toBe(height);
      await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeInViewport({ ratio: 1 });
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await dialog.getByRole("button", { name: `Edit ${type}`, exact: true }).click();
    await expect(dialog).toHaveAccessibleName(`Edit ${type}`);
    await expect(dialog.getByRole("button", { name: "Save", exact: true })).toBeInViewport({ ratio: 1 });
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
  }
});

test("tab headers stay flush except for More's intentional eight-pixel inset", async ({ page }) => {
  await seed(page);
  for (const [name, selector] of [["Inbox", ".section-head"], ["Tasks", ".section-head"], ["Projects", ".section-head"], ["More", ".more-tabs"]]) {
    await tab(page, name).click();
    const topBar = await page.locator(".topbar").boundingBox();
    const tabBar = await page.locator(selector).boundingBox();
    const expectedGap = name === "More" ? 8 : 0;
    expect(Math.abs(tabBar!.y - (topBar!.y + topBar!.height) - expectedGap)).toBeLessThanOrEqual(1);
  }
});

test("cards stay compact while their controls keep 44px tap areas", async ({ page }) => {
  await seed(page);
  for (const [name, selector] of [["Inbox", "#item-note-note-a"], ["Tasks", "#item-task-task-a"], ["Projects", "#item-project-project-a"]]) {
    await tab(page, name).click();
    const button = page.locator(selector).locator(".manage-btn");
    expect((await button.boundingBox())!.height).toBeCloseTo(44, 3);
    expect((await button.locator("span").boundingBox())!.height).toBeCloseTo(26, 0);
  }
  await tab(page, "Tasks").click();
  const done = page.getByRole("button", { name: "Complete Overdue task", exact: true });
  const tap = (await done.boundingBox())!;
  expect([tap.width, tap.height].map(Math.round)).toEqual([44, 44]);
  const square = (await done.locator("span").boundingBox())!;
  expect([square.width, square.height].map(Math.round)).toEqual([23, 23]);
  // Tap areas on neighboring cards don't overlap.
  const overlaps = await page.locator(".task-list button:visible").evaluateAll(buttons => {
    const boxes = buttons.map(button => button.getBoundingClientRect());
    return boxes.flatMap((a, i) => boxes.slice(i + 1).filter(b =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5)).length;
  });
  expect(overlaps).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("header, note box and editor controls are at least 44px tall", async ({ page }) => {
  await seed(page);
  const height = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.height;
  // Mobile viewport transforms can introduce tiny floating-point differences.
  for (const name of ["Search", "Open app settings", "Select notes"])
    expect(await height(page.getByRole("button", { name, exact: true }))).toBeCloseTo(44);
  expect(await height(page.getByRole("button", { name: "Add", exact: true }))).toBeCloseTo(46);
  await expect(page.getByRole("textbox", { name: "Add a note...", exact: true })).toHaveCSS("min-height", "46px");
  await page.locator("#item-note-note-a").getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog");
  expect(await height(editor.getByRole("button", { name: "Close", exact: true }))).toBeCloseTo(44);
  expect(await height(editor.getByRole("textbox", { name: "Title", exact: true }))).toBeCloseTo(44);
  for (const name of ["Add task", "Turn into…", "More", "Save"])
    expect(await height(editor.getByRole("button", { name, exact: true }))).toBeCloseTo(46);
});
