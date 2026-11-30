import { test, expect, Page } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";
import { DB_VERSION, migrateLegacy, migrateV1 } from "../../src/db/schema";
import { AppStateData } from "../../src/types";
import { moreAction, openMore, records, seedDatabase, tab, turnInto } from "./helpers";

function canonical<T>(data: T): T {
  const copy = structuredClone(data) as any;
  if (Array.isArray(copy)) copy.sort((a, b) => a.id.localeCompare(b.id));
  for (const value of Object.values(copy))
    if (Array.isArray(value)) value.sort((a, b) => a.id.localeCompare(b.id));
  return copy;
}
async function seed(page: Page) {
  await seedDatabase(page);
  await page.goto("./");
  await expect(
    page.getByRole("heading", { name: "Inbox", exact: true }),
  ).toBeVisible();
}
test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

for (const theme of ["light", "wow"] as const) {
  test(`quiet startup restores ${theme} before JavaScript and keeps database errors visible`, async ({ page }) => {
    await page.addInitScript((theme) => {
      localStorage.setItem("wowgoals-theme", theme);
      // Keep React in its initial data-loading state until the test releases it.
      const open = indexedDB.open.bind(indexedDB);
      let pending: any;
      Object.defineProperty(indexedDB, "open", {
        value: () => (pending = {}),
        configurable: true,
      });
      (window as any).__failOpeningData = () => {
        pending.error = new DOMException("Test database unavailable", "UnknownError");
        pending.onerror();
      };
      (window as any).__restoreOpeningData = () => {
        Object.defineProperty(indexedDB, "open", { value: open, configurable: true });
      };
    }, theme);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/assets/*.js", async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto("./", { waitUntil: "commit" });
    try {
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.locator("html")).toHaveCSS("background-color", theme === "wow" ? "rgb(7, 12, 20)" : "rgb(245, 247, 246)");
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", theme === "wow" ? "#070c14" : "#f5f7f6");
    } finally {
      release();
    }
    await expect(page.locator(".loading")).toBeVisible();
    await expect(page.locator(".loading")).toHaveText("");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

    // Blocked and failed opens must both remain visible on the quiet screen.
    await page.evaluate(() => window.dispatchEvent(new Event("wowgoals-db-blocked")));
    await expect(page.getByRole("alert")).toContainText("Close the other WowGoals");
    await page.evaluate(() => (window as any).__failOpeningData());
    await expect(page.getByRole("alert")).toContainText("Test database unavailable");
    await expect(page.getByRole("alert")).toContainText("Your local data has not been reset");
    await page.evaluate(() => (window as any).__restoreOpeningData());
    await page.getByRole("button", { name: "Retry opening data" }).click();
    await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
    // Actual database settings win over a stale startup cache.
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(await page.evaluate(() => localStorage.getItem("wowgoals-theme"))).toBe("light");
    await page.getByRole("button", { name: "Open app settings" }).click();
    await page.getByRole("button", { name: "WOW", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "wow");
    expect(await page.evaluate(() => localStorage.getItem("wowgoals-theme"))).toBe("wow");
  });
}

test("the first button tap stays silent while muted and enabled sounds use ambient audio", async ({ page }) => {
  await page.addInitScript(() => {
    const session = { type: "auto" };
    Object.defineProperty(navigator, "audioSession", { value: session });
    const audio = { contexts: 0, plays: 0, typeAtCreation: null as string | null };
    Object.assign(window, { __testAudio: audio });
    window.AudioContext = new Proxy(window.AudioContext, {
      construct(target, args, newTarget) {
        audio.contexts++;
        audio.typeAtCreation = session.type;
        return Reflect.construct(target, args, newTarget);
      },
    });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      audio.plays++;
      return start.apply(this, args);
    };
  });
  const audio = () => page.evaluate(() => (window as typeof window & {
    __testAudio: { contexts: number; plays: number; typeAtCreation: string | null };
  }).__testAudio);

  await seed(page);
  await page.getByRole("button", { name: "Open app settings" }).click();
  const settings = page.getByRole("dialog");
  await expect(settings.getByText("Muted", { exact: true })).toBeVisible();
  expect(await audio()).toEqual({ contexts: 0, plays: 0, typeAtCreation: null });

  await settings.getByRole("slider", { name: "Button click volume" }).press("End");
  await expect(settings.getByText("100%", { exact: true })).toBeVisible();
  expect(await audio()).toEqual({ contexts: 0, plays: 0, typeAtCreation: null });
  await settings.getByRole("button", { name: "Close", exact: true }).click();
  await expect.poll(audio).toEqual({ contexts: 1, plays: 1, typeAtCreation: "ambient" });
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
    const settings = page.getByRole("dialog", { name: "App Settings", exact: true });
    await expect(settings.locator(".modal-body")).toHaveCSS("gap", "12px");
    await expect(settings.locator(".card").first()).toHaveCSS("padding", "8px 14px");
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

test("real v1 transition, compact projects, checklist edits, complete and reopen", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await seed(page);
  const raw = legacyFixture();
  expect(
    (await records(page, "projects")).find((p) => p.id === "project-a")
      .description,
  ).toBe(raw.projects[0].description);
  expect(
    canonical(
      (await records(page, "meta")).find((p) => p.id === "pre-v2").data.data,
    ),
  ).toEqual(canonical(raw));
  await tab(page, "Projects").click();
  const card = page.locator("#item-project-project-a");
  await expect(card.getByRole("button", { name: "Overdue task", exact: true })).toBeVisible();
  await expect(card.getByRole("checkbox")).toHaveCount(0);
  await card.getByRole("button", { name: "Open", exact: true }).click();
  let dialog = page.getByRole("dialog", {
    name: "Website project",
    exact: true,
  });
  await dialog
    .getByRole("checkbox", { name: "Write introduction", exact: true })
    .click();
  await expect(dialog.getByText("Active · 1 TODOs left")).toBeVisible();
  await dialog
    .getByRole("textbox", { name: "New TODO", exact: true })
    .fill("Publish the website");
  await dialog.getByRole("button", { name: "Add TODO", exact: true }).click();
  await expect(
    dialog.getByRole("checkbox", { name: "Publish the website" }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Edit project", exact: true })
    .click();
  const editor = page.getByRole("dialog", {
    name: "Edit project",
    exact: true,
  });
  await editor
    .getByRole("textbox", { name: "Short description", exact: true })
    .fill("A portfolio that makes contact easy.");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    card.getByText("A portfolio that makes contact easy."),
  ).toBeVisible();
  await card.getByRole("button", { name: "Open", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Website project", exact: true });
  page.once("dialog", (dialog) => dialog.accept());
  await moreAction(page, "Complete project");
  await expect(dialog.getByText("Completed · 2 TODOs left")).toBeVisible();
  expect(
    (await records(page, "tasks")).find((t) => t.id === "task-a").status,
  ).toBe("open");
  await moreAction(page, "Reopen as Active");
  await expect(dialog.getByText("Active · 2 TODOs left")).toBeVisible();
  const changed = (await records(page, "projects")).find(
    (p) => p.id === "project-a",
  );
  expect(changed.description.split("\n")[0]).toBe(
    raw.projects[0].description.split("\n")[0],
  );
  expect(changed.description).toContain("\n\n");
  expect(errors).toEqual([]);
});

test("direct edit, copy fallback, current-draft conversion and safe undo", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await seed(page);
  await tab(page, "Inbox").click();
  const card = page.locator("#item-note-note-a");
  await expect(card.getByRole("button", { name: /Select/ })).toHaveCount(0);
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Edit note", exact: true });
  await dialog.getByRole("button", { name: "Copy text", exact: true }).click();
  await expect(
    dialog.getByRole("status").filter({ hasText: "Copied." }),
  ).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "Saved message\nLine one\nLine two\n🙂",
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: () =>
        Promise.reject(new DOMException("Clipboard denied", "NotAllowedError")),
      configurable: true,
    }),
  );
  await dialog.getByRole("button", { name: "Copy text", exact: true }).click();
  await expect(
    dialog.getByRole("textbox", { name: "Message to copy" }),
  ).toHaveValue("Saved message\nLine one\nLine two\n🙂");
  await dialog
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Edited message");
  await dialog
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Fresh description\nSecond line");
  await turnInto(page, "Task");
  await expect(dialog).not.toBeVisible();
  const converted = (await records(page, "notes")).find(
    (n) => n.id === "note-a",
  );
  expect(converted.status).toBe("archived");
  expect(converted.triagedId).toBeTruthy();
  expect(
    (await records(page, "tasks")).find((t) => t.id === converted.triagedId),
  ).toMatchObject({
    title: "Edited message",
    description: "Fresh description\nSecond line",
    priority: 2,
  });
  // The conversion bar is at the bottom, so nothing sits above the Inbox.
  const bar = (await page.getByRole("region", { name: "Conversion result" }).boundingBox())!;
  const composer = (await page.locator(".notes-composer").boundingBox())!;
  const topBar = (await page.locator(".topbar").boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(composer.y);
  expect((await page.locator(".section-head").boundingBox())!.y).toBeCloseTo(topBar.y + topBar.height, 0);
  await page.getByRole("button", { name: "Open result", exact: true }).click();
  await expect(page.getByRole("button", { name: "Back to Inbox", exact: true })).toBeVisible();
  await expect(
    page
      .getByRole("dialog", { name: "Edit task", exact: true })
      .getByRole("textbox", { name: "Title", exact: true }),
  ).toHaveValue("Edited message");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Undo conversion", exact: true })
    .click();
  await expect(card).toBeVisible();
  expect(
    (await records(page, "tasks")).some((t) => t.id === converted.triagedId),
  ).toBe(false);
  expect(
    (await records(page, "notes")).find((n) => n.id === "note-a").title,
  ).toBe("Edited message");
});

test("converted tasks keep Normal priority without showing priority labels or a banner", async ({ page }) => {
  await seed(page);
  await tab(page, "Inbox").click();
  await page.locator("#item-note-note-a").getByRole("button", { name: "Edit", exact: true }).click();
  await turnInto(page, "Task");
  await page.getByRole("button", { name: "Open result", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit task", exact: true });
  await editor.getByRole("button", { name: "Back to Inbox", exact: true }).click();
  await expect(editor).not.toBeVisible();
  await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);
  await expect(page.getByText("Note converted to task.", { exact: true })).toHaveCount(0);

  await tab(page, "Tasks").click();
  const card = page.locator(".task-list article").filter({ hasText: "Saved message" });
  await expect(card).toHaveAccessibleName("Saved message, normal priority");
  await expect(card.getByText("Normal", { exact: true })).toHaveCount(0);
  await expect(page.locator("#item-task-task-a")).toHaveAccessibleName("Overdue task, low priority");
  await expect(page.locator("#item-task-task-b")).toHaveAccessibleName("task-b, high priority");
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

test("fresh production install works offline after reload", async ({
  page,
  context,
}) => {
  await page.goto("./");
  await tab(page, "Inbox").click();
  await page
    .getByRole("textbox", { name: "Add a note..." })
    .fill("Offline message\nKeep me safe");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(
    page.getByText("Offline message", { exact: true }),
  ).toBeVisible();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.reload();
  await tab(page, "Inbox").click();
  await expect(
    page.getByText("Offline message", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Keep me safe", { exact: true })).toBeVisible();
});

test("installed worker version stays accurate and manual update preserves capture draft", async ({
  page,
  request,
  context,
}) => {
  await request.post("/__test/synthetic");
  await page.goto("./");
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const entry = () => page.locator('script[type="module"][src]').getAttribute("src");
  const oldEntry = await entry();
  expect(oldEntry).toMatch(/-test31\.js$/);
  await tab(page, "Inbox").click();
  await page
    .getByRole("textbox", { name: "Add a note..." })
    .fill("Draft survives update");
  await page.getByRole("button", { name: "Open app settings" }).click();
  await expect(page.getByText("Version: v31", { exact: true })).toBeVisible();
  await request.post("/__test/update");
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
  });
  await page.waitForFunction(async () =>
    Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
  );
  // A waiting worker is NOT the installed version.
  await expect(page.getByText("Version: v31", { exact: true })).toBeVisible();
  const staged = await context.newPage();
  await staged.goto("./");
  await expect(staged.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  await expect(staged.locator('script[type="module"][src]')).toHaveAttribute("src", oldEntry!);
  await staged.close();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Check for update", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "App Settings", exact: true }),
  ).not.toBeVisible();
  await tab(page, "Inbox").click();
  await expect(
    page.getByRole("textbox", { name: "Add a note..." }),
  ).toHaveValue("Draft survives update");
  await page.getByRole("button", { name: "Open app settings" }).click();
  await expect(page.getByText("Version: v32", { exact: true })).toBeVisible();
  expect(await entry()).toMatch(/-test32\.js$/);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  expect(await entry()).toMatch(/-test32\.js$/);
});

test("blocked one-time upgrade waits for the old window without resetting data", async ({
  page,
  context,
}) => {
  await seedDatabase(page);
  const old = await context.newPage();
  await old.goto("icons/icon.svg");
  await old.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const request = indexedDB.open("wow-goals-db", 1);
      request.onsuccess = () => {
        (window as any).__legacyConnection = request.result;
        resolve();
      };
    });
  });
  await page.goto("./");
  await expect(
    page.getByText(/Close the other WowGoals tab\/window/),
  ).toBeVisible();
  expect(
    await old.evaluate(() => (window as any).__legacyConnection.version),
  ).toBe(1);
  await old.close();
  await expect(
    page.getByRole("heading", { name: "Inbox", exact: true }),
  ).toBeVisible();
  expect(await records(page, "notes")).toHaveLength(2);
  expect(
    (await records(page, "meta")).some((item) => item.id === "pre-v2"),
  ).toBe(true);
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
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const request = indexedDB.open("wow-goals-db");
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("tasks", "readwrite");
        const store = tx.objectStore("tasks");
        const read = store.get("task-a");
        read.onsuccess = () =>
          store.put({
            ...read.result,
            title: "Other view edit",
            updatedAt: "2099-01-01T00:00:00.000Z",
          });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
      };
    });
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

test("a real failed upgrade preserves v1 data and can retry without a reset", async ({
  page,
}) => {
  await seedDatabase(page);
  await page.addInitScript(() => {
    const original: any = IDBObjectStore.prototype.put;
    (window as any).__restoreMigrationPut = () => {
      IDBObjectStore.prototype.put = original;
    };
    IDBObjectStore.prototype.put = function (...args: any[]) {
      if (this.name === "tasks")
        throw new DOMException(
          "Simulated migration failure",
          "QuotaExceededError",
        );
      return original.apply(this, args);
    };
  });
  await page.goto("./");
  await expect(
    page.getByText("Simulated migration failure", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      async () =>
        new Promise((resolve) => {
          const request = indexedDB.open("wow-goals-db");
          request.onsuccess = () => {
            const db = request.result;
            resolve({
              version: db.version,
              hasMeta: db.objectStoreNames.contains("meta"),
            });
            db.close();
          };
        }),
    ),
  ).toEqual({ version: 1, hasMeta: false });
  expect(await records(page, "notes")).toEqual(legacyFixture().notes);
  await page.evaluate(() => (window as any).__restoreMigrationPut());
  await page
    .getByRole("button", { name: "Retry opening data", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Inbox", exact: true }),
  ).toBeVisible();
  expect(await records(page, "tasks")).toHaveLength(4);
  expect((await records(page, "notes"))[0].status).toBe("inbox");
});

for (const version of [2, 3]) {
test(`v${version} upgrade preserves everything but routines, uses only comfortable cards and records completion`, async ({ page }) => {
  const data = migrateV1(legacyFixture() as unknown as AppStateData);
  data.notes[0].status = "reference";
  data.settings.focusTaskIds = ["task-b"];
  delete (data.settings as Partial<AppStateData["settings"]>).listDensity;
  if (version === 3) Object.assign(data.settings, { listDensity: "compact" });
  await page.goto("icons/icon.svg");
  await page.evaluate(async ({ data, version }) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("wow-goals-db", version);
      request.onupgradeneeded = () => {
        for (const [key, value] of Object.entries(data)) {
          const store = request.result.createObjectStore(key, { keyPath: "id" });
          for (const row of Array.isArray(value) ? value : [value]) store.put(row);
        }
        request.result.createObjectStore("meta", { keyPath: "id" }).put({ id: "existing-safety", data: "keep" });
      };
      request.onsuccess = () => { request.result.close(); resolve(); };
      request.onerror = () => reject(request.error);
    });
  }, { data, version });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  expect(await page.evaluate(() => new Promise<boolean>((resolve, reject) => {
    const request = indexedDB.open("wow-goals-db");
    request.onsuccess = () => {
      resolve(request.result.objectStoreNames.contains("routines"));
      request.result.close();
    };
    request.onerror = () => reject(request.error);
  }))).toBe(false);
  for (const [store, before] of Object.entries(data)) {
    if (store === "routines") continue;
    const after = await records(page, store);
    if (store === "settings") expect(after[0]).toEqual({ ...before, listDensity: "comfortable", focusTaskIds: [] });
    else expect(canonical(after)).toEqual(canonical(migrateLegacy(data, version)[store as keyof AppStateData]));
  }
  const meta = await records(page, "meta");
  expect(canonical(meta.find(row => row.id === "pre-v4").data.data)).toEqual(canonical(data));
  expect(meta.find(row => row.id === "existing-safety").data).toBe("keep");
  await tab(page, "Tasks").click();
  await expect(page.getByRole("group", { name: "List density", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Compact|Comfortable/ })).toHaveCount(0);
  await page.reload();
  await tab(page, "Tasks").click();
  const card = page.locator("#item-task-task-b");
  await expect(card).not.toContainText("postponed");
  await expect(card.locator(".item-timestamp")).toHaveCount(0);
  await card.getByRole("button", { name: "Complete task-b", exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);
  expect((await records(page, "tasks")).find(t => t.id === "task-b").status).toBe("done");
  const completions = await records(page, "completions");
  expect(completions).toHaveLength(data.completions.length + 1);
  expect(completions).toEqual(expect.arrayContaining([
    ...data.completions,
    expect.objectContaining({ entityType: "task", entityId: "task-b" }),
  ]));
  await tab(page, "Inbox").click();
  await expect(page.locator("#item-note-note-a")).toHaveCount(0);
  await tab(page, "Library").click();
  await page.getByRole("button", { name: /^All notes/ }).click();
  await expect(page.locator("#item-note-note-a")).toContainText("Pinned");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
}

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

test("project conversion offers its result, Back to Inbox works, delete is directly accessible", async ({ page }) => {
  await seed(page);
  await tab(page, "Inbox").click();
  await page.locator("#item-note-note-a").getByRole("button", { name: "Edit", exact: true }).click();
  await turnInto(page, "Project");
  await page.getByRole("button", { name: "Open result", exact: true }).click();
  const result = page.getByRole("dialog", { name: "Saved message", exact: true });
  await expect(result.getByRole("button", { name: "Back to Inbox", exact: true })).toBeVisible();
  await expect(result.getByText("Danger zone", { exact: true })).toHaveCount(0);
  await expect((await openMore(page)).getByRole("button", { name: "Delete project", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await result.getByRole("button", { name: "Back to Inbox", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  await tab(page, "Library").click();
  await page.getByRole("button", { name: /^All notes/ }).click();
  await page.getByRole("button", { name: "View: Active", exact: true }).click();
  await page.getByRole("button", { name: "Archived", exact: true }).click();
  await expect(page.locator("#item-note-note-a")).toBeVisible();
});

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
