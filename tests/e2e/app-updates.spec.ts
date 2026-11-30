import { expect, test } from "@playwright/test";
import { tab } from "./helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/reset");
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
