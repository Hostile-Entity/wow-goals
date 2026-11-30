import { addDays, startOfWeek } from "../db";
import { AppSettings, EntityType, Goal, Project, Task } from "../types";
import { isOpen, nextTasksByProject } from "./lifecycle";
import { projectTodos } from "./projectTodos";
import { TaskGroups } from "./taskGroups";

/** In the order used by Date.getDay(). */
export const weekdays = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;
export const DEFAULT_REVIEW_DAY = 0;

/** Only on the review day, until the review is done or the reminder is hidden. */
export function reviewReminderDue(
  { reviewDay = DEFAULT_REVIEW_DAY, reviewHandledOn }: Pick<AppSettings, "reviewDay" | "reviewHandledOn">,
  day: string,
): boolean {
  return new Date(`${day}T12:00:00`).getDay() === reviewDay && reviewHandledOn !== day;
}

const before = (date: string | undefined, day: string) => !!date && date < day;

/** Missed its deadline or its planned date. */
export function isLate(task: Pick<Task, "status" | "deadline" | "scheduledFor">, day: string) {
  return isOpen(task) && (before(task.deadline, day) || before(task.scheduledFor, day));
}

export const nextMonday = (day: string) => addDays(startOfWeek(day), 7);

export type LateTaskChoice = "monday" | "someday" | "archive";

/** These never change a deadline, so a task that missed one can only be archived. */
export function lateTaskChoices(task: Pick<Task, "deadline">, day: string): LateTaskChoice[] {
  return before(task.deadline, day) ? ["archive"] : ["monday", "someday", "archive"];
}

export function applyLateTaskChoice(task: Task, choice: LateTaskChoice, day: string): Task {
  if (!isLate(task, day) || !lateTaskChoices(task, day).includes(choice))
    throw new Error("This task changed in another view. Check it before trying again.");
  switch (choice) {
    case "monday": return {
      ...task,
      scheduledFor: nextMonday(day),
      lastPostponedAt: day,
      postponedCount: task.postponedCount + 1,
    };
    // A planned date would bring it straight back to Now.
    case "someday": return { ...task, status: "someday", scheduledFor: undefined };
    case "archive": return { ...task, status: "archived" };
  }
}

export interface UpcomingItem {
  type: Extract<EntityType, "task" | "project">;
  id: string;
  title: string;
  day: string;
  kind: "Due" | "Planned";
}

/** What the weekly review shows. It's always worked out from current data. */
export function reviewItems(
  { groups, projects, goals }: { groups: TaskGroups; projects: Project[]; goals: Goal[] },
  day: string,
) {
  // A Someday task isn't a next step.
  const current = [...groups.now, ...groups.next];
  const open = [...current, ...groups.someday];
  const openProjects = projects.filter(isOpen);
  const activeProjects = openProjects.filter((project) => project.status === "active");

  const nextTasks = nextTasksByProject(current);
  const nextTodos = new Map(activeProjects.map((project) => [
    project.id, projectTodos(project.description).find((todo) => !todo.checked)?.text,
  ]));
  const projectGoals = new Map(openProjects.map((project) => [project.id, project.goalId]));
  // A task's own goal comes before its project's.
  const taskGoal = (task: Task) =>
    task.goalId ?? (task.projectId ? projectGoals.get(task.projectId) : undefined);

  const last = addDays(day, 7);
  const isUpcoming = (date?: string): date is string => !!date && date > day && date <= last;
  const upcoming: UpcomingItem[] = [];
  for (const { id, title, deadline, scheduledFor } of open.filter((task) => !isLate(task, day))) {
    const due = isUpcoming(deadline) ? deadline : undefined;
    const planned = isUpcoming(scheduledFor) ? scheduledFor : undefined;
    if (due && (!planned || due <= planned))
      upcoming.push({ type: "task", id, title, day: due, kind: "Due" });
    else if (planned)
      upcoming.push({ type: "task", id, title, day: planned, kind: "Planned" });
  }
  for (const { id, title, deadline } of openProjects)
    if (isUpcoming(deadline))
      upcoming.push({ type: "project", id, title, day: deadline, kind: "Due" });

  return {
    late: open.filter((task) => isLate(task, day)),
    goals: goals.filter(isOpen).map((goal) => ({
      goal,
      step: current.find((task) => taskGoal(task) === goal.id)?.title ??
        activeProjects.filter((project) => project.goalId === goal.id)
          .map((project) => nextTodos.get(project.id)).find(Boolean),
    })),
    projects: openProjects.map((project) => ({
      project,
      overdue: before(project.deadline, day),
      stuck: project.status === "active" &&
        !nextTasks.has(project.id) && !nextTodos.get(project.id),
    })).filter(({ overdue, stuck }) => overdue || stuck),
    upcoming: upcoming.sort((a, b) => a.day.localeCompare(b.day)),
  };
}
