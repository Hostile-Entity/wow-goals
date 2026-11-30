import { BaseEntity, EntityType, ItemStatus, Note, Task } from "../types";

export type FilterKey = "library" | "tasks" | "projects" | "goals";
// "actionable" is the Open view of Tasks: Now, Next and Someday.
export type StatusFilter = "all" | "actionable" | ItemStatus;
export const entityStores = {
  note: "notes",
  task: "tasks",
  project: "projects",
  goal: "goals",
} as const;
export const lifecycle: Record<EntityType, ItemStatus[]> = {
  note: ["inbox", "reference", "archived"],
  task: ["doing", "open", "someday", "done", "archived"],
  project: ["planned", "active", "done", "archived"],
  goal: ["active", "achieved", "archived"],
};
export const initialStatus: Record<EntityType, ItemStatus> = {
  note: "inbox",
  task: "open",
  project: "planned",
  goal: "active",
};
export const defaultFilters: Record<FilterKey, StatusFilter> = {
  library: "reference",
  tasks: "actionable",
  projects: "planned",
  goals: "active",
};
export function filterOptions(key: FilterKey): StatusFilter[] {
  if (key === "library") return ["reference", "archived", "all"];
  const type = (Object.keys(entityStores) as EntityType[]).find(
    (type) => entityStores[type] === key,
  )!;
  if (type === "task") return ["actionable", "done", "archived", "all"];
  return [...lifecycle[type], "all"];
}

export function savedStatusFilter(key: FilterKey, value: unknown): StatusFilter {
  const normalized = ["processed", "paused", "discarded"].includes(String(value))
    ? "archived"
    : value;
  return filterOptions(key).includes(normalized as StatusFilter)
    ? normalized as StatusFilter
    : defaultFilters[key];
}

export function statusLabel(status: ItemStatus): string {
  const labels: Record<ItemStatus, string> = {
    inbox: "Inbox", reference: "Library", processed: "Archived",
    open: "Next", doing: "Now", someday: "Someday", done: "Completed",
    planned: "Planned", active: "Active", paused: "Archived",
    achieved: "Completed", archived: "Archived", discarded: "Archived",
  };
  return labels[status];
}

export function filterLabel(key: FilterKey, value: StatusFilter): string {
  if (value === "all") return "All items";
  if (key === "library" && value === "reference") return "Active";
  return value === "actionable"
    ? key === "tasks" ? "Open" : statusLabel(defaultFilters[key] as ItemStatus)
    : statusLabel(value);
}
export function isOpen(item: Pick<BaseEntity, "status">): boolean {
  return ["inbox", "reference", "open", "doing", "someday", "planned", "active"].includes(
    item.status,
  );
}
export function matchesFilter(item: BaseEntity, filter: StatusFilter): boolean {
  return (
    filter === "all" ||
    (filter === "actionable" ? isOpen(item) : item.status === filter)
  );
}
export function getStatusBucket(
  item: Pick<BaseEntity, "status">,
): "active" | "in_progress" | "inactive" | "completed" | "discarded" {
  if (["archived", "discarded", "processed", "paused"].includes(item.status)) return "inactive";
  if (["done", "achieved"].includes(item.status))
    return "completed";
  if (["doing", "active"].includes(item.status)) return "in_progress";
  return "active";
}
const isPinned = (note: Note) => note.pinned && note.status !== "inbox";

const newestFirst = <T extends { id: string; createdAt: string }>(a: T, b: T) =>
  b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);

/** Pinned notes, then the newest, with archived notes last. Editing a note doesn't move it. */
export const sortNotes = (notes: Note[]): Note[] => [...notes].sort((a, b) =>
  Number(a.status === "archived") - Number(b.status === "archived") ||
  Number(isPinned(b)) - Number(isPinned(a)) || newestFirst(a, b));

export function sortItems<T extends BaseEntity>(
  items: T[],
  filter: StatusFilter,
): T[] {
  const rank = {
    in_progress: 0,
    active: 1,
    inactive: 3,
    completed: 2,
    discarded: 4,
  };
  return items
    .filter((item) => matchesFilter(item, filter))
    .sort(
      (a, b) =>
        rank[getStatusBucket(a)] - rank[getStatusBucket(b)] ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
}
export function sortTasks(
  tasks: Task[],
  filter: StatusFilter,
  day: string,
): Task[] {
  return tasks
    .filter((item) => matchesFilter(item, filter))
    .sort((a, b) => {
      const urgency = (t: Task) => (t.deadline && t.deadline <= day ? 0 : 1);
      return (
        Number(!isOpen(a)) - Number(!isOpen(b)) ||
        Number(a.status === "archived") - Number(b.status === "archived") ||
        urgency(a) - urgency(b) ||
        a.priority - b.priority ||
        (a.legacyPriority ?? a.priority) - (b.legacyPriority ?? b.priority) ||
        (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        a.id.localeCompare(b.id)
      );
    });
}
export const taskPriorities = [
  { value: 1, label: "High", tone: "high" },
  { value: 2, label: "Normal", tone: "normal" },
  { value: 3, label: "Low", tone: "low" },
  { value: 4, label: "Optional", tone: "optional" },
] as const;

/** Pass tasks in Now, Next, Someday order. */
export function nextTasksByProject(sortedOpenTasks: Task[]) {
  const next = new Map<string, Task>();
  for (const task of sortedOpenTasks)
    if (task.projectId && !next.has(task.projectId)) next.set(task.projectId, task);
  return next;
}

export function isUnfinished(item: Pick<BaseEntity, "status">): boolean {
  return isOpen(item);
}

/** The status changes offered under More. Open tasks change lists in their editor. */
export function statusActions(type: Exclude<EntityType, "note">, item: Pick<BaseEntity, "status">) {
  return lifecycle[type].filter((status) =>
    status !== item.status &&
    !(type === "task" && (status === "done" || (isOpen(item) && isOpen({ status })))) &&
    !(item.status === "archived" && ["done", "achieved"].includes(status)));
}

export function statusActionLabel(type: EntityType, current: ItemStatus, target: ItemStatus) {
  if (target === "archived") return "Archive";
  if (current === "archived") return `Unarchive to ${statusLabel(target)}`;
  if (target === "done" || target === "achieved") return `Complete ${type}`;
  if (current === "done" || current === "achieved") return `Reopen as ${statusLabel(target)}`;
  if (type === "task") return `Move to ${statusLabel(target)}`;
  return `Mark ${statusLabel(target)}`;
}
