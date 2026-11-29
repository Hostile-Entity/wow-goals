import { Change, Records, uid } from "../db";
import { Note, Topic, TopicColor } from "../types";
import { event, findEntity, nowIso } from "./commands";
import { matchesFilter, StatusFilter } from "./lifecycle";
import { nextTopicColor } from "./topicColors";
import { cleanTopicName, topicKey } from "./topicNames";

/** "topic:<id>" is a topic's own page. */
export type LibraryView = "topics" | "all" | `topic:${string}`;

export const topicView = (id: string): LibraryView => `topic:${id}`;
export const viewTopicId = (view: LibraryView) =>
  view.startsWith("topic:") ? view.slice("topic:".length) : undefined;

/** The filter is for All notes. Topic pages list their archived notes separately. */
export function libraryNotes(notes: Note[], view: LibraryView, filter: StatusFilter): Note[] {
  const topicId = viewTopicId(view);
  return notes.filter((note) => topicId === undefined
    ? note.status !== "inbox" && matchesFilter(note, filter)
    : note.status === "reference" && note.topicIds.includes(topicId));
}

export const archivedTopicNotes = (notes: Note[], topicId: string) =>
  notes.filter((note) => note.status === "archived" && note.topicIds.includes(topicId));

/** Note editors and the Inbox offer only this many, so they fit on one line. */
export const RECENT_TOPICS = 5;

/** Most recently used first: a topic is used when it, or one of its notes, changes. */
export function recentTopics(topics: Topic[], notes: Note[]): Topic[] {
  const used = new Map(topics.map((topic) => [topic.id, topic.updatedAt]));
  for (const note of notes)
    for (const id of note.topicIds) {
      const at = used.get(id);
      if (at !== undefined && note.updatedAt > at) used.set(id, note.updatedAt);
    }
  return [...topics].sort((a, b) =>
    used.get(b.id)!.localeCompare(used.get(a.id)!) || a.name.localeCompare(b.name));
}

/** A first topic takes a note out of the Inbox. Other statuses never change. */
export const sortedStatus = (note: Pick<Note, "status">, topicIds: string[]) =>
  note.status === "inbox" && topicIds.length ? "reference" : note.status;

export const unarchivedStatus = (note: Pick<Note, "pinned" | "topicIds">) =>
  note.pinned || note.topicIds.length ? "reference" : "inbox";

function findTopic(topics: Topic[], id: string): Topic {
  const topic = topics.find((row) => row.id === id);
  if (!topic) throw new Error("This topic no longer exists. Nothing was changed.");
  return topic;
}

function availableName(topics: Topic[], input: string): string {
  const name = cleanTopicName(input);
  if (!name) throw new Error("Enter a topic name.");
  const duplicate = topics.find((topic) => topicKey(topic.name) === topicKey(name));
  if (duplicate) throw new Error(`“${duplicate.name}” already exists.`);
  return name;
}

function newTopic(topics: Topic[], input: string, color = nextTopicColor(topics)): Topic {
  const now = nowIso();
  return { id: uid("topic"), name: availableName(topics, input), color, createdAt: now, updatedAt: now };
}

export function createTopicCommand(
  records: Records<"topics">, name: string, color?: TopicColor,
): Change<"topics" | "logs">[] {
  const topic = newTopic(records.topics, name, color);
  return [{ store: "topics", row: topic }, event("create", "topic", topic.id, "Added topic")];
}

/** Pass only what changed, so another tab's change to the other field is kept. */
export function updateTopicCommand(
  records: Records<"topics">, id: string, patch: { name?: string; color?: TopicColor },
): Change<"topics" | "logs">[] {
  const topic = findTopic(records.topics, id);
  const name = patch.name === undefined
    ? topic.name : availableName(records.topics.filter((row) => row.id !== id), patch.name);
  const color = patch.color ?? topic.color;
  if (name === topic.name && color === topic.color) return [];
  return [
    { store: "topics", row: { ...topic, name, color, updatedAt: nowIso() } },
    event("update", "topic", id, { from: topic.name, to: name, color }),
  ];
}

/** Remove only this topic from its notes. Their text, status and other topics stay. */
export function deleteTopicCommand(
  records: Records<"topics" | "notes">, id: string,
): Change<"topics" | "notes" | "logs">[] {
  const topic = findTopic(records.topics, id);
  return [
    { store: "topics", deleteId: id },
    ...records.notes.filter((note) => note.topicIds.includes(id)).map((note) => ({
      store: "notes" as const,
      row: { ...note, topicIds: note.topicIds.filter((topicId) => topicId !== id) },
    })),
    event("delete-permanent", "topic", id, { name: topic.name }),
  ];
}

/** Add a topic, creating it if only a new name is given, and keep every other topic. */
export function addNotesToTopicCommand(
  records: Records<"topics" | "notes">,
  noteIds: string[],
  target: { id: string } | { name: string },
): { topic: Topic; changes: Change<"topics" | "notes" | "logs">[] } {
  const existing = "id" in target
    ? findTopic(records.topics, target.id)
    : records.topics.find((topic) => topicKey(topic.name) === topicKey(target.name));
  const topic = existing ?? newTopic(records.topics, (target as { name: string }).name);
  const changes: Change<"topics" | "notes" | "logs">[] = [];
  if (!existing) changes.push({ store: "topics", row: topic });
  for (const id of noteIds) {
    const note = findEntity(records, "note", id);
    if (note.topicIds.includes(topic.id)) continue;
    const topicIds = [...note.topicIds, topic.id];
    changes.push(
      { store: "notes", row: { ...note, topicIds, status: sortedStatus(note, topicIds), updatedAt: nowIso() } },
      event("add-topic", "note", id, { topicId: topic.id }),
    );
  }
  return { topic, changes };
}

export type NoteDraft = {
  title: string;
  description: string;
  topicIds: string[];
  /** Names typed in the editor. They are created together with the note's changes. */
  newTopics: string[];
};

/** Turn an editor's topics into IDs, reusing topics that appeared since it opened. */
export function resolveNoteTopics(topics: Topic[], note: Note, draft: Pick<NoteDraft, "topicIds" | "newTopics">) {
  // Drop topics deleted elsewhere, but keep this note's own links to missing ones.
  const known = new Set([...topics.map((topic) => topic.id), ...note.topicIds]);
  const ids = new Set(draft.topicIds.filter((id) => known.has(id)));
  const created: Topic[] = [];
  for (const name of draft.newTopics) {
    const all = [...topics, ...created];
    let topic = all.find((row) => topicKey(row.name) === topicKey(name));
    if (!topic) created.push(topic = newTopic(all, name));
    ids.add(topic.id);
  }
  return { topicIds: [...ids], created };
}
