import { Note } from "../types";

export const SORT_BATCH = 5;
const KEY = "wowgoals-skipped-notes";

/** Inbox notes that still need a decision. */
export const needsSorting = (note: Pick<Note, "status" | "triagedTo">) =>
  note.status === "inbox" && !note.triagedTo;

/** The oldest notes first, then skipped notes in the order they were skipped. */
export function notesToSort(notes: Note[], skipped: string[]): string[] {
  const place = new Map(skipped.map((id, index) => [id, index]));
  return notes
    .filter(needsSorting)
    .sort((a, b) =>
      (place.get(a.id) ?? -1) - (place.get(b.id) ?? -1) ||
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .slice(0, SORT_BATCH)
    .map((note) => note.id);
}

/** Move a note to the back, and forget notes that have since been sorted. */
export function skipNote(notes: Note[], skipped: string[], id: string): string[] {
  const waiting = new Set(notes.filter(needsSorting).map((note) => note.id));
  return [...skipped.filter((other) => other !== id), id].filter((other) => waiting.has(other));
}

/** Only on this device. Without storage, skipped notes just keep their usual place. */
export function readSkippedNotes(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function saveSkippedNotes(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* Sorting still works without localStorage. */
  }
}
