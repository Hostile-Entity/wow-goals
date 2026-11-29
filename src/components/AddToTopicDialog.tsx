import { FormEvent, useState } from "react";
import { AppData } from "../state/useAppData";
import { Topic } from "../types";
import { Dialog } from "./Dialog";
import { TopicChips } from "./TopicChips";
import { TopicNameInput } from "./TopicNameInput";
import { useAction } from "./useAction";

export function AddToTopicDialog({ app, recent, noteIds, close, onAdded }: {
  app: Pick<AppData, "topics" | "addNotesToTopic" | "busy">;
  /** Offer only these, on one line. Other topics can be added by name. */
  recent?: Topic[];
  noteIds: string[];
  close(): void;
  onAdded(): void;
}) {
  const [name, setName] = useState("");
  const action = useAction();
  const others = recent ? app.topics.filter((topic) => !recent.includes(topic)) : [];
  const add = (target: { id: string } | { name: string }) =>
    void action.run(() => app.addNotesToTopic(noteIds, target), onAdded);

  return (
    <Dialog
      title={`Add ${noteIds.length} note${noteIds.length === 1 ? "" : "s"} to a topic`}
      close={close}
      dirty={!!name.trim()}
      busy={action.pending || app.busy}
    >
      <p className="meta">Notes keep the topics they already have.</p>
      <TopicChips
        topics={recent ?? app.topics}
        oneLine={!!recent}
        disabled={action.pending}
        onPress={(id) => add({ id })}
      />
      <form
        className="row"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (name.trim()) add({ name });
        }}
      >
        <TopicNameInput value={name} others={others} onChange={setName} />
        <button disabled={!name.trim() || action.pending}>
          {others.length ? "Add" : "Create and add"}
        </button>
      </form>
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
    </Dialog>
  );
}
