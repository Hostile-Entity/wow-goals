import { expect, test } from "@playwright/test";
import { card, find, note, open, task, topic } from "./currentData";
import { moreAction, records, tab } from "./helpers";

test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

test("Inbox review opens the next note after a first topic is saved, and stays if saving fails", async ({ page }) => {
  await open(page, { notes: [note("older"), note("newer", { createdAt: "2026-10-02T12:00:00.000Z" })] });
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Review inbox" }).click();
  const editor = page.getByRole("dialog", { name: "Edit note" });
  const title = editor.getByRole("textbox", { name: "Title" });
  await expect(title).toHaveValue("newer");
  await title.fill("newer, edited");
  await editor.getByRole("button", { name: "Other", exact: true }).click();
  await expect(editor.getByRole("textbox", { name: "New topic" })).toBeFocused();
  await editor.getByRole("textbox", { name: "New topic" }).fill("Ideas");
  await editor.getByRole("textbox", { name: "New topic" }).press("Enter");
  await expect(editor.getByRole("button", { name: "Ideas" })).toHaveAttribute("aria-pressed", "true");
  expect(await records(page, "topics")).toEqual([]);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    Object.assign(window, { restorePut: () => { IDBObjectStore.prototype.put = put; } });
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
      if (this.name === "notes") throw new DOMException("Disk full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  const save = editor.getByRole("button", { name: "Save", exact: true });
  await save.click();
  await expect(editor.getByRole("alert")).toContainText("Disk full");
  await expect(title).toHaveValue("newer, edited");
  expect(await records(page, "topics")).toEqual([]);
  await page.evaluate(() => (window as unknown as { restorePut(): void }).restorePut());
  await save.click();
  await expect(title).toHaveValue("older");
  expect(await find(page, "notes", "newer")).toMatchObject({ title: "newer, edited", status: "reference" });
  await editor.getByRole("button", { name: "Ideas" }).click();
  await save.click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review inbox" })).toHaveCount(0);
  expect(await records(page, "topics")).toHaveLength(1);
});

for (const theme of ["light", "wow"]) {
  test(`long notes stay open and close without jumping among 100 notes in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 640 });
    const long = `# Heading\n\n${Array.from({ length: 150 }, (_, i) => `Line ${i + 1}`).join("\n")}`;
    const notes = Array.from({ length: 100 }, (_, i) => note(`n${String(i).padStart(2, "0")}`, {
      description: i % 10 === 3 ? long : "Short",
      createdAt: new Date(Date.UTC(2026, 9, 1) - i * 60000).toISOString(),
    }));
    await open(page, { notes }, { theme });
    const main = page.locator(".main");
    const target = card(page, "n03");
    await expect(target.getByRole("heading", { name: "Heading" })).toBeVisible();
    const lines = await target.locator(".description-viewport").evaluate((element) =>
      element.clientHeight / Number.parseFloat(getComputedStyle(element).lineHeight));
    expect(lines).toBeCloseTo(8, 1);
    await target.getByRole("button", { name: "Show more" }).click();
    const less = target.getByRole("button", { name: "Show less" });
    const reachable = async () => {
      const button = (await less.boundingBox())!;
      const top = (await page.locator(".section-head").boundingBox())!;
      const composer = (await page.locator(".notes-composer").boundingBox())!;
      expect(button.y).toBeGreaterThanOrEqual(top.y + top.height);
      expect(button.y + button.height).toBeLessThanOrEqual(composer.y);
      const background = await less.locator("> span").evaluate((element) => getComputedStyle(element).backgroundColor);
      expect(background).not.toBe("rgba(0, 0, 0, 0)");
    };
    for (const offset of [600, 1500, 2500]) {
      await main.evaluate((element, top) => { element.scrollTop = top; }, offset);
      await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBe(offset);
      await reachable();
      await less.hover();
      await reachable();
    }

    // Scroll far enough to unmount the note, switch tabs, and come back.
    await main.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await expect(target).toHaveCount(0);
    await main.evaluate((element) => { element.scrollTop = 1500; });
    await expect(less).toBeVisible();
    await tab(page, "Tasks").click();
    await tab(page, "Inbox").click();
    await main.evaluate((element) => { element.scrollTop = 1500; });
    await expect(less).toBeVisible();

    await less.click();
    await expect(target.getByRole("button", { name: "Show more" })).toBeVisible();
    await page.waitForTimeout(300); // Let the list finish measuring before checking its position.
    await expect(target.locator(".note-title")).toBeInViewport({ ratio: 1 });
    const head = (await page.locator(".section-head").boundingBox())!;
    expect((await target.boundingBox())!.y).toBeGreaterThanOrEqual(head.y + head.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("search starts with the screen, keeps its words when widened, and opens each note's list", async ({ page }) => {
  await open(page, {
    topics: [topic("t", "Ideas")],
    notes: [
      note("in", { title: "Apple inbox" }),
      note("lib", { title: "Apple library", status: "reference", topicIds: ["t"] }),
      note("loose", { title: "Apple loose", status: "reference" }),
      note("arc", { title: "Apple archived", status: "archived", topicIds: ["t"] }),
    ],
    tasks: [task("Apple done", { status: "done" })],
  });
  const results = page.locator(".search-result-title");
  async function search(label: string, expected: string[]) {
    await page.getByRole("button", { name: "Search", exact: true }).click();
    const input = page.getByRole("textbox", { name: `Search ${label}`, exact: true });
    await input.fill("apple");
    await expect(results).toHaveCount(expected.length);
    expect((await results.allTextContents()).sort()).toEqual(expected);
  }
  const back = () => page.getByRole("button", { name: "Back from search" }).click();
  await search("Inbox", ["Apple inbox"]);
  await page.getByRole("button", { name: "Search everything", exact: true }).click();
  await expect(page.getByRole("textbox")).toHaveValue("apple");
  await expect(results).toHaveCount(5);
  await page.getByRole("button", { name: /Apple archived/ }).click();
  await expect(page.getByRole("heading", { name: "All notes", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "View: Archived", exact: true })).toBeVisible();
  await expect(card(page, "arc")).toBeVisible();
  await search("Library", ["Apple archived", "Apple library", "Apple loose"]);
  await page.getByRole("button", { name: /Apple library/ }).click();
  await expect(page.getByRole("heading", { name: "All notes", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "View: Active", exact: true })).toBeVisible();
  await expect(card(page, "lib")).toBeVisible();
  await page.getByRole("button", { name: "Back to Library" }).click();
  await page.getByRole("button", { name: /^Ideas/ }).click();
  await search("Ideas", ["Apple archived", "Apple library"]);
  await back();
  await tab(page, "Tasks").click();
  await search("Tasks", ["Apple done"]);
  await page.getByRole("button", { name: "Search everything", exact: true }).click();
  await page.getByRole("button", { name: /Apple inbox/ }).click();
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Search everything" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Search .*(everything|only)/ })).toHaveCount(0);
});

test("two tasks are made from one unsaved note, which keeps its text and can later be deleted", async ({ page, isMobile }) => {
  await open(page, { notes: [note("n", { title: "Meeting", description: "Old text" })] });
  await card(page, "n").getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit note" });
  const description = editor.getByRole("textbox", { name: "Description" });
  const text = "Discussed the plan\nPlease call the vendor today\nBook a room";
  await description.fill(text);
  const start = text.indexOf("call the vendor");
  const end = start + "call the vendor".length;
  await description.evaluate((element: HTMLTextAreaElement, [from, to]) => {
    element.focus();
    element.setSelectionRange(from, to);
  }, [start, end]);
  const make = editor.getByRole("button", { name: "Add task" });
  const press = () => isMobile ? make.tap() : make.click();
  await press();
  const maker = page.getByRole("dialog", { name: "Create task" });
  const title = maker.getByRole("textbox", { name: "Title" });
  await expect(title).toHaveValue("call the vendor");
  await maker.getByRole("button", { name: "Close" }).click();
  await expect(description).toHaveValue(text);
  expect(await description.evaluate((element: HTMLTextAreaElement) =>
    [element.selectionStart, element.selectionEnd])).toEqual([start, end]);
  expect(await records(page, "tasks")).toEqual([]);

  await press();
  await maker.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.getByText("Task “call the vendor” added.")).toBeVisible();
  await description.evaluate((element: HTMLTextAreaElement) => {
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  });
  await press();
  await expect(title).toHaveValue("Book a room");
  await maker.getByRole("button", { name: "Save", exact: true }).click();
  await expect(maker).toHaveCount(0);
  await expect(description).toHaveValue(text);
  expect((await find(page, "notes", "n")).description).toBe("Old text");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(await find(page, "notes", "n")).toMatchObject({ status: "inbox", description: text });
  expect((await records(page, "tasks")).map((row) => [row.title, row.sourceNoteId]).sort())
    .toEqual([["Book a room", "n"], ["call the vendor", "n"]]);

  await tab(page, "Tasks").click();
  const made = page.locator(".entity-card").filter({ hasText: "Book a room" });
  await made.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("dialog", { name: "Edit task" }).getByRole("button", { name: "Meeting" }).click();
  page.once("dialog", (confirm) => confirm.accept());
  await moreAction(page, "Delete note");
  await expect(editor).toHaveCount(0);
  await made.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByText("The note this task was made from was deleted.")).toBeVisible();
});
