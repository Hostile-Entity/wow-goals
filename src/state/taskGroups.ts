import { Task } from "../types";

export type TaskGroup = "now" | "next" | "someday";
export type TaskGroups = Record<TaskGroup, Task[]>;

const reached = (date: string | undefined, day: string) => !!date && date <= day;

/** Dates only change where an open task appears, never its saved choice. */
export function taskGroup(
  task: Pick<Task, "status" | "deadline" | "scheduledFor">,
  day: string,
): TaskGroup {
  if (reached(task.deadline, day) || reached(task.scheduledFor, day)) return "now";
  if (task.status === "someday") return "someday";
  if (task.scheduledFor) return "next";
  return task.status === "doing" ? "now" : "next";
}

/** Keep the given order within each group. */
export function groupTasks(openTasks: Task[], day: string): TaskGroups {
  const groups: TaskGroups = { now: [], next: [], someday: [] };
  for (const task of openTasks) groups[taskGroup(task, day)].push(task);
  return groups;
}
