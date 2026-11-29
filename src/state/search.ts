import { AppStateData, EntityType } from "../types";
import type { MoreTab, Tab } from "./useAppData";
import { LibraryView, viewTopicId } from "./topics";

export interface SearchResultItem {
  id: string;
  type: EntityType;
  title: string;
  /** The text to show an excerpt from. */
  description: string;
  matchedField: "title" | "description";
}

type Collections = Pick<AppStateData, "notes" | "tasks" | "projects" | "goals" | "routines">;
const collections = [
  ["notes", "note"], ["tasks", "task"], ["projects", "project"],
  ["goals", "goal"], ["routines", "routine"],
] as const;
const nothing: Collections = { notes: [], tasks: [], projects: [], goals: [], routines: [] };

export interface SearchScope {
  /** Shown as "Search <label>". */
  label: string;
  everything: boolean;
  select(data: Collections): Collections;
}

export const everythingScope: SearchScope = {
  label: "everything", everything: true, select: (data) => data,
};

export function searchScope(
  { tab, moreTab, libraryView, topicName }:
  { tab: Tab; moreTab: MoreTab; libraryView: LibraryView; topicName?: string },
): SearchScope {
  const only = (label: string, pick: (data: Collections) => Partial<Collections>): SearchScope =>
    ({ label, everything: false, select: (data) => ({ ...nothing, ...pick(data) }) });
  if (tab === "notes")
    return only("Inbox", ({ notes }) => ({ notes: notes.filter((note) => note.status === "inbox") }));
  if (tab === "library") {
    const topicId = viewTopicId(libraryView);
    return topicId === undefined
      ? only("Library", ({ notes }) => ({ notes: notes.filter((note) => note.status !== "inbox") }))
      : only(topicName ?? "topic", ({ notes }) =>
        ({ notes: notes.filter((note) => note.topicIds.includes(topicId)) }));
  }
  if (tab === "tasks") return only("Tasks", ({ tasks }) => ({ tasks }));
  if (tab === "projects") return only("Projects", ({ projects }) => ({ projects }));
  if (moreTab === "goals") return only("Goals", ({ goals }) => ({ goals }));
  if (moreTab === "routines") return only("Routines", ({ routines }) => ({ routines }));
  return everythingScope; // Review has nothing of its own to search.
}

export const searchWords = (query: string) =>
  [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))];

function getMatchRank(source: string, query: string, index: number): number {
  if (source === query) return 0;
  if (source.startsWith(query)) return 1;
  const prev = source[index - 1];
  if (prev && /[\s_\-.,/]/.test(prev)) return 2;
  return 3;
}

/** Find items containing every word, in any order and across their text fields. */
export function buildSearchResults(data: Collections, query: string): SearchResultItem[] {
  const words = searchWords(query);
  if (!words.length) return [];
  const phrase = words.join(" ");
  const matches = collections.flatMap(([store, type]) => data[store].flatMap((item) => {
    const title = item.title ?? "";
    const titleLower = title.toLowerCase();
    // Show a project's summary unless its TODOs are the better match.
    const texts = ["summary" in item ? item.summary ?? "" : "", item.description ?? ""]
      .filter(Boolean)
      .map((text) => ({ text, lower: text.toLowerCase() }));
    if (!words.every((word) =>
      titleLower.includes(word) || texts.some(({ lower }) => lower.includes(word)))) return [];

    const inTitle = words.every((word) => titleLower.includes(word));
    const score = (lower: string) => words.filter((word) => lower.includes(word)).length;
    const body = texts.reduce<(typeof texts)[number] | undefined>(
      (best, row) => !best || score(row.lower) > score(best.lower) ? row : best, undefined,
    );
    const source = inTitle ? titleLower : body?.lower ?? titleLower;
    const phraseIndex = source.indexOf(phrase);
    return [{
      id: item.id, type, title, description: body?.text ?? "",
      matchedField: inTitle ? "title" as const : "description" as const,
      fieldRank: inTitle ? 0 : 1,
      // The words together and in order rank above the same words apart.
      matchRank: phraseIndex < 0 ? 4 : getMatchRank(source, phrase, phraseIndex),
      matchIndex: phraseIndex >= 0 ? phraseIndex : Math.min(
        ...words.map((word) => source.indexOf(word)).filter((index) => index >= 0),
      ),
      updatedAt: item.updatedAt,
    }];
  }));
  return matches
    .sort((a, b) =>
      a.fieldRank - b.fieldRank || a.matchRank - b.matchRank ||
      a.matchIndex - b.matchIndex || b.updatedAt.localeCompare(a.updatedAt),
    )
    .map(({ fieldRank, matchRank, matchIndex, updatedAt, ...result }) => result);
}
