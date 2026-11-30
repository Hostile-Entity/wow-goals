import { expect, Page } from "@playwright/test";
import { moreAction, openMore, records, writeRecords } from "./helpers";

export const NOW = new Date("2026-11-18T12:00:00Z");
export const at = "2026-10-01T12:00:00.000Z";
export const card = (page: Page, id: string) => page.locator(`#item-note-${id}`);
export const find = async (page: Page, store: string, id: string) =>
  (await records(page, store)).find((row) => row.id === id);
/** Library notes are archived in the editor, which stays open. */
export async function archive(page: Page, id: string) {
  await card(page, id).getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit note" });
  await moreAction(page, "Archive");
  await expect(editor.getByRole("status")).toHaveText("Moved to the archive.");
  await expect((await openMore(page)).getByRole("button", { name: /^Unarchive/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await editor.getByRole("button", { name: "Close" }).click();
  await expect(editor).toHaveCount(0);
}
export const note = (id: string, fields = {}) => ({
  id, title: id, description: "", createdAt: at, updatedAt: at,
  status: "inbox", topicIds: [] as string[], pinned: false, ...fields,
});
export const task = (id: string, fields = {}) => ({
  id, title: id, description: "", createdAt: at, updatedAt: at,
  status: "open", priority: 2, postponedCount: 0, ...fields,
});
export const topic = (id: string, name: string) => ({ id, name, createdAt: at, updatedAt: at });

/** Let the app create its database, then add these rows and settings. */
export async function open(page: Page, rows: Record<string, unknown[]>, settings = {}) {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
  const [saved] = await records(page, "settings");
  await writeRecords(page, { ...rows, settings: [{ ...saved, ...settings }] });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Inbox", exact: true })).toBeVisible();
}
