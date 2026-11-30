import { Change, Records, StoreMap } from "../db";
import { event } from "./commands";

type UndoStore = "notes" | "tasks";
type CreatedStore = "completions" | "topics";
type Update = {
  [S in UndoStore]: { store: S; before: StoreMap[S]; after: StoreMap[S] };
}[UndoStore];
type Creation = { [S in CreatedStore]: { store: S; row: StoreMap[S] } }[CreatedStore];

/** Everything needed to reverse one action, and to prove nothing has changed since. */
export interface UndoAction {
  message: string;
  updates: Update[];
  created: Creation[];
}

export function captureUndo(
  message: string,
  before: Partial<Records<UndoStore>>,
  changes: Change[],
): UndoAction | null {
  const updates: Update[] = [];
  const created: Creation[] = [];
  for (const change of changes) {
    if (!("row" in change)) continue;
    if (change.store === "notes" || change.store === "tasks") {
      const row = before[change.store]?.find((item) => item.id === change.row.id);
      if (row) updates.push({ store: change.store, before: row, after: change.row } as Update);
    } else if (change.store === "completions" || change.store === "topics") {
      created.push({ store: change.store, row: change.row } as Creation);
    }
  }
  return updates.length ? { message, updates, created } : null;
}

// Compare whole records, not just timestamps: some changes, such as deleting a
// topic, deliberately leave a note's timestamp alone.
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function undoActionCommand(
  records: Records<UndoStore | CreatedStore>,
  action: UndoAction,
  day: string,
): Change<UndoStore | CreatedStore | "logs">[] {
  const find = (store: UndoStore | CreatedStore, id: string) =>
    (records[store] as { id: string }[]).find((row) => row.id === id);
  if (
    action.updates.some(({ store, after }) => !same(find(store, after.id), after)) ||
    action.created.some(({ store, row }) => store === "completions" && !same(find(store, row.id), row))
  )
    throw new Error("This was changed afterwards, so Undo was stopped to keep the newer changes.");

  const changes: Change<UndoStore | CreatedStore | "logs">[] = [];
  const completed = action.created.some(({ store }) => store === "completions");
  const restored = new Set(action.updates.map(({ after }) => after.id));
  for (const { store, before } of action.updates) {
    changes.push({ store, row: before } as Change<UndoStore>);
    changes.push(event(
      completed ? "undo-complete" : "undo",
      store === "tasks" ? "task" : "note",
      before.id,
      { occurredDay: day },
    ));
  }
  for (const { store, row } of action.created) {
    // Keep a new topic that was edited or given to another note.
    if (store === "topics" && (
      !same(find(store, row.id), row) ||
      records.notes.some((note) => !restored.has(note.id) && note.topicIds.includes(row.id))
    )) continue;
    changes.push({ store, deleteId: row.id });
  }
  return changes;
}
