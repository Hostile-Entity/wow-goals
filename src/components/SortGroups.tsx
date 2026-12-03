import { useState } from "react";
import { AppData } from "../state/useAppData";
import { SortGroup } from "../state/noteSuggestions";
import { needsSorting, SORT_BATCH } from "../state/noteSorting";
import { topicTone } from "../state/topicColors";
import { AddToTopicDialog } from "./AddToTopicDialog";
import { Dialog } from "./Dialog";
import { Icon, Ribbon } from "./Icon";
import { useAction } from "./useAction";

const OTHERS_SHOWN = 5;

/**
 * The first step of sorting: related notes, each group sorted with one tap.
 * It opens even when nothing is related, so it's clear the app looked.
 * Skipped and unrelated notes are sorted one at a time afterwards.
 */
export function SortGroups({ app, groups, next, close }: {
  app: AppData;
  groups: SortGroup[];
  /** Go on to sorting one note at a time. */
  next(): void;
  close(): void;
}) {
  const action = useAction();
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  // The group sorted last, which Undo can bring back.
  const [last, setLast] = useState<number | null>(null);
  const [choosing, setChoosing] = useState<number | null>(null);
  const noteById = new Map(app.state.notes.map((note) => [note.id, note]));
  const notesOf = (group: SortGroup) =>
    group.noteIds.filter(app.stillNeedsSorting).map((id) => noteById.get(id)!);
  const open = groups
    .map((group, index) => ({ group, index, notes: notesOf(group) }))
    .filter(({ index, notes }) => !hidden.has(index) && notes.length > 1);
  const hide = (index: number) => setHidden((current) => new Set(current).add(index));
  const sorted = (index: number) => { hide(index); setLast(index); };
  const add = (index: number, ids: string[], target: { id: string } | { name: string }) =>
    void action.run(() => app.addNotesToTopic(ids, target), () => sorted(index));
  const undo = () => void action.run(app.undoLastAction, () => {
    setHidden((current) => { const shown = new Set(current); shown.delete(last!); return shown; });
    setLast(null);
  });
  const waiting = app.activeNoteCount;
  // Everything else that waits, sorted one at a time next.
  const inGroups = new Set(open.flatMap(({ notes }) => notes.map((note) => note.id)));
  const others = app.state.notes
    .filter((note) => needsSorting(note) && !inGroups.has(note.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  return (
    <Dialog
      title="Related notes"
      className="sort-groups"
      close={close}
      busy={action.pending || app.busy}
      footer={
        <div className="editor-actions">
          <button type="button" className="button-primary" disabled={action.pending} onClick={waiting ? next : close}>
            {waiting ? `Next: one at a time (${Math.min(waiting, SORT_BATCH)})` : "Done"}
          </button>
        </div>
      }
    >
      <p className="meta">
        {groups.length
          ? "These notes look related. Pick a topic to sort a whole group, or skip it to sort its notes one at a time."
          : "No notes look related this time. They're sorted one at a time next."}
      </p>
      {last !== null && app.undoAction && (
        <div className="sort-groups-done">
          <p role="status">{app.undoAction.message}</p>
          <button className="undo-btn" disabled={action.pending} onClick={undo}>Undo</button>
        </div>
      )}
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
      {open.map(({ group, index, notes }, position) => (
        <section key={index} className="sort-group" aria-label={`Group ${position + 1}`}>
          <h4>{notes.length} related notes</h4>
          <ul>{notes.map((note) => <li key={note.id}>{note.title}</li>)}</ul>
          <div className="sort-group-topics">
            {group.topics.map((topic) => (
              <button
                key={topic.id}
                type="button"
                className={`topic-chip is-suggested ${topicTone(topic)}`}
                disabled={action.pending}
                onClick={() => add(index, notes.map((note) => note.id), { id: topic.id })}
              >
                <Ribbon />
                <span className="topic-chip-name">{topic.name}</span>
                <span className="topic-suggested">suggested</span>
              </button>
            ))}
            {group.newTopic && !group.topics.length && (
              <button
                type="button"
                className="topic-chip is-new"
                disabled={action.pending}
                onClick={() => add(index, notes.map((note) => note.id), { name: group.newTopic! })}
              >
                <Icon name="plus" />
                <span className="topic-chip-name">New topic “{group.newTopic}”</span>
              </button>
            )}
            <button type="button" disabled={action.pending} onClick={() => setChoosing(index)}>Other…</button>
            <button type="button" disabled={action.pending} onClick={() => hide(index)}>Skip</button>
          </div>
          {choosing === index && (
            <AddToTopicDialog
              app={app}
              recent={app.recentTopics}
              noteIds={notes.map((note) => note.id)}
              close={() => setChoosing(null)}
              onAdded={() => { setChoosing(null); sorted(index); }}
            />
          )}
        </section>
      ))}
      {groups.length > 0 && !open.length && <p className="meta">All groups are done.</p>}
      {others.length > 0 && (
        <section className="sort-group sort-others" aria-label="Not related">
          <h4>Not related · {others.length} note{others.length === 1 ? "" : "s"}</h4>
          <ul>{others.slice(0, OTHERS_SHOWN).map((note) => <li key={note.id}>{note.title}</li>)}</ul>
          {others.length > OTHERS_SHOWN && <p className="meta">and {others.length - OTHERS_SHOWN} more</p>}
        </section>
      )}
    </Dialog>
  );
}
