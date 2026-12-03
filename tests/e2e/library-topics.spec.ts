import { expect, test } from "@playwright/test";
import { archive, card, find, note, open, topic } from "./currentData";
import { moreAction, records, sortOneAtATime, tab } from "./helpers";

test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
});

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
  // Sorting starts with the oldest note, whatever the list's order.
  await sortOneAtATime(page);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("old");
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

test("outside of sorting, saving a topic closes the note and offers Undo", async ({ page }) => {
  await open(page, {
    topics: [topic("ideas", "Ideas")],
    notes: [note("second", { createdAt: "2026-10-02T12:00:00.000Z" }), note("first")],
  });
  await card(page, "second").getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit note" });
  await editor.getByRole("button", { name: "Ideas" }).click();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByText("Moved “second” to Ideas.")).toBeVisible();
  await expect(card(page, "second")).toHaveCount(0);
  expect(await find(page, "notes", "second")).toMatchObject({ status: "reference", topicIds: ["ideas"] });

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("Moved “second” to Ideas.")).toHaveCount(0);
  await expect(card(page, "second")).toBeVisible();
  expect(await find(page, "notes", "second")).toMatchObject({ status: "inbox", topicIds: [] });
});
