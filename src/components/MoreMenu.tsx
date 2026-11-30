import { ReactNode } from "react";
import { formatDateTime } from "../state/dates";
import { BaseEntity, EntityType } from "../types";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

/** The same for every kind of item: its own actions, then its dates, then Delete. */
export function MoreMenu({ type, entity, disabled, hint, close, onDelete, children }: {
  type: EntityType;
  entity: BaseEntity;
  disabled: boolean;
  hint?: string;
  close(): void;
  onDelete(): void;
  children: ReactNode;
}) {
  return (
    <Dialog title="More" className="bottom-menu" close={close}>
      <div className="menu-actions">{children}</div>
      {hint && <p className="meta">{hint}</p>}
      <dl className="item-dates">
        <dt>Created</dt><dd>{formatDateTime(entity.createdAt)}</dd>
        <dt>Updated</dt><dd>{formatDateTime(entity.updatedAt)}</dd>
        {"postponedCount" in entity && (
          <><dt>Postponed</dt><dd>{String(entity.postponedCount)} time{entity.postponedCount === 1 ? "" : "s"}</dd></>
        )}
      </dl>
      <div className="menu-actions">
        <button className="danger" disabled={disabled} onClick={onDelete}>
          <Icon name="trash" />Delete {type}
        </button>
      </div>
    </Dialog>
  );
}
