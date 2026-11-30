import { KeyboardEvent, useId } from "react";
import { Topic } from "../types";

/** Type a new topic, or one of the topics that has no button. */
export function TopicNameInput({ value, others, autoFocus, onChange, onKeyDown }: {
  value: string;
  others: Topic[];
  autoFocus?: boolean;
  onChange(value: string): void;
  onKeyDown?(event: KeyboardEvent<HTMLInputElement>): void;
}) {
  const listId = useId();
  const label = others.length ? "Other or new topic" : "New topic";
  return (
    <>
      <input
        aria-label={label}
        placeholder={label}
        autoFocus={autoFocus}
        value={value}
        list={others.length ? listId : undefined}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        autoComplete="off"
      />
      {others.length > 0 && (
        <datalist id={listId}>
          {others.map(({ id, name }) => <option key={id} value={name} />)}
        </datalist>
      )}
    </>
  );
}
