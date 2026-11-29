import { lazy, memo, Suspense, useEffect, useMemo, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { AppData } from "../state/useAppData";
import { topicTone } from "../state/topicColors";
import { Selection } from "../state/useSelection";
import { Note } from "../types";
import { ItemCard } from "./ItemCard";
import { ExpandableDescription } from "./ExpandableDescription";

function PlainNote({ text }: { text: string }) {
  return <div className="note-markdown"><p>{text}</p></div>;
}

// A missing optional asset must not take the note list or editing offline.
const NoteMarkdown = lazy(() => import("./NoteMarkdown").then(
  ({ NoteMarkdown }) => ({ default: NoteMarkdown }),
  () => ({ default: PlainNote }),
));

interface NoteCardProps {
  note: Note;
  status: string;
  /** Both are stable, so a change to one note doesn't redraw the others. */
  topicById: AppData["topicById"];
  topicId?: string;
  expanded: boolean;
  onExpandedChange(id: string, expanded: boolean): void;
  onManage(note: Note): void;
  /** Undefined unless notes are being selected. */
  selected?: boolean;
  onSelect?(id: string): void;
}

const NoteCard = memo(function NoteCard({
  note, status, topicById, topicId, expanded, onExpandedChange, onManage,
  selected, onSelect,
}: NoteCardProps) {
  const pinned = note.pinned && note.status === "reference";
  const details = [
    pinned && "Pinned",
    status,
    note.triagedTo && `Converted to ${note.triagedTo}`,
  ].filter(Boolean).join(" · ");
  const topics = note.topicIds.flatMap((id) => id === topicId ? [] : topicById.get(id) ?? []);

  return (
    <ItemCard
      type="note"
      entity={note}
      className={pinned ? "is-in-progress" : note.status === "archived" ? "is-dimmed" : ""}
      actions={selected !== undefined ? (
        <label className="select-item">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onSelect?.(note.id)}
            aria-label={`Select ${note.title}`}
          />
        </label>
      ) : (
        <button className="manage-btn" onClick={() => onManage(note)}>Edit</button>
      )}
    >
      <div className="title note-title">{note.title}</div>
      {note.description ? (
        <ExpandableDescription
          className="note-description"
          expanded={expanded}
          onExpandedChange={(open) => onExpandedChange(note.id, open)}
        >
          <Suspense fallback={<PlainNote text={note.description} />}>
            <NoteMarkdown text={note.description} />
          </Suspense>
        </ExpandableDescription>
      ) : null}
      {(details || topics.length > 0) && (
        <div className="card-footer-left">
          {details && <div className="tags note-status">{details}</div>}
          {topics.length > 0 && (
            <ul className="topic-labels" aria-label="Topics">
              {topics.map((topic) => (
                <li key={topic.id} className={`topic-label ${topicTone(topic)}`}>{topic.name}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </ItemCard>
  );
});

interface NotesListProps {
  app: Pick<
    AppData, "openNotes" | "setNoteOpen" | "showStatus" | "statusLabel" | "topicById"
  >;
  notes: Note[];
  emptyMessage: string;
  /** Adds a closed Archived section below the notes. */
  archived?: Note[];
  /** The topic whose page this is. Its name is not repeated on every card. */
  topicId?: string;
  onManage(note: Note): void;
  selection?: Selection;
  ensureVisibleItemId?: string | null;
}

export function NotesList({
  app, notes, emptyMessage, archived, topicId, onManage, selection,
  ensureVisibleItemId,
}: NotesListProps) {
  const [showArchived, setShowArchived] = useState(false);
  // One list for both sections, so positions stay right when either changes.
  const rows = useMemo<(Note | "archived")[]>(() => [
    ...notes,
    ...(archived?.length ? ["archived" as const, ...(showArchived ? archived : [])] : []),
  ], [notes, archived, showArchived]);
  const rowKey = (index: number) => {
    const row = rows[index];
    return typeof row === "object" ? row.id : row ?? index;
  };

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => document.querySelector(".main"),
    getItemKey: rowKey,
    estimateSize: () => 124,
    overscan: 8,
  });
  // Only make up for notes above the screen. Moving the list when a visible note
  // opens or closes would jump to unrelated notes.
  rowVirtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item, _delta, instance) =>
    item.end <= (instance.scrollOffset ?? 0);

  useEffect(() => {
    if (!ensureVisibleItemId?.startsWith("item-note-")) return;
    const index = rows.findIndex((row) =>
      typeof row === "object" && `item-note-${row.id}` === ensureVisibleItemId);
    if (index >= 0) rowVirtualizer.scrollToIndex(index, { align: "center" });
  }, [ensureVisibleItemId, rows, rowVirtualizer]);

  return (
    <div className="cards notes-virtual-wrap">
      {!notes.length && <p className="meta">{emptyMessage}</p>}
      <div style={{ height: rowVirtualizer.getTotalSize(), position: "relative" }}>
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const row = rows[virtualRow.index];
          if (!row) return null;
          return (
            <div
              key={virtualRow.key}
              ref={rowVirtualizer.measureElement}
              data-index={virtualRow.index}
              className="notes-virtual-row"
              // Not a transform: sticky buttons ignore those and would be misplaced.
              style={{ top: virtualRow.start }}
            >
              {row === "archived" ? (
                <button
                  className="section-toggle"
                  aria-expanded={showArchived}
                  onClick={() => setShowArchived((open) => !open)}
                >
                  Archived ({archived?.length})
                </button>
              ) : (
                <NoteCard
                  note={row}
                  status={app.showStatus ? app.statusLabel(row) : ""}
                  topicById={app.topicById}
                  topicId={topicId}
                  expanded={app.openNotes.has(row.id)}
                  onExpandedChange={app.setNoteOpen}
                  onManage={onManage}
                  selected={selection?.active ? selection.selected.has(row.id) : undefined}
                  onSelect={selection?.toggle}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
