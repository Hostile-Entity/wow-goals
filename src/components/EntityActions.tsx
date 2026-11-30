import { BaseEntity, EntityType, ItemStatus } from "../types";
import { AppData } from "../state/useAppData";
import { isOpen, lifecycle, statusActionLabel } from "../state/lifecycle";
import { useAction } from "./useAction";

/** Notes use NoteMoreMenu instead. */
export function EntityActions({
  type,
  entity,
  app,
  beforeAction,
}: {
  type: Exclude<EntityType, "note">;
  entity: BaseEntity;
  app: Pick<AppData, "setStatus" | "permanentDelete">;
  beforeAction?: () => boolean;
}) {
  const action = useAction();
  const run = (operation: () => Promise<unknown>) => {
    if (!beforeAction || beforeAction()) void action.run(operation);
  };
  // Open tasks move between Now, Next and Someday in the form.
  const statuses = lifecycle[type].filter(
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
              run(() => app.setStatus(type, entity.id, status))
            }
          >
            {statusActionLabel(type, entity.status, status)}
          </button>
        ))}
        <button
          className="danger"
          disabled={action.pending}
          onClick={() => run(() => app.permanentDelete(type, entity.id))}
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
