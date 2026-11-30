import { expect, test } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";
import { openMore, records, seedDatabase, tab } from "./helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

test("notes render safe Markdown, expand to full text, and remeasure virtual rows", async ({ page }) => {
  const data = legacyFixture();
  const description = [
    "**Bold** and *italic* with `inline code`",
    "- First bullet",
    "- Second bullet",
    "",
    "1. First numbered",
    "2. Second numbered",
    "",
    "[Safe link](https://example.com)",
    ...Array.from({ length: 12 }, (_, index) => `Extra line ${index + 1}`),
    '[Unsafe link](javascript:alert(1))',
    '<img src=x onerror="window.__unsafeMarkdown = true">',
  ].join("\n");
  data.notes[0].description = description;
  data.notes.push({ ...data.notes[0], id: "note-next", title: "Next note", description: "Short description" });
  await seedDatabase(page, data);
  await page.goto("./");
  await tab(page, "Inbox").click();
  const card = page.locator("#item-note-note-a");
  await expect(card.locator("strong")).toHaveText("Bold");
  await expect(card.locator("em")).toHaveText("italic");
  await expect(card.locator("code")).toHaveText("inline code");
  await expect(card.locator("ul > li")).toHaveCount(2);
  await expect(card.locator("ol > li")).toHaveCount(2);
  await expect(card.getByRole("link", { name: "Safe link", exact: true })).toHaveAttribute("href", "https://example.com");
  await expect(card.locator("img, script, [onerror], a[href^='javascript:']")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__unsafeMarkdown)).toBeUndefined();
  const viewport = card.locator(".description-viewport");
  const previewHeight = await viewport.evaluate((element) => element.getBoundingClientRect().height);
  const lineHeight = await viewport.evaluate((element) => Number.parseFloat(getComputedStyle(element).lineHeight));
  expect(Math.abs(previewHeight - lineHeight * 8)).toBeLessThan(1);
  await card.getByRole("button", { name: "Show more", exact: true }).click();
  await expect(card.getByRole("button", { name: "Show less", exact: true })).toHaveAttribute("aria-expanded", "true");
  expect(await viewport.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(previewHeight);
  await expect.poll(() => page.evaluate(() => {
    const first = document.querySelector("#item-note-note-a")!.getBoundingClientRect();
    const next = document.querySelector("#item-note-note-next")!.getBoundingClientRect();
    return next.top - first.bottom;
  })).toBeGreaterThanOrEqual(0);
  await card.getByRole("button", { name: "Show less", exact: true }).click();
  await expect(card.getByRole("button", { name: "Show more", exact: true })).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#item-note-note-next").getByRole("button", { name: "Show more" })).toHaveCount(0);
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Description", exact: true })).toHaveValue(description);
  await expect((await openMore(page)).getByText(/Formatting: \*\*bold\*\*/)).toBeVisible();
  expect((await records(page, "notes")).find((note) => note.id === "note-a").description).toBe(description);
});

test("task descriptions preview three rendered lines under the title and adapt to wrapping", async ({ page }) => {
  const data = legacyFixture();
  data.tasks[0].description = Array.from({ length: 4 }, (_, index) => `Task line ${index + 1}`).join("\n");
  data.tasks[1].title = "A very long title ".repeat(40);
  data.tasks[1].status = "active";
  data.tasks[1].description = Array.from({ length: 3 }, (_, index) => `Line ${index + 1}`).join("\n");
  await seedDatabase(page, data);
  await page.goto("./");
  await tab(page, "Tasks").click();
  const longCard = page.locator("#item-task-task-a");
  const threeLineCard = page.locator("#item-task-task-b");
  await expect(threeLineCard.getByRole("button", { name: "Show more" })).toHaveCount(0);
  await expect(longCard.getByRole("button", { name: "Show more" })).toBeVisible();
  await expect(longCard.locator(".entity-title + .entity-description")).toHaveCount(1);
  const viewport = longCard.locator(".description-viewport");
  const lineCount = await viewport.evaluate(element =>
    element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight));
  expect(lineCount).toBeCloseTo(3, 1);
  await longCard.getByRole("button", { name: "Show more" }).click();
  await expect(longCard.getByRole("button", { name: "Show less" })).toBeVisible();
  await longCard.getByRole("button", { name: "Show less" }).click();
  await longCard.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit task", exact: true });
  const wrappedText = "wrap ".repeat(60);
  await editor.getByRole("textbox", { name: "Description", exact: true }).fill(wrappedText);
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(longCard.getByRole("button", { name: "Show more" })).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(longCard.getByRole("button", { name: "Show more" })).toBeVisible();
  await longCard.getByRole("button", { name: "Show more" }).click();
  await expect(longCard.getByRole("button", { name: "Show less" })).toBeVisible();
  expect((await records(page, "tasks")).find((task) => task.id === "task-a").description).toBe(wrappedText);
});

test("blank-line numbered lists have even spacing and plain web links are clickable", async ({ page }) => {
  const data = legacyFixture();
  data.notes[0].description = "1. test\n\n2. test2\n\n3. test 3\n\nhttps://example.com/path and www.example.org";
  await seedDatabase(page, data);
  await page.goto("./");
  await tab(page, "Inbox").click();
  const card = page.locator("#item-note-note-a");
  const items = card.locator("ol > li");
  await expect(items).toHaveCount(3);
  const heights = await items.evaluateAll(elements => elements.map(el => el.getBoundingClientRect().height));
  const lineHeight = await items.first().evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
  for (const height of heights) expect(height).toBeCloseTo(lineHeight, 0);
  const link = card.getByRole("link", { name: "https://example.com/path", exact: true });
  await expect(link).toHaveAttribute("href", "https://example.com/path");
  await expect(link).toHaveCSS("text-decoration-line", "underline");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(card.getByRole("link", { name: "www.example.org", exact: true })).toHaveAttribute("href", "http://www.example.org");
  await page.route("https://example.com/path", route => route.fulfill({ body: "Linked page", contentType: "text/html" }));
  const popupPromise = page.waitForEvent("popup");
  await link.click();
  const popup = await popupPromise;
  await expect(popup).toHaveURL("https://example.com/path");
  await popup.close();
});

test("description toggles are Edit-colored text with a 44px tap area in both themes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const data = legacyFixture();
  data.notes[0].description = Array.from({ length: 12 }, (_, index) => `Line ${index + 1}`).join("\n");
  await seedDatabase(page, data);
  await page.goto("./");
  await tab(page, "Inbox").click();
  const card = page.locator("#item-note-note-a");
  for (const theme of ["Light", "WOW"]) {
    await page.getByRole("button", { name: "Open app settings" }).click();
    const settings = page.getByRole("dialog", { name: "App Settings", exact: true });
    await settings.getByRole("button", { name: theme, exact: true }).click();
    await settings.getByRole("button", { name: "Close", exact: true }).click();
    const toggle = card.getByRole("button", { name: "Show more", exact: true });
    const edit = card.getByRole("button", { name: "Edit", exact: true });
    const editStyle = await edit.evaluate(element => {
      const style = getComputedStyle(element);
      return { color: style.color, fontFamily: style.fontFamily, fontSize: style.fontSize };
    });
    await expect(toggle).toHaveText("Show more ↓");
    expect((await toggle.boundingBox())!.height).toBeCloseTo(44, 0);
    await expect(toggle).toHaveCSS("color", editStyle.color);
    await expect(toggle).toHaveCSS("font-family", editStyle.fontFamily);
    await expect(toggle).toHaveCSS("font-size", editStyle.fontSize);
    for (const hovered of [false, true]) {
      if (hovered) await toggle.hover();
      await expect(toggle).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(toggle).toHaveCSS("background-image", "none");
      await expect(toggle).toHaveCSS("border-top-width", "0px");
      await expect(toggle).toHaveCSS("box-shadow", "none");
      await expect(toggle).toHaveCSS("color", editStyle.color);
    }
    await toggle.focus();
    await page.keyboard.press("Enter");
    const collapse = card.getByRole("button", { name: "Show less", exact: true });
    await expect(collapse).toHaveText("Show less ↑");
    expect((await collapse.boundingBox())!.height).toBeCloseTo(44, 0);
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  }
});

for (const theme of ["light", "wow"] as const) {
  test(`links under Edit and Show more can be tapped in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 640 });
    const data = legacyFixture();
    data.settings.theme = theme;
    data.notes[0].description = [
      "[a first link that is long enough to reach the right side of the card](https://example.com/first)",
      ...Array.from({ length: 5 }, (_, i) => `Line ${i + 1}`),
      "[last](https://example.com/last)",
      ...Array.from({ length: 9 }, (_, i) => `Hidden ${i + 1}`),
    ].join("\n\n");
    await seedDatabase(page, data);
    await page.goto("./");
    const card = page.locator("#item-note-note-a");
    await expect(card.getByRole("link")).toHaveCount(2);
    await expect(card.getByRole("button", { name: "Show more" })).toBeVisible();
    const hits = await card.evaluate(element => {
      const box = (selector: string) => element.querySelector(selector)!.getBoundingClientRect();
      const hit = (x: number, y: number) =>
        document.elementFromPoint(x, y)?.closest("a, button")?.textContent?.trim();
      const edit = box(".manage-btn");
      const more = box(".description-toggle");
      const [first, last] = [...element.querySelectorAll("a")].map(link => link.getClientRects()[0]);
      const x = Math.min(first.right, edit.right) - 3;
      return {
        // Each link really is under the tap area.
        overlaps: [first.top < edit.bottom && x > edit.left, last.bottom > more.top],
        sizes: [edit.height, more.height],
        links: [hit(x, (first.top + edit.bottom) / 2), hit(last.left + 4, (more.top + last.bottom) / 2)],
        buttons: [hit(edit.left + 4, edit.top + 4), hit(more.left + 4, more.bottom - 4)],
      };
    });
    expect(hits.overlaps).toEqual([true, true]);
    for (const size of hits.sizes) expect(size).toBeCloseTo(44, 0);
    expect(hits.links).toEqual([expect.stringContaining("a first link"), "last"]);
    expect(hits.buttons).toEqual(["Edit", "Show more ↓"]);
  });
}
