import type { AppSettings } from "../types";

export function dayStringFromDate(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function toDayString(iso?: string, dayStartHour = 0): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return dayStringFromDate(new Date());
  if (dayStartHour > 0 && d.getHours() < dayStartHour) {
    d.setDate(d.getDate() - 1);
  }
  return dayStringFromDate(d);
}

export function logicalDayAt(now: number, settings: AppSettings): string {
  const date = new Date(now);
  date.setDate(date.getDate() + settings.dayOffset);
  return toDayString(date.toISOString(), settings.dayStartHour);
}
