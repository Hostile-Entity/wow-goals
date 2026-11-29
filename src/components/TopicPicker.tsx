import { useState } from "react";
import { Topic } from "../types";
import { cleanTopicName, topicKey } from "../state/topicNames";
import { TopicChips } from "./TopicChips";
import { TopicNameInput } from "./TopicNameInput";

export interface TopicChoice {
  topicIds: string[];
  newTopics: string[];
  /** A name that is typed but not added yet. Saving includes it. */
  typed: string;
}

/** Add the typed name, reusing a topic with the same name. */
export function addTypedTopic(choice: TopicChoice, topics: Topic[]): TopicChoice {
  const name = cleanTopicName(choice.typed);
  if (!name) return { ...choice, typed: "" };
  const existing = topics.find((topic) => topicKey(topic.name) === topicKey(name));
  if (existing)
    return { ...choice, typed: "", topicIds: [...new Set([...choice.topicIds, existing.id])] };
  const known = choice.newTopics.some((topic) => topicKey(topic) === topicKey(name));
  return { ...choice, typed: "", newTopics: known ? choice.newTopics : [...choice.newTopics, name] };
}

/** Nothing is saved until the note is, so canceling leaves no unused topics. */
export function TopicPicker({ topics, recent, value, onChange }: {
  topics: Topic[];
  /** Offer only these, on one line. Other topics can be added by name. */
  recent: Topic[];
  value: TopicChoice;
  onChange(value: TopicChoice): void;
}) {
  const add = () => onChange(addTypedTopic(value, topics));
  const [savedIds] = useState(value.topicIds);
  const others = topics.filter((topic) => !recent.includes(topic));
  const toggle = (id: string) => onChange({
    ...value,
    topicIds: value.topicIds.includes(id)
      ? value.topicIds.filter((topicId) => topicId !== id)
      : [...value.topicIds, id],
  });
  return (
    <fieldset className="editor-group topic-picker">
      <legend>Topics</legend>
      {value.newTopics.length > 0 && (
        <div className="topic-chips">
          {value.newTopics.map((name) => (
            <button
              key={name}
              type="button"
              className="active"
              aria-pressed="true"
              onClick={() => onChange({
                ...value, newTopics: value.newTopics.filter((topic) => topic !== name),
              })}
            >
              <span aria-hidden="true">✓ </span>{name}
            </button>
          ))}
        </div>
      )}
      {/* Show the note's other topics, and keep its saved ones here if they are turned off. */}
      <TopicChips
        topics={others.filter(({ id }) => value.topicIds.includes(id) || savedIds.includes(id))}
        selectedIds={value.topicIds}
        onPress={toggle}
      />
      <TopicChips
        topics={recent}
        oneLine
        selectedIds={value.topicIds}
        onPress={toggle}
      />
      <div className="row">
        <TopicNameInput
          value={value.typed}
          others={others}
          onChange={(typed) => onChange({ ...value, typed })}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault(); // Add the topic instead of saving the note.
            add();
          }}
        />
        <button type="button" disabled={!value.typed.trim()} onClick={add}>Add topic</button>
      </div>
    </fieldset>
  );
}
