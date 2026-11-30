import { deadlineTone } from "../state/dates";
import { formatDueLabel } from "../state/useAppData";

export function TaskDeadline({ day, logicalDay, open }: {
  day: string;
  logicalDay: string;
  /** Finished tasks don't need attention, so their deadlines stay plain. */
  open: boolean;
}) {
  const tone = open ? deadlineTone(day, logicalDay) : "later";
  return (
    <time dateTime={day} className={`task-deadline task-deadline-${tone}`}>
      {formatDueLabel(day, logicalDay)}
    </time>
  );
}
