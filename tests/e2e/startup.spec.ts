import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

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
