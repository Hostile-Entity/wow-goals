import { expect, Page, test } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";
import { moreAction, openMore, records, seedDatabase, tab } from "./helpers";

test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

const NOW = new Date("2026-11-18T12:00:00Z");
const at = "2026-10-01T12:00:00.000Z";
const card = (page: Page, id: string) => page.locator(`#item-note-${id}`);
const find = async (page: Page, store: string, id: string) =>
  (await records(page, store)).find((row) => row.id === id);
/** Library notes are archived in the editor, which stays open. */
async function archive(page: Page, id: string) {
  await card(page, id).getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit note" });
  await moreAction(page, "Archive");
  await expect(editor.getByRole("status")).toHaveText("Moved to the archive.");
  await expect((await openMore(page)).getByRole("button", { name: /^Unarchive/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await editor.getByRole("button", { name: "Close" }).click();
  await expect(editor).toHaveCount(0);
}
const note = (id: string, fields = {}) => ({
  id, title: id, description: "", createdAt: at, updatedAt: at,
  status: "inbox", topicIds: [] as string[], pinned: false, ...fields,
});
const task = (id: string, fields = {}) => ({
  id, title: id, description: "", createdAt: at, updatedAt: at,
  status: "open", priority: 2, postponedCount: 0, ...fields,
});
const topic = (id: string, name: string) => ({ id, name, createdAt: at, updatedAt: at });

/** Let the app create schema 6, then replace what is in it. */
async function open(page: Page, rows: Record<string, unknown[]>, settings = {}) {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  await page.evaluate(({ rows, settings }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("wow-goals-db");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction([...Object.keys(rows), "settings"], "readwrite");
      for (const [name, values] of Object.entries(rows))
        for (const row of values) tx.objectStore(name).put(row);
      const saved = tx.objectStore("settings").get("settings");
      saved.onsuccess = () => tx.objectStore("settings").put({ ...saved.result, ...settings });
      tx.oncomplete = () => { request.result.close(); resolve(); };
    };
  }), { rows, settings });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
}

test("a topic page captures, archives with Undo, renames and deletes without losing notes", async ({ page }) => {
  await open(page, {
    topics: [topic("other", "Deep Work")],
    notes: [note("shared", { status: "reference", topicIds: ["other"], description: "Keep me" })],
  });
  expect(await page.getByRole("navigation").getByRole("button").allTextContents())
    .toEqual(["Inbox", "Library", "Tasks", "Projects", "More"]);
  await page.getByRole("textbox", { name: "Add a note..." }).fill("Inbox draft");
  await tab(page, "Library").click();
  await expect(page.getByRole("textbox", { name: "Add a note..." })).toHaveCount(0);
  await page.getByRole("button", { name: "New topic" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Name" }).fill(" deep  WORK ");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("already exists");
  await dialog.getByRole("textbox", { name: "Name" }).fill("Books");
  await dialog.getByRole("button", { name: "Save" }).click();

  // Each note box keeps its own draft, and this one skips the Inbox.
  const box = page.getByRole("textbox", { name: "Add a note..." });
  await expect(page.getByRole("heading", { name: "Books", exact: true })).toBeVisible();
  await expect(box).toHaveValue("");
  await box.fill("A good book\nBy someone");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("A good book", { exact: true })).toBeVisible();
  const [books] = (await records(page, "topics")).filter((row) => row.name === "Books");
  const book = (await records(page, "notes")).find((row) => row.title === "A good book");
  expect(book).toMatchObject({ status: "reference", topicIds: [books.id], description: "By someone" });

  await archive(page, book.id);
  await expect(page.getByRole("button", { name: "Archived 1", exact: true })).toHaveAttribute("aria-expanded", "false");
  await expect(card(page, book.id)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(card(page, book.id)).toBeVisible();
  expect(await find(page, "notes", book.id)).toEqual(book);
  await archive(page, book.id);
  await page.getByRole("button", { name: "Archived 1", exact: true }).click();
  await card(page, book.id).getByRole("button", { name: "Edit", exact: true }).click();
  await moreAction(page, "Unarchive to Library");
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(card(page, book.id)).not.toHaveClass(/is-dimmed/);
  await expect(page.getByRole("button", { name: /^Archived \d/ })).toHaveCount(0);
  await expect(card(page, book.id).getByRole("button")).toHaveText(["Edit"]);

  await page.getByRole("button", { name: "Edit topic Books" }).click();
  await dialog.getByRole("textbox", { name: "Name" }).fill("Reading");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Reading", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit topic Reading" }).click();
  page.once("dialog", (confirm) => confirm.accept());
  await dialog.getByRole("button", { name: "Delete topic" }).click();
  await expect(page.getByRole("heading", { name: "Library", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^All notes/ }).click();
  await expect(card(page, book.id)).toContainText("By someone");
  await expect(card(page, "shared")).toBeVisible();
  expect((await find(page, "notes", "shared")).topicIds).toEqual(["other"]);
  await tab(page, "Inbox").click();
  await expect(box).toHaveValue("Inbox draft");
});

test("All notes hides archived notes until its filter shows them, and remembers the choice", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, {
    topics: [topic("t", "Ideas")],
    notes: [
      note("in"), note("sorted", { status: "reference", topicIds: ["t"] }), note("loose", { status: "reference" }),
      // Pinned and newer, but still listed after notes that aren't archived.
      note("old", { status: "archived", pinned: true, createdAt: "2026-10-05T12:00:00.000Z" }),
    ],
  });
  const titles = page.locator(".note-title");
  const view = async (from: string, to: string) => {
    await page.getByRole("button", { name: `View: ${from}`, exact: true }).click();
    await expect(page.locator(".filter-menu")).toBeInViewport({ ratio: 1 });
    expect(await page.locator(".filter-menu button").allTextContents()).toEqual(["Active", "Archived", "All items"]);
    await page.locator(".filter-menu").getByRole("button", { name: to, exact: true }).click();
  };
  await tab(page, "Library").click();
  expect(await page.locator(".library-row .title").allTextContents()).toEqual(["All notes", "Ideas"]);
  await page.getByRole("button", { name: /^All notes 2 notes/ }).click();
  await expect(titles).toHaveText(["loose", "sorted"]);
  await view("Active", "All items");
  await expect(titles).toHaveText(["loose", "sorted", "old"]);
  await view("All items", "Archived");
  await expect(titles).toHaveText(["old"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.reload();
  await tab(page, "Library").click();
  await page.getByRole("button", { name: /^All notes/ }).click();
  await expect(titles).toHaveText(["old"]);
  // Opening a note from search shows it without changing the saved filter.
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("textbox", { name: "Search Library" }).fill("loose");
  await page.locator(".search-result-title").click();
  await expect(titles).toHaveText(["loose", "sorted"]);
  await page.getByRole("button", { name: "Back to Library" }).click();
  await page.getByRole("button", { name: /^Ideas/ }).click();
  await expect(titles).toHaveText(["sorted"]);
  await expect(page.locator(".filter-btn")).toHaveCount(0);
  await page.getByRole("button", { name: "Back to Library" }).click();
  await page.getByRole("button", { name: /^All notes/ }).click();
  await expect(titles).toHaveText(["old"]);
});

test("scattered notes are found, selected, added together and restored with one Undo", async ({ page }) => {
  const notes = [
    note("one", { title: "Buy headphones" }),
    note("two", { title: "Old list", description: "a lamp to buy", status: "reference", topicIds: ["deep"] }),
    note("three", { title: "Read later" }),
  ];
  await open(page, { topics: [topic("deep", "Deep Work")], notes });
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("textbox", { name: "Search Inbox" }).fill("headphones buy");
  await page.getByRole("button", { name: "Select notes" }).click();
  await page.getByRole("checkbox", { name: "Select Buy headphones" }).check();
  // Keep the first note selected while searching somewhere else for another.
  await page.getByRole("button", { name: "Search everything" }).click();
  await page.getByRole("textbox", { name: "Search everything" }).fill("lamp");
  await page.getByRole("checkbox", { name: "Select Old list" }).check();
  await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add to topic" }).click();
  const dialog = page.getByRole("dialog", { name: "Add 2 notes to a topic" });
  await dialog.getByRole("textbox", { name: "New topic" }).fill("To buy");
  await dialog.getByRole("button", { name: "Create and add" }).click();
  await expect(page.getByText("Added 2 notes to To buy.")).toBeVisible();
  const created = (await records(page, "topics")).find((row) => row.name === "To buy");
  expect(await find(page, "notes", "one")).toMatchObject({ status: "reference", topicIds: [created.id] });
  expect((await find(page, "notes", "two")).topicIds).toEqual(["deep", created.id]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("Added 2 notes to To buy.")).toHaveCount(0);
  for (const before of notes) expect(await find(page, "notes", before.id)).toEqual(before);
  expect((await records(page, "topics")).map((row) => row.id)).toEqual(["deep"]);
});

test("Undo keeps edits made in another tab, and a topic page deleted there closes safely", async ({ page, context }) => {
  await open(page, { topics: [topic("t", "Ideas")], notes: [note("n", { status: "reference", topicIds: ["t"] })] });
  await tab(page, "Library").click();
  await page.getByRole("button", { name: /^Ideas/ }).click();
  await archive(page, "n");
  const other = await context.newPage();
  await other.goto("./");
  await tab(other, "Library").click();
  await other.getByRole("button", { name: /^All notes/ }).click();
  await other.getByRole("button", { name: "View: Active", exact: true }).click();
  await other.getByRole("button", { name: "Archived", exact: true }).click();
  await card(other, "n").getByRole("button", { name: "Edit", exact: true }).click();
  await other.getByRole("textbox", { name: "Title" }).fill("Edited elsewhere");
  await other.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(card(other, "n")).toContainText("Edited elsewhere");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".undo-notice").getByRole("alert")).toContainText("Undo was stopped");
  expect(await find(page, "notes", "n")).toMatchObject({ title: "Edited elsewhere", status: "archived" });

  await tab(other, "Library").click();
  await other.getByRole("button", { name: /^Ideas/ }).click();
  await other.getByRole("button", { name: "Edit topic Ideas" }).click();
  other.once("dialog", (confirm) => confirm.accept());
  await other.getByRole("button", { name: "Delete topic" }).click();
  await expect(page.getByRole("heading", { name: "Library", exact: true })).toBeVisible();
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
  await expect(page.locator(".review-grid-value").filter({ hasText: /^1$/ })).toHaveCount(0);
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
    expect(lines).toBeCloseTo(5, 1);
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

for (const theme of ["light", "wow"]) {
  test(`new controls are readable and fit at 320px in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 640 });
    const longName = "AnUnbrokenTopicNameThatIsMuchWiderThanAnySmallPhoneScreen";
    const data = legacyFixture();
    data.settings.theme = theme;
    await seedDatabase(page, data);
    await open(page, { topics: [topic("t", longName)], notes: [note("n", { status: "reference", topicIds: ["t"] })] });
    /** WCAG contrast, using the solid color or the first solid gradient stop behind the text. */
    const contrast = (selector: string) => page.locator(selector).first().evaluate((element) => {
      // Draw the color, so color-mix() results are read correctly too.
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const rgb = (color: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
        return [r, g, b, alpha / 255];
      };
      const light = ([r, g, b]: number[]) => {
        const [x, y, z] = [r, g, b].map((v) => v / 255 <= .03928 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4);
        return .2126 * x + .7152 * y + .0722 * z;
      };
      let back: number[] | undefined;
      for (let node: Element | null = element; node && !back; node = node.parentElement) {
        const style = getComputedStyle(node);
        const stops = [style.backgroundColor, ...(style.backgroundImage.match(/(?:rgba?|color)\([^)]+\)/g) ?? [])];
        back = stops.map(rgb).find((color) => color[3] === 1);
      }
      const [a, b] = [light(rgb(getComputedStyle(element).color)), light(back ?? [255, 255, 255])];
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    });
    const fits = async () => {
      expect(await page.evaluate(() => [...document.querySelectorAll(".main, dialog[open], .modal-body")]
        .filter((element) => element.scrollWidth > element.clientWidth + 1).length)).toBe(0);
    };
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    // Due work doesn't add a bar above the Inbox.
    const top = (await page.locator(".topbar").boundingBox())!;
    expect((await page.locator(".section-head").boundingBox())!.y).toBeCloseTo(top.y + top.height, 0);
    await page.getByRole("button", { name: "Select notes" }).click();
    await expect(page.getByRole("button", { name: "Add to topic" })).toBeDisabled();
    await fits();
    await tab(page, "Library").click();
    await fits();
    expect(await contrast(".library-row .title")).toBeGreaterThanOrEqual(4.5);
    await page.getByRole("button", { name: new RegExp(longName) }).click();
    await expect(page.getByRole("button", { name: `Edit topic ${longName}` })).toBeInViewport({ ratio: 1 });
    await fits();
    await archive(page, "n");
    expect(await contrast(".undo-notice p")).toBeGreaterThanOrEqual(4.5);
    expect(await contrast(".undo-btn")).toBeGreaterThanOrEqual(4.5);
    const notice = (await page.locator(".undo-notice").boundingBox())!;
    const composer = (await page.locator(".notes-composer").boundingBox())!;
    expect(notice.y + notice.height).toBeLessThanOrEqual(composer.y);
    await page.getByRole("button", { name: "Archived 1", exact: true }).click();
    await card(page, "n").getByRole("button", { name: "Edit", exact: true }).click();
    expect(await contrast('.topic-choice[aria-pressed="true"]')).toBeGreaterThanOrEqual(4.5);
    await fits();
    await page.keyboard.press("Escape");
    await tab(page, "Tasks").click();
    await fits();
    const someday = page.locator(".task-someday summary");
    await someday.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".task-someday")).toHaveAttribute("open", "");
    await expect(page.locator(".task-someday")).toContainText("No tasks in Someday.");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByRole("textbox").fill("overdue");
    await expect(page.locator("mark")).toHaveCount(1);
    expect(await contrast("mark")).toBeGreaterThanOrEqual(4.5);
    await fits();
  });
}

test("editing a note doesn't move it, but moves its topic to the top", async ({ page }) => {
  const old = "2026-09-01T12:00:00.000Z";
  await open(page, {
    topics: [{ ...topic("old", "Old topic"), createdAt: old }, topic("new", "New topic")],
    notes: [
      note("old", { createdAt: old, updatedAt: "2099-01-01T12:00:00.000Z" }), note("new"),
      note("lib-old", { createdAt: old, updatedAt: "2099-01-01T12:00:00.000Z", status: "reference" }),
      note("lib-new", { status: "reference" }),
    ],
  });
  const order = () => page.locator(".note-title").allTextContents();
  await expect(page.locator(".note-card")).toHaveCount(2);
  expect(await order()).toEqual(["new", "old"]);
  await card(page, "old").getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("textbox", { name: "Description" }).fill("Edited");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(card(page, "old")).toContainText("Edited");
  expect(await order()).toEqual(["new", "old"]);
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Review inbox" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("new");
  await page.keyboard.press("Escape");

  await tab(page, "Library").click();
  await page.getByRole("button", { name: /^Old topic/ }).click();
  await page.getByRole("button", { name: "Edit topic Old topic" }).click();
  await page.getByRole("radio", { name: "pink" }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Back to Library" }).click();
  const topics = page.locator(".topic-row .title");
  await expect(topics).toHaveText(["Old topic", "New topic"]);
  // Adding a note to a topic counts as activity too.
  await page.getByRole("button", { name: /^New topic \d/ }).click();
  await page.getByRole("textbox", { name: "Add a note..." }).fill("Fresh");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Fresh", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back to Library" }).click();
  await expect(topics).toHaveText(["New topic", "Old topic"]);
  await page.getByRole("button", { name: /^All notes/ }).click();
  await expect(page.locator(".note-card")).toHaveCount(3);
  expect(await order()).toEqual(["Fresh", "lib-new", "lib-old"]);
});

for (const theme of ["light", "wow"]) {
  test(`note editors and Add to topic offer the five most recent topics on one line in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    // Newest first. The last two are not among the five.
    const names = ["To buy", "A very long topic name about work", "Ideas", "Conversations with friends",
      "SomethingLongWithoutAnySpaces", "Sixth", "Seventh"];
    await open(page, {
      topics: names.map((name, i) => ({ ...topic(`t${i}`, name), updatedAt: `2026-10-${20 - i}T12:00:00.000Z` })),
      notes: [note("n"), note("m"), note("lib", { status: "reference", topicIds: ["t5"] })],
    }, { theme });
    const line = page.locator(".topic-chips.is-one-line");
    async function checkLine() {
      await expect(line.locator(".topic-chip-name")).toHaveText(names.slice(0, 5));
      const layout = await line.evaluate((element) => {
        const dialog = element.closest("dialog")!;
        const chips = [...element.children].map((chip) => chip.getBoundingClientRect());
        return {
          rows: new Set(chips.map(({ top }) => Math.round(top))).size,
          over: chips.at(-1)!.right - element.parentElement!.getBoundingClientRect().right,
          narrowest: Math.min(...chips.map(({ width }) => width)),
          short: [...element.querySelectorAll(".topic-chip-name")].map((name) => name.scrollWidth > name.clientWidth),
          scrolls: [dialog, ...dialog.querySelectorAll(".modal-body")].some((el) => el.scrollWidth > el.clientWidth + 1),
        };
      });
      expect(layout.rows).toBe(1);
      expect(layout.over).toBeLessThanOrEqual(1);
      expect(layout.narrowest).toBeGreaterThanOrEqual(40);
      // With room to spare, only long names are shortened.
      if (page.viewportSize()!.width > 320) expect(layout.short).toEqual([false, true, false, true, true]);
      expect(layout.scrolls).toBe(false);
    }
    // The editor's line scrolls sideways instead of shortening names, and shows there is more.
    const choices = page.locator(".topic-choice-name");
    async function checkEditorLine(expected: string[]) {
      await expect(choices).toHaveText(expected);
      const layout = await page.locator(".topic-line").evaluate((element) => {
        const buttons = [...element.children].map((button) => button.getBoundingClientRect());
        const dialog = element.closest("dialog")!;
        return {
          rows: new Set(buttons.map(({ top }) => Math.round(top))).size,
          smallest: Math.min(...buttons.flatMap(({ width, height }) => [width, height])),
          more: element.scrollWidth - element.clientWidth - element.scrollLeft > 1,
          scrolls: [dialog, ...dialog.querySelectorAll(".modal-body, .modal-footer")]
            .some((el) => el.scrollWidth > el.clientWidth + 1),
        };
      });
      expect(layout.rows).toBe(1);
      expect(layout.smallest).toBeGreaterThanOrEqual(43.5);
      // The edge fade is measured a frame after the editor opens.
      if (layout.more) await expect(page.locator(".topic-line")).toHaveAttribute("data-more-end", "");
      else await expect(page.locator(".topic-line")).not.toHaveAttribute("data-more-end");
      expect(layout.scrolls).toBe(false);
    }
    await card(page, "n").getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Edit note" });
    await checkEditorLine(names.slice(0, 5));
    await expect(page.locator(".topic-line")).toHaveAttribute("data-more-end", "");
    for (const name of ["Ideas", names[4]]) {
      const choice = editor.getByRole("button", { name, exact: true });
      await choice.click();
      await expect(choice).toHaveAttribute("aria-pressed", "true");
      await expect(choice.locator("svg")).toHaveCount(1); // Not only a color
    }
    await checkEditorLine(names.slice(0, 5));
    await editor.getByRole("button", { name: "Other", exact: true }).click();
    // Other topics can be added by name, then removed again.
    await expect(editor.locator("datalist option")).toHaveCount(2);
    const name = editor.getByRole("combobox", { name: "Other or new topic" });
    for (const other of ["sixth", "seventh"]) {
      await name.fill(other);
      await name.press("Enter");
    }
    await editor.getByRole("button", { name: "Seventh", exact: true }).click();
    await expect(editor.getByRole("button", { name: "Seventh", exact: true })).toHaveCount(0);
    await expect(editor.getByRole("button", { name: "Sixth", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(editor.getByRole("button", { name: "Sixth", exact: true })).toBeInViewport({ ratio: 1 });
    await checkEditorLine(["Sixth", ...names.slice(0, 5)]);
    // Closing the text box adds what was typed, instead of hiding it.
    await name.fill("Brand new");
    await editor.getByRole("button", { name: "Other", exact: true }).click();
    await expect(name).toHaveCount(0);
    await checkEditorLine(["Brand new", "Sixth", ...names.slice(0, 5)]);
    page.once("dialog", (confirm) => confirm.accept());
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    expect(await records(page, "topics")).toHaveLength(names.length);

    await page.getByRole("button", { name: "Select notes" }).click();
    await page.getByRole("checkbox", { name: "Select n", exact: true }).check();
    await page.getByRole("button", { name: "Add to topic" }).click();
    await checkLine();
    await page.setViewportSize({ width: 390, height: 640 });
    await checkLine();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByRole("combobox", { name: "Other or new topic" }).fill("SEVENTH");
    await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Added 1 note to Seventh.")).toBeVisible();
    expect(await find(page, "notes", "n")).toMatchObject({ status: "reference", topicIds: ["t6"] });

    // The Library uses the same order. Its notes also show their own other topics.
    const order = ["Seventh", ...names.slice(0, 6)];
    await card(page, "m").getByRole("button", { name: "Edit", exact: true }).click();
    await checkEditorLine(order.slice(0, 5));
    await page.keyboard.press("Escape");
    await tab(page, "Library").click();
    await expect(page.locator(".topic-row .title")).toHaveText(order);
    await page.getByRole("button", { name: /^All notes/ }).click();
    await card(page, "lib").getByRole("button", { name: "Edit", exact: true }).click();
    // Its own topic comes first, where it can be seen.
    await checkEditorLine(["Sixth", ...order.slice(0, 5)]);
    await expect(choices.first()).toBeInViewport({ ratio: 1 });
    // A saved topic that is turned off by mistake can be turned back on.
    const sixth = editor.getByRole("button", { name: "Sixth", exact: true });
    await sixth.click();
    await expect(sixth).toHaveAttribute("aria-pressed", "false");
    await sixth.click();
    await expect(sixth).toHaveAttribute("aria-pressed", "true");
  });
}

test("new items are ready for typing their title, and editing one doesn't open the keyboard", async ({ page }) => {
  await open(page, { notes: [note("n", { description: "Call the vendor" })] });
  const dialog = page.getByRole("dialog");
  async function create(button: string, field = "Title") {
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(dialog.getByRole("textbox", { name: field, exact: true })).toBeFocused();
    await page.keyboard.type("Typed");
    await expect(dialog.getByRole("textbox", { name: field, exact: true })).toHaveValue("Typed");
    page.once("dialog", (confirm) => confirm.accept());
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  await tab(page, "Library").click();
  await create("New topic", "Name");
  await tab(page, "Tasks").click();
  await create("New task");
  await tab(page, "Projects").click();
  await create("New project");
  await tab(page, "More").click();
  await expect(page.locator(".more-tabs button")).toHaveText(["Review", "Goals"]);
  await page.getByRole("button", { name: "Goals", exact: true }).click();
  await create("New goal");

  await tab(page, "Inbox").click();
  await card(page, "n").getByRole("button", { name: "Edit", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await dialog.getByRole("button", { name: "Turn into…" }).click();
  await expect(page.locator(".bottom-menu .menu-actions button")).toHaveText(["Task", "Project", "Goal"]);
  await page.keyboard.press("Escape");
  // Typing continues after a title that is already filled in.
  await dialog.getByRole("textbox", { name: "Description" }).focus();
  await dialog.getByRole("button", { name: "Add task" }).click();
  const title = page.getByRole("dialog", { name: "Create task" }).getByRole("textbox", { name: "Title" });
  await expect(title).toBeFocused();
  await page.keyboard.type("!");
  await expect(title).toHaveValue("Call the vendor!");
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

for (const theme of ["light", "wow"]) {
  test(`topic colors can be changed, appear everywhere and stay readable in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 640 });
    const colors = ["blue", "orange", "green", "purple", "red", "teal", "yellow", "pink", "brown", "gray"];
    await open(page, {
      // The last topic was saved before colors existed.
      topics: [...colors.map((color) => ({ ...topic(color, `Topic ${color}`), color })), topic("plain", "Plain")],
      notes: [note("n", { status: "reference", topicIds: [...colors, "plain"] })],
    }, { theme });
    /** Resolve any CSS color, including color-mix(), to pixels before measuring contrast. */
    const contrasts = (selector: string) => page.locator(selector).evaluateAll((elements) => {
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const light = (color: string) => {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) =>
          value / 255 <= .03928 ? value / 255 / 12.92 : ((value / 255 + .055) / 1.055) ** 2.4);
        return .2126 * r + .7152 * g + .0722 * b;
      };
      const ratio = (a: string, b: string) => {
        const [x, y] = [light(a), light(b)];
        return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
      };
      /** The nearest solid color behind the element */
      const behind = (element: Element | null) => {
        for (let node = element; node; node = node.parentElement) {
          const color = getComputedStyle(node).backgroundColor;
          if (/^rgb\(/.test(color)) return color;
        }
        return "white";
      };
      return elements.map((element) => {
        const back = behind(element);
        const color = getComputedStyle(element.querySelector(".ribbon")!).backgroundColor;
        return { text: ratio(getComputedStyle(element).color, back), edge: ratio(color, back), color };
      });
    });
    async function checkAll(selector: string) {
      const found = await contrasts(selector);
      expect(found).toHaveLength(11);
      expect(new Set(found.slice(0, 11).map(({ color }) => color)).size).toBe(10);
      for (const { text, edge } of found) {
        expect(text).toBeGreaterThanOrEqual(4.5);
        // Ribbons need 3:1 to be seen.
        expect(edge).toBeGreaterThanOrEqual(3);
      }
      expect(await page.evaluate(() => [...document.querySelectorAll(".main, dialog[open], .modal-body")]
        .filter((element) => element.scrollWidth > element.clientWidth + 1).length)).toBe(0);
    }
    await tab(page, "Library").click();
    await checkAll(".topic-row");
    // Names and counts are centered, in All notes as well as in topics.
    const offCenter = await page.locator(".library-row").evaluateAll((rows) => rows.flatMap((row) => {
      const middle = (element: Element) => {
        const { top, bottom } = element.getBoundingClientRect();
        return (top + bottom) / 2;
      };
      return [...row.querySelectorAll(".title, .count")].map((text) => Math.abs(middle(text) - middle(row)));
    }));
    expect(offCenter).toHaveLength(24);
    expect(Math.max(...offCenter)).toBeLessThanOrEqual(1);
    // A dotted line never ends with a cut-off dot.
    await expect(page.locator(".leader").first()).toHaveCSS("background-repeat", "space");
    await page.getByRole("button", { name: /^All notes/ }).click();
    await checkAll(".topic-label");
    await card(page, "n").getByRole("button", { name: "Edit", exact: true }).click();
    await checkAll('.topic-choice[aria-pressed="true"]');
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Back to Library" }).click();
    await page.getByRole("button", { name: /^Plain/ }).click();
    await page.getByRole("button", { name: "Edit topic Plain" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit topic" });
    await expect(dialog.getByRole("radio")).toHaveCount(10);
    await dialog.getByRole("radio", { checked: true }).focus();
    await page.keyboard.press("ArrowRight");
    const chosen = await dialog.getByRole("radio", { checked: true }).getAttribute("aria-label");
    await expect(dialog.getByText(`Color: ${chosen}`)).toBeVisible();
    const swatch = (await dialog.getByRole("radio").first().boundingBox())!;
    expect(Math.min(swatch.width, swatch.height)).toBeGreaterThanOrEqual(44);
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".library-head")).toHaveClass(new RegExp(`topic-tone-${chosen}`));
    expect(await find(page, "topics", "plain")).toMatchObject({ name: "Plain", color: chosen });
    await page.reload();
    await tab(page, "Library").click();
    await expect(page.getByRole("button", { name: /^Plain/ })).toHaveClass(new RegExp(`topic-tone-${chosen}`));
  });
}
