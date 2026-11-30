import { ReactNode } from "react";
import { BaseEntity, EntityType } from "../types";

/** One card per item. Tapping it does nothing: only its own controls work. */
export function ItemCard({
  type, entity, className = "", accessibleLabel, leading, title, actions, details, date, children,
}: {
  type: EntityType;
  entity: BaseEntity;
  className?: string;
  accessibleLabel?: string;
  /** A control before the title, such as a task's checkbox. */
  leading?: ReactNode;
  title: string;
  /** The button on the right. */
  actions: ReactNode;
  /** The last line, shared with the date. */
  details?: ReactNode;
  date?: ReactNode;
  children?: ReactNode;
}) {
  const kind = type === "note" ? "note" : "entity";
  return (
    <article
      id={`item-${type}-${entity.id}`}
      className={`card item-card ${kind}-card ${leading ? "has-leading" : ""} ${className}`}
      aria-label={accessibleLabel}
    >
      {leading}
      <div className={`item-card-main ${kind}-main`}>
        <div className={`title ${kind}-title`}>{title}</div>
        {children}
        {(details || date) && (
          <div className={`item-card-footer ${details ? "" : "is-date-only"}`}>
            {details && <div className="card-footer-left">{details}</div>}
            {date}
          </div>
        )}
      </div>
      <div className={`item-card-actions ${kind}-side`}>{actions}</div>
    </article>
  );
}
