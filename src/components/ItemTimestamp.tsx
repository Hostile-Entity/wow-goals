import { itemDate } from "../state/dates";
import { BaseEntity } from "../types";

export function ItemTimestamp({ entity, logicalDay, dayStartHour }: {
  entity: BaseEntity;
  logicalDay: string;
  dayStartHour: number;
}) {
  const { at, edited, label } = itemDate(entity, logicalDay, dayStartHour);
  return (
    <div className="item-timestamp">
      {edited && "Edited "}<time dateTime={at}>{label}</time>
    </div>
  );
}
