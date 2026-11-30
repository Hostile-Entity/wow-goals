import { Topic } from "../types";
import { topicTone } from "../state/topicColors";
import { Ribbon } from "./Icon";

export function TopicChips({ topics, oneLine = false, disabled, onPress }: {
  topics: Topic[];
  /** Shorten long names instead of wrapping. */
  oneLine?: boolean;
  disabled?: boolean;
  onPress(id: string): void;
}) {
  if (!topics.length) return null;
  return (
    <div className={`topic-chips ${oneLine ? "is-one-line" : ""}`}>
      {topics.map((topic) => (
        <button
          key={topic.id}
          type="button"
          className={`topic-chip ${topicTone(topic)}`}
          title={oneLine ? topic.name : undefined}
          disabled={disabled}
          onClick={() => onPress(topic.id)}
        >
          <Ribbon />
          <span className="topic-chip-name">{topic.name}</span>
        </button>
      ))}
    </div>
  );
}
