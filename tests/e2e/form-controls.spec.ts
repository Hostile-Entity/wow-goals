import { expect, test } from "@playwright/test";
import { legacyFixture } from "../fixtures/legacy";
import { archive, card, note, open, topic } from "./currentData";
import { records, seedDatabase, tab } from "./helpers";

test.use({ timezoneId: "UTC" });
test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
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

test("Settings saves each choice, and messages stay visible after scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await open(page, {});
  await page.getByRole("button", { name: "Open app settings" }).click();
  const settings = page.getByRole("dialog", { name: "Settings", exact: true });
  const saved = async () => (await records(page, "settings"))[0];

  await settings.getByRole("radio", { name: "Light", exact: true }).click();
  await expect.poll(async () => (await saved()).theme).toBe("light");
  await settings.getByRole("combobox", { name: "New day starts at" }).selectOption("07:00");
  await expect.poll(async () => (await saved()).dayStartHour).toBe(7);
  const status = settings.getByRole("checkbox", { name: "Show status on cards" });
  await status.click();
  await expect(status).toBeChecked();
  await expect.poll(async () => (await saved()).showStatus).toBe(true);

  // Every row keeps its full height, even when they don't all fit.
  const remove = settings.getByRole("button", { name: "Delete all data", exact: true });
  await remove.scrollIntoViewIfNeeded();
  await expect(remove).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => {
    const group = document.querySelector("dialog[open] .modal-body > .settings-group:last-of-type")!;
    return group.scrollHeight <= group.clientHeight;
  })).toBe(true);

  const copies = settings.getByRole("button", { name: "Safety copies", exact: true });
  await copies.click();
  const menu = page.getByRole("dialog", { name: "Safety copies", exact: true });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(copies).toBeFocused();
  await copies.click();
  await menu.getByRole("button", { name: "Before the last restore", exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(settings.getByRole("alert")).toBeInViewport({ ratio: 1 });
  expect(await settings.locator(".modal-body").evaluate((body) => body.scrollWidth <= body.clientWidth)).toBe(true);
});
