import { Topic } from "../types";
import { topicTone } from "../state/topicColors";

export function TopicChips({ topics, oneLine = false, selectedIds, disabled, onPress }: {
  topics: Topic[];
  /** Shorten long names instead of wrapping. */
  oneLine?: boolean;
  /** Pass this if topics can be turned on and off. */
  selectedIds?: string[];
  disabled?: boolean;
  onPress(id: string): void;
}) {
  if (!topics.length) return null;
  return (
    <div className={`topic-chips ${oneLine ? "is-one-line" : ""}`}>
      {topics.map((topic) => {
        const selected = selectedIds?.includes(topic.id);
        return (
          <button
            key={topic.id}
            type="button"
            className={`topic-chip ${topicTone(topic)} ${selected ? "active" : ""}`}
            title={oneLine ? topic.name : undefined}
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onPress(topic.id)}
          >
            {selected && <span className="topic-chip-check" aria-hidden="true">✓ </span>}
            <span className="topic-chip-name">{topic.name}</span>
          </button>
        );
      })}
    </div>
  );
}
