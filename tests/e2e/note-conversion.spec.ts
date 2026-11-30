import { expect, test } from "@playwright/test";
import { openMore, records, seed, tab, turnInto } from "./helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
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
