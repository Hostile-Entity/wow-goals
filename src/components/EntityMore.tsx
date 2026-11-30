import { useState } from "react";
import { isOpen, statusActionLabel, statusActions } from "../state/lifecycle";
import { AppData } from "../state/useAppData";
import { BaseEntity, EntityType, ItemStatus } from "../types";
import { Icon, IconName } from "./Icon";
import { MoreMenu } from "./MoreMenu";
import { useAction } from "./useAction";

function statusIcon(current: ItemStatus, next: ItemStatus): IconName {
  if (next === "archived") return "archive";
  if (current === "archived") return "unarchive";
  return isOpen({ status: next }) ? "right" : "check";
}

/** The More button for tasks, projects and goals. Notes have their own actions. */
export function EntityMore({ type, entity, app, action, guard, revision, onStatusChanged }: {
  type: Exclude<EntityType, "note">;
  entity: BaseEntity;
  app: Pick<AppData, "setStatus" | "permanentDelete">;
  /** Shared, because errors appear in the dialog after the menu closes. */
  action: ReturnType<typeof useAction>;
  /** Asks before unsaved edits are ignored. */
  guard(): boolean;
  /** Protects an item that was changed in another view. */
  revision?: string;
  onStatusChanged?(status: ItemStatus): void;
}) {
  const [open, setOpen] = useState(false);
  function run(operation: () => Promise<unknown>, after?: () => void) {
    if (!guard()) return;
    setOpen(false);
    void action.run(operation, after);
  }
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>More</button>
      {open && (
        <MoreMenu
          type={type}
          entity={entity}
          disabled={action.pending}
          close={() => setOpen(false)}
          onDelete={() => run(() => app.permanentDelete(type, entity.id))}
        >
          {statusActions(type, entity).map((status) => (
            <button
              key={status}
              disabled={action.pending}
              onClick={() => run(
                () => app.setStatus(type, entity.id, status, revision),
                () => onStatusChanged?.(status),
              )}
            >
              <Icon name={statusIcon(entity.status, status)} />
              {statusActionLabel(type, entity.status, status)}
            </button>
          ))}
        </MoreMenu>
      )}
    </>
  );
}
