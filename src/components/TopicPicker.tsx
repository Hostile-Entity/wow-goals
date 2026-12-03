import { useEffect, useId, useRef, useState } from "react";
import { Topic } from "../types";
import { cleanTopicName, topicKey } from "../state/topicNames";
import { topicTone } from "../state/topicColors";
import { Icon, Ribbon } from "./Icon";
import { TopicNameInput } from "./TopicNameInput";
import { useScrollEdges } from "./useScrollEdges";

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

function TopicButton({ name, tone = "", selected, suggested = false, onPress }: {
  name: string;
  tone?: string;
  selected: boolean;
  suggested?: boolean;
  onPress(): void;
}) {
  return (
    <button
      type="button"
      className={`topic-choice ${tone} ${suggested ? "is-suggested" : ""}`}
      aria-pressed={selected}
      data-topic={topicKey(name)}
      onClick={onPress}
    >
      <Ribbon />
      {selected && <Icon name="check" />}
      <span className="topic-choice-name">{name}</span>
      {suggested && <span className="topic-suggested">suggested</span>}
    </button>
  );
}

/**
 * One line of topics that scrolls sideways. Nothing is saved until the note is,
 * so canceling leaves no unused topics.
 */
export function TopicPicker({ topics, recent, suggested = [], value, disabled, onChange }: {
  topics: Topic[];
  /** Offer only these. Other topics can be added by name. */
  recent: Topic[];
  /** Shown first and marked, but not selected. */
  suggested?: Topic[];
  value: TopicChoice;
  disabled: boolean;
  onChange(value: TopicChoice): void;
}) {
  const inputId = useId();
  const lineRef = useRef<HTMLDivElement>(null);
  const [typing, setTyping] = useState(false);
  const [added, setAdded] = useState<{ key: string } | null>(null);
  useScrollEdges(lineRef);
  // The note's own topics come first, where they can be seen. They stay there
  // when turned off, and topics turned on now don't move either.
  const [savedIds] = useState(value.topicIds);
  const others = topics.filter((topic) => !recent.includes(topic));
  const isSaved = ({ id }: Topic) => savedIds.includes(id);
  const [firstSuggested] = useState(suggested);
  const isSuggested = ({ id }: Topic) => firstSuggested.some((topic) => topic.id === id);
  const shown = [
    ...topics.filter(isSuggested),
    ...[
      ...others.filter(isSaved),
      ...others.filter((topic) => !isSaved(topic) && value.topicIds.includes(topic.id)),
      ...recent.filter(isSaved),
      ...recent.filter((topic) => !isSaved(topic)),
    ].filter((topic) => !isSuggested(topic)),
  ];

  // Show where a typed topic went.
  useEffect(() => {
    if (!added) return;
    [...lineRef.current?.querySelectorAll<HTMLElement>("[data-topic]") ?? []]
      .find((button) => button.dataset.topic === added.key)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [added]);

  function add() {
    const key = topicKey(cleanTopicName(value.typed));
    if (!key) return;
    onChange(addTypedTopic(value, topics));
    setAdded({ key });
  }
  const toggle = (id: string) => onChange({
    ...value,
    topicIds: value.topicIds.includes(id)
      ? value.topicIds.filter((topicId) => topicId !== id)
      : [...value.topicIds, id],
  });

  return (
    <fieldset className="topic-picker" disabled={disabled}>
      <legend className="visually-hidden">Topics</legend>
      <div className="topic-line" ref={lineRef}>
        {value.newTopics.map((name) => (
          <TopicButton
            key={name}
            name={name}
            selected
            onPress={() => onChange({
              ...value, newTopics: value.newTopics.filter((topic) => topic !== name),
            })}
          />
        ))}
        {shown.map((topic) => (
          <TopicButton
            key={topic.id}
            name={topic.name}
            tone={topicTone(topic)}
            selected={value.topicIds.includes(topic.id)}
            suggested={isSuggested(topic)}
            onPress={() => toggle(topic.id)}
          />
        ))}
        <button
          type="button"
          className="topic-choice topic-other"
          aria-expanded={typing}
          aria-controls={inputId}
          onClick={() => {
            // Saving includes a typed topic, so show it instead of hiding it.
            if (typing) add();
            setTyping(!typing);
          }}
        >
          <Icon name="plus" />Other
        </button>
      </div>
      <div className="topic-entry" id={inputId} hidden={!typing}>
        {typing && (
          <>
            <TopicNameInput
              autoFocus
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
          </>
        )}
      </div>
    </fieldset>
  );
}
