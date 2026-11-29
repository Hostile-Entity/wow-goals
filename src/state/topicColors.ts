import type { Topic, TopicColor } from "../types";

/** Saved by name, so each theme can use its own shade. See --topic-* in theme.css. */
export const topicColors: readonly TopicColor[] = [
  "blue", "orange", "green", "purple", "red", "teal", "yellow", "pink", "brown", "gray",
];

export const isTopicColor = (value: unknown): value is TopicColor =>
  topicColors.includes(value as TopicColor);

/** Topics saved before colors existed keep the same color, chosen from their ID. */
export function topicColor(topic: Pick<Topic, "id" | "color">): TopicColor {
  if (isTopicColor(topic.color)) return topic.color;
  let hash = 0;
  for (const char of topic.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return topicColors[hash % topicColors.length];
}

/** The least used color, so new topics are easy to tell apart. */
export function nextTopicColor(topics: Pick<Topic, "id" | "color">[]): TopicColor {
  const uses = new Map(topicColors.map((color) => [color, 0]));
  for (const topic of topics) {
    const color = topicColor(topic);
    uses.set(color, uses.get(color)! + 1);
  }
  return topicColors.reduce((best, color) => uses.get(color)! < uses.get(best)! ? color : best);
}

export const topicTone = (topic: Pick<Topic, "id" | "color">) =>
  `topic-tone topic-tone-${topicColor(topic)}`;
