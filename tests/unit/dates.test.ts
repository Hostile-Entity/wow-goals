import { describe, expect, it } from "vitest";
import { deadlineTone, formatDay, formatFullDay, itemDate } from "../../src/state/dates";

/** A time on this device's clock, so the tests pass in every time zone. */
const local = (day: string, time: string) => new Date(`${day}T${time}:00`).toISOString();

describe("dates on cards", () => {
  it("uses words for today and yesterday, and adds the year when it differs", () => {
    expect(formatDay("2026-11-29", "2026-11-29")).toBe("today");
    expect(formatDay("2026-11-28", "2026-11-29")).toBe("yesterday");
    expect(formatDay("2025-12-31", "2026-01-01")).toBe("yesterday");
    expect(formatDay("2026-11-27", "2026-11-29")).toBe("27 Nov");
    expect(formatDay("2026-12-02", "2026-11-29")).toBe("2 Dec");
    expect(formatDay("2025-11-27", "2026-11-29")).toBe("27 Nov 2025");
    expect(formatDay("not a day", "2026-11-29")).toBe("not a day");
    expect(formatFullDay("2026-11-29")).toBe("Sunday 29 November");
  });

  it("uses the app's day, including when it starts", () => {
    const at = local("2026-11-29", "02:00");
    const item = { createdAt: at, updatedAt: at };
    expect(itemDate(item, "2026-11-29", 0)).toEqual({ at, edited: false, label: "Today" });
    // At 02:00, a day that starts at 05:00 hasn't started yet.
    expect(itemDate(item, "2026-11-28", 5).label).toBe("Today");
    expect(itemDate(item, "2026-11-29", 5).label).toBe("Yesterday");
  });

  it("says when an item was edited, and shows dates it can't read as they are", () => {
    const createdAt = local("2026-11-01", "12:00");
    const updatedAt = local("2026-11-29", "12:00");
    expect(itemDate({ createdAt, updatedAt }, "2026-11-29", 0))
      .toEqual({ at: updatedAt, edited: true, label: "today" });
    expect(itemDate({ createdAt: "?", updatedAt: "?" }, "2026-11-29", 0).label).toBe("?");
  });

  it("separates overdue, due today and later", () => {
    expect(["2026-11-28", "2026-11-29", "2026-11-30"].map((day) => deadlineTone(day, "2026-11-29")))
      .toEqual(["overdue", "today", "later"]);
  });
});
