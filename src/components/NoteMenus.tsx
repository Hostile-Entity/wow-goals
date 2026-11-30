import { EntityType, Note } from "../types";
import { formatDateTime } from "../state/dates";
import { statusActionLabel } from "../state/lifecycle";
import { unarchivedStatus } from "../state/topics";
import { Dialog } from "./Dialog";
import { Icon, IconName } from "./Icon";

// Both menus open from the bottom, above the note editor. Escape and tapping
// outside close only the menu, and focus returns to the button that opened it.

const targets: [Exclude<EntityType, "note">, string, IconName][] = [
  ["task", "Task", "tasks"],
  ["project", "Project", "projects"],
  ["goal", "Goal", "goal"],
];

export function TurnIntoMenu({ disabled, close, onChoose }: {
  disabled: boolean;
  close(): void;
  onChoose(type: Exclude<EntityType, "note">): void;
}) {
  return (
    <Dialog title="Turn this note into…" className="bottom-menu" close={close}>
      <p className="meta">The note moves to the archive.</p>
      <div className="menu-actions">
        {targets.map(([type, label, icon]) => (
          <button key={type} disabled={disabled} onClick={() => onChoose(type)}>
            <Icon name={icon} />{label}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

export function NoteMoreMenu({ note, disabled, close, onPin, onArchive, onDelete }: {
  note: Note;
  disabled: boolean;
  close(): void;
  onPin(pinned: boolean): void;
  onArchive(archived: boolean): void;
  onDelete(): void;
}) {
  const archived = note.status === "archived";
  return (
    <Dialog title="More" className="bottom-menu" close={close}>
      <div className="menu-actions">
        {note.status === "reference" && (
          <button disabled={disabled} onClick={() => onPin(!note.pinned)}>
            <Icon name="pin" />{note.pinned ? "Unpin" : "Pin"}
          </button>
        )}
        <button disabled={disabled} onClick={() => onArchive(!archived)}>
          <Icon name={archived ? "unarchive" : "archive"} />
          {archived ? statusActionLabel("note", "archived", unarchivedStatus(note)) : "Archive"}
        </button>
      </div>
      <p className="meta">Formatting: **bold**, *italic*, lists, [link](url), `code`</p>
      <dl className="note-dates">
        <dt>Created</dt><dd>{formatDateTime(note.createdAt)}</dd>
        <dt>Updated</dt><dd>{formatDateTime(note.updatedAt)}</dd>
      </dl>
      <div className="menu-actions">
        <button className="danger" disabled={disabled} onClick={onDelete}>
          <Icon name="trash" />Delete note
        </button>
      </div>
    </Dialog>
  );
}
