import { Note, Topic } from "../types";
import { needsSorting } from "./noteSorting";
import { topicKey } from "./topicNames";

/**
 * Suggests topics and groups for notes that need sorting, by comparing their
 * words. Common words count less and rare ones more (TF-IDF), so two notes are
 * alike when they share the words that matter. Runs on the device and keeps nothing.
 */

/** Scores go from 0 (nothing shared) to 1 (the same words). */
export const TOPIC_CUTOFF = 0.15;
export const GROUP_CUTOFF = 0.2;
/** Notes written this close together count as a little more alike. */
export const SAME_TIME_MS = 10 * 60_000;
const TIME_BOOST = 0.15;
/** Time only helps notes that already share something. */
const TIME_NEEDS = 0.05;

type Vector = Map<string, number>;
type Word = { key: string; text: string; named: boolean };

const STOP_WORDS = new Set((
  "a an and are as at be but by for from has have i if in into is it its me my no not of on or our so " +
  "that the their them then there these this to too up was we were what when which will with you your about after " +
  "again all also any before can could did do does get got just more most need new now off one only other out over " +
  "some still than try very want way should would" +
  // Words that say what kind of note it is, not what it's about.
  " note notes idea ideas plan plans list lists thing things stuff todo misc random thought thoughts" +
  // Dates say when, not what about.
  " today tomorrow yesterday tonight morning evening week weekend month year monday tuesday wednesday" +
  " thursday friday saturday sunday january february march april june july august september october" +
  " november december"
).split(" "));

/**
 * "tomatoes" and "tomato", "recipes" and "recipe", "planning" and "plan" match.
 * Short words are left alone.
 */
function stem(word: string) {
  if (word.length <= 4) return word;
  if (/ies$/.test(word)) return word.slice(0, -3) + "y";
  if (/(s|x|z|ch|sh|o)es$/.test(word)) return word.slice(0, -2);
  if (/[^su]s$/.test(word)) return word.slice(0, -1);
  const base = word.replace(/(ing|ed)$/, "");
  if (base === word || base.length < 3) return word;
  // "planning" → "plan", but "falling" → "fall".
  return /([^aeiouls])\1$/.test(base) ? base.slice(0, -1) : base;
}

/** Main words in any language. A capital letter after the first word marks a name, like Lisbon. */
function wordsOf(text: string): Word[] {
  return (text.match(/[\p{L}\p{N}]+/gu) ?? []).flatMap((text, index) => {
    const lower = text.toLowerCase();
    if (lower.length < 3 || STOP_WORDS.has(lower) || /^\d+$/.test(lower)) return [];
    return [{ key: stem(lower), text, named: index > 0 && /^\p{Lu}/u.test(text) }];
  });
}

/** Title words count double. */
function wordCounts(title: string, description = "") {
  const counts = new Map<string, number>();
  for (const { key } of wordsOf(title)) counts.set(key, (counts.get(key) ?? 0) + 2);
  for (const { key } of wordsOf(description)) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

const scaled = (vector: Vector): Vector => {
  const length = Math.hypot(...vector.values()) || 1;
  return new Map([...vector].map(([key, value]) => [key, value / length]));
};
function addTo(sum: Vector, vector: Vector) {
  for (const [key, value] of vector) sum.set(key, (sum.get(key) ?? 0) + value);
  return sum;
}
function similarity(a: Vector, b: Vector) {
  let sum = 0;
  for (const [key, value] of a) sum += value * (b.get(key) ?? 0);
  return sum;
}

export interface SortGroup {
  noteIds: string[];
  /** One, or two when both fit about as well. Empty when no topic fits. */
  topics: Topic[];
  /** A name for a new topic, from the words the notes share, when no topic fits. */
  newTopic?: string;
}

export function noteSuggestions(notes: Note[], topics: Topic[]) {
  const counts = new Map(notes.map((note) => [note.id, wordCounts(note.title, note.description)]));
  const nameCounts = new Map(topics.map((topic) => [topic.id, wordCounts(topic.name)]));
  const documents = [...counts.values(), ...nameCounts.values()];
  const seen = new Map<string, number>();
  for (const words of documents) for (const key of words.keys()) seen.set(key, (seen.get(key) ?? 0) + 1);
  const weigh = (words: Map<string, number>) => scaled(new Map([...words].map(([key, count]) =>
    [key, (1 + Math.log(count)) * Math.sqrt(Math.log((documents.length + 1) / ((seen.get(key) ?? 0) + 1)) + 1)])));

  const vectors = new Map([...counts].map(([id, words]) => [id, weigh(words)]));
  const profiles = topics.map((topic) => {
    const profile = weigh(nameCounts.get(topic.id)!);
    for (const note of notes)
      if (note.topicIds.includes(topic.id)) addTo(profile, vectors.get(note.id)!);
    return { topic, vector: scaled(profile) };
  });

  /** For a group, a topic must also share words with at least half its notes, so one stray word can't decide. */
  function topicsFor(vector: Vector, group: Vector[] = []): Topic[] {
    const fits = (profile: Vector) =>
      group.filter((note) => similarity(note, profile) > 0).length * 2 >= group.length;
    const [first, second] = profiles
      .filter(({ vector: profile }) => fits(profile))
      .map(({ topic, vector: profile }) => ({ topic, score: similarity(vector, profile) }))
      .sort((a, b) => b.score - a.score);
    if (!first || first.score < TOPIC_CUTOFF) return [];
    return second && second.score >= TOPIC_CUTOFF && second.score >= first.score * 0.8
      ? [first.topic, second.topic]
      : [first.topic];
  }

  function groups(): SortGroup[] {
    const waiting = notes.filter(needsSorting)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    const time = (note: Note) => Date.parse(note.createdAt);
    // Each group starts from one word that several notes share, the most widely
    // shared first. A word can't chain unrelated notes together this way.
    const free = new Set(waiting);
    const cores: { key: string; notes: Note[] }[] = [];
    const named = new Set(waiting.flatMap((note) =>
      wordsOf(`${note.title} ${note.description}`).filter((word) => word.named).map((word) => word.key)));
    for (;;) {
      const byWord = new Map<string, Note[]>();
      for (const note of free)
        for (const key of vectors.get(note.id)!.keys()) byWord.set(key, [...byWord.get(key) ?? [], note]);
      const [best] = [...byWord].filter(([, shared]) => shared.length > 1).sort(([a, x], [b, y]) =>
        y.length - x.length || Number(named.has(b)) - Number(named.has(a)) ||
        (seen.get(a) ?? 0) - (seen.get(b) ?? 0) || a.localeCompare(b));
      if (!best) break;
      const [key, shared] = best;
      cores.push({ key, notes: shared });
      for (const note of shared) free.delete(note);
    }
    // A note left over joins the group it shares words with the most: with at
    // least half its notes, or closely enough overall. Groups don't grow from
    // notes that joined, so they can't drift away from their word.
    const members = cores.map((core) => ({
      ...core,
      centre: scaled(core.notes.reduce((sum, note) => addTo(sum, vectors.get(note.id)!), new Map())),
      notes: [...core.notes],
    }));
    for (const note of free) {
      const words = vectors.get(note.id)!;
      const fits = members.map((group, index) => {
        const sharing = cores[index].notes.filter((other) =>
          [...words.keys()].some((key) => vectors.get(other.id)!.has(key))).length;
        const close = cores[index].notes.some((other) => Math.abs(time(note) - time(other)) <= SAME_TIME_MS);
        const score = similarity(words, group.centre);
        return {
          group,
          sharing,
          fits: sharing * 2 >= cores[index].notes.length ||
            (score > TIME_NEEDS && close ? score + TIME_BOOST : score) >= GROUP_CUTOFF,
        };
      }).filter((fit) => fit.fits).sort((a, b) => b.sharing - a.sharing);
      fits[0]?.group.notes.push(note);
    }
    const order = new Map(waiting.map((note, index) => [note, index]));

    return members.map(({ key, notes: group }) => {
      group.sort((a, b) => order.get(a)! - order.get(b)!);
      const centre = scaled(group.reduce((sum, note) => addTo(sum, vectors.get(note.id)!), new Map()));
      const noteIds = group.map((note) => note.id);
      const suggested = topicsFor(centre, group.map((note) => vectors.get(note.id)!));
      if (suggested.length) return { noteIds, topics: suggested };
      const name = sharedName(group, centre, key);
      const existing = name && topics.find((topic) => topicKey(topic.name) === topicKey(name));
      return existing ? { noteIds, topics: [existing] }
        : { noteIds, topics: [], ...(name ? { newTopic: name } : {}) };
    });
  }

  return {
    /** Topics that fit a note, best first. */
    topicsFor: (noteId: string) => {
      const vector = vectors.get(noteId);
      return vector ? topicsFor(vector) : [];
    },
    groups,
  };
}

/**
 * The word the group was made from, or else the word most of the notes share:
 * names like Lisbon first, then the strongest. Written as it appears in the notes, starting with a capital.
 */
function sharedName(group: Note[], centre: Vector, key: string): string | undefined {
  const found = new Map<string, { notes: Set<string>; named: boolean; texts: string[] }>();
  for (const note of group)
    for (const word of wordsOf(`${note.title} ${note.description}`)) {
      const entry = found.get(word.key) ?? { notes: new Set(), named: false, texts: [] };
      entry.notes.add(note.id);
      entry.named ||= word.named;
      entry.texts.push(word.text);
      found.set(word.key, entry);
    }
  const [best] = [...found]
    .filter(([, entry]) => entry.notes.size > 1)
    .sort(([a, x], [b, y]) =>
      Number(b === key) - Number(a === key) || y.notes.size - x.notes.size || Number(y.named) - Number(x.named) ||
      (centre.get(b) ?? 0) - (centre.get(a) ?? 0) || a.localeCompare(b));
  if (!best) return undefined;
  const [, { texts, named }] = best;
  const text = named
    ? texts.find((word) => /^\p{Lu}/u.test(word))!
    : texts.reduce((short, word) => (word.length < short.length ? word : short)).toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
