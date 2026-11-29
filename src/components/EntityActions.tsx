import { BaseEntity, EntityType, ItemStatus, Note } from "../types";
import { AppData } from "../state/useAppData";
import { unarchivedStatus } from "../state/topics";
import { isOpen, lifecycle, statusActionLabel } from "../state/lifecycle";
import { useAction } from "./useAction";

export function EntityActions({
  type,
  entity,
  app,
  beforeAction,
  onStatusChanged,
  onDeleted,
  revision,
}: {
  type: EntityType;
  entity: BaseEntity;
  app: Pick<
    AppData,
    "setStatus" | "archiveNote" | "unarchiveNote" | "setNotePinned" | "permanentDelete" | "completeRoutine" | "isRoutineCompletedToday"
  >;
  beforeAction?: () => boolean;
  onStatusChanged?: () => void;
  onDeleted?: () => void;
  /** Protects a note that was changed in another view. */
  revision?: string;
}) {
  const action = useAction();
  const run = (operation: () => Promise<unknown>, after?: () => void) => {
    if (!beforeAction || beforeAction()) void action.run(operation, after);
  };
  const note = type === "note" ? entity as Note : undefined;
  // Open tasks move between Now, Next and Someday in the form. Notes leave the
  // Inbox by getting a topic, and come back from the archive to where they belong.
  const statuses = note ? [] : lifecycle[type].filter(
    (status) =>
      status !== entity.status &&
      !(type === "task" && (status === "done" || (isOpen(entity) && isOpen({ status })))) &&
      !(entity.status === "archived" && ["done", "achieved"].includes(status)),
  );
  return (
    <>
      <div
        className="actions lifecycle-actions"
        aria-label={`${type} lifecycle`}
      >
        {statuses.map((status: ItemStatus) => (
          <button
            key={status}
            disabled={action.pending}
            onClick={() =>
              run(() => app.setStatus(type, entity.id, status, revision), onStatusChanged)
            }
          >
            {statusActionLabel(type, entity.status, status)}
          </button>
        ))}
        {note?.status === "reference" && (
          <button
            disabled={action.pending}
            onClick={() =>
              run(() => app.setNotePinned(note.id, !note.pinned, revision), onStatusChanged)
            }
          >
            {note.pinned ? "Unpin" : "Pin"}
          </button>
        )}
        {note && (
          <button
            disabled={action.pending}
            onClick={() => run(
              () => note.status === "archived"
                ? app.unarchiveNote(note.id, revision)
                : app.archiveNote(note.id, revision),
              onStatusChanged,
            )}
          >
            {note.status === "archived"
              ? statusActionLabel("note", "archived", unarchivedStatus(note)) : "Archive"}
          </button>
        )}
        {type === "routine" && entity.status === "enabled" && (
          <button
            disabled={action.pending}
            onClick={() => run(() => app.completeRoutine(entity.id))}
          >
            {app.isRoutineCompletedToday(entity.id) ? "Undo today's completion" : "Done today"}
          </button>
        )}
        <button
          className="danger"
          disabled={action.pending}
          onClick={() => run(() => app.permanentDelete(type, entity.id), onDeleted)}
        >
          Delete
        </button>
      </div>
      {action.error && (
        <p className="action-error" role="alert">
          {action.error}
        </p>
      )}
    </>
  );
}
