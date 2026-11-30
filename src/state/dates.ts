import { addDays, toDayString } from "../db";
import { BaseEntity } from "../types";

// Noon keeps a day the same in every time zone and through clock changes.
const noon = (day: string) => new Date(`${day}T12:00:00`);
const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", options);
const shortDay = format({ day: "numeric", month: "short" });
const shortDayAndYear = format({ day: "numeric", month: "short", year: "numeric" });
const weekdayAndDay = format({ weekday: "short", day: "numeric", month: "short" });
const fullDay = format({ weekday: "long", day: "numeric", month: "long" });
const dayAndTime = format({
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});

/** "today", "yesterday", "27 Nov", or "27 Nov 2025" in another year. */
export function formatDay(day: string, logicalDay: string): string {
  const date = noon(day);
  if (Number.isNaN(date.getTime())) return day;
  if (day === logicalDay) return "today";
  if (day === addDays(logicalDay, -1)) return "yesterday";
  return (day.slice(0, 4) === logicalDay.slice(0, 4) ? shortDay : shortDayAndYear).format(date);
}

/** Such as "Sunday 29 November". */
export function formatFullDay(day: string): string {
  return fullDay.format(noon(day)).replace(",", "");
}

/** Such as "Mon 30 Nov". */
export function formatWeekday(day: string): string {
  return weekdayAndDay.format(noon(day)).replace(",", "");
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : dayAndTime.format(date);
}

/** When an item was last changed, using the app's own day and the hour it starts. */
export function itemDate(
  { createdAt, updatedAt }: Pick<BaseEntity, "createdAt" | "updatedAt">,
  logicalDay: string,
  dayStartHour: number,
) {
  const edited = createdAt !== updatedAt;
  const at = edited ? updatedAt : createdAt;
  const label = Number.isNaN(new Date(at).getTime())
    ? at : formatDay(toDayString(at, dayStartHour), logicalDay);
  return { at, edited, label: edited ? label : label[0].toUpperCase() + label.slice(1) };
}

export type DeadlineTone = "overdue" | "today" | "later";

export function deadlineTone(deadline: string, logicalDay: string): DeadlineTone {
  if (deadline === logicalDay) return "today";
  return deadline < logicalDay ? "overdue" : "later";
}
