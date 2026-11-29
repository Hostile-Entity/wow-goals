import { FormEvent, useRef, useState } from "react";
import { AppData } from "../state/useAppData";
import { Topic } from "../types";
import { nextTopicColor, topicColor } from "../state/topicColors";
import { Dialog } from "./Dialog";
import { TopicColorPicker } from "./TopicColorPicker";
import { useAction } from "./useAction";

/** Add a topic, or edit or delete an existing one. */
export function TopicDialog({ app, topic, close, onCreated }: {
  app: Pick<AppData, "topics" | "createTopic" | "updateTopic" | "deleteTopic" | "busy">;
  topic?: Topic;
  close(): void;
  onCreated(id: string): void;
}) {
  const [initial] = useState(() => ({
    name: topic?.name ?? "",
    color: topic ? topicColor(topic) : nextTopicColor(app.topics),
  }));
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState(initial.color);
  const nameRef = useRef<HTMLInputElement>(null);
  const action = useAction();

  function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    void action.run(async () => {
      if (topic)
        await app.updateTopic(topic.id, {
          ...(name !== initial.name ? { name } : {}),
          ...(color !== initial.color ? { color } : {}),
        });
      else onCreated(await app.createTopic(name, color));
    }, close);
  }

  return (
    <Dialog
      title={topic ? "Edit topic" : "New topic"}
      close={close}
      dirty={name !== initial.name || (!!topic && color !== initial.color)}
      busy={action.pending || app.busy}
      initialFocus={topic ? undefined : nameRef}
    >
      <form className="topic-form" onSubmit={save}>
        <label className="inline-select">
          <span className="field-label">Name</span>
          <input
            ref={nameRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            autoComplete="off"
          />
        </label>
        <TopicColorPicker value={color} onChange={setColor} />
        <button className="button-primary" disabled={!name.trim() || action.pending || app.busy}>
          {action.pending ? "Saving…" : "Save"}
        </button>
      </form>
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
      {topic && (
        <div className="actions">
          <button
            className="danger"
            disabled={action.pending || app.busy}
            onClick={() => void action.run(() => app.deleteTopic(topic.id), close)}
          >
            Delete topic
          </button>
        </div>
      )}
    </Dialog>
  );
}
