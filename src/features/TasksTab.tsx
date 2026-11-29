import { ReactNode, useMemo } from "react";
import { AppData } from "../state/useAppData";
import { Task } from "../types";
import { isOpen, taskPriorities } from "../state/lifecycle";
import { taskGroup } from "../state/taskGroups";
import { useAction } from "../components/useAction";
import { ItemCard } from "../components/ItemCard";
import { ExpandableDescription } from "../components/ExpandableDescription";
import { TaskDeadline } from "../components/TaskDeadline";
import { TodayRoutines } from "../components/TodayRoutines";

interface TasksTabProps {
  app: AppData;
  onCreate(): void;
  onManage(task: Task): void;
  filterControl: ReactNode;
}

export function TasksTab({ app, onCreate, onManage, filterControl }: TasksTabProps) {
  const { logicalDay, showStatus, statusLabel, taskGroups: groups } = app;
  const { goals, projects } = app.state;
  const action = useAction();
  const goalById = useMemo(
    () => new Map(goals.map((goal) => [goal.id, goal.title])),
    [goals],
  );
  const projectById = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
    [projects],
  );

  function projectName(id: string) {
    const project = projectById.get(id);
    if (!project) return "Unknown project";
    return isOpen(project)
      ? project.title
      : `${project.title} (project ${statusLabel(project).toLowerCase()})`;
  }

  function card(task: Task) {
    const priority = taskPriorities.find(({ value }) => value === task.priority) ?? taskPriorities[1];
    const details = [
      task.scheduledFor && `Planned for ${task.scheduledFor}`,
      task.projectId && projectName(task.projectId),
      task.goalId && (goalById.get(task.goalId) ?? "Unknown goal"),
    ].filter(Boolean).join(" · ");
    const cardToneClass = !isOpen(task)
      ? "is-dimmed"
      : taskGroup(task, logicalDay) === "now" ? "is-in-progress" : "";

    return (
      <ItemCard
        key={task.id}
        type="task"
        entity={task}
        accessibleLabel={`${task.title}, ${priority.label.toLowerCase()} priority`}
        className={`task-priority-${priority.tone} ${cardToneClass}`}
        actions={
          <>
            <button className="manage-btn" onClick={() => onManage(task)}>
              Edit
            </button>
            {isOpen(task) &&
              <button className="complete-task-btn" aria-label={`Complete ${task.title}`} disabled={action.pending}
                onClick={() => void action.run(() => app.completeTask(task.id))}>Done</button>}
          </>
        }
      >
        <div className="title entity-title">{task.title}</div>
        {task.description && (
          <ExpandableDescription className="entity-description" previewLines={3}>
            {task.description}
          </ExpandableDescription>
        )}
        {(showStatus || details || task.deadline) && (
          <div className="card-footer-left">
            {showStatus && (
              <div className="tags entity-status entity-footer-meta">
                {statusLabel(task)}
              </div>
            )}
            {details && <div className="tags entity-summary entity-footer-meta">{details}</div>}
            {task.deadline && <TaskDeadline day={task.deadline} logicalDay={logicalDay} />}
          </div>
        )}
      </ItemCard>
    );
  }

  const list = (tasks: Task[], empty: string) => (
    <div className="cards task-list">
      {tasks.map(card)}
      {!tasks.length && <p className="meta">{empty}</p>}
    </div>
  );

  return (
    <section>
      <div className="section-head sticky-head">
        <button onClick={onCreate}>+ Task</button>
        {filterControl}
      </div>
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
      {app.filters.tasks === "actionable" ? (
        <div className="task-groups">
          <TodayRoutines app={app} />
          <section aria-labelledby="tasks-now">
            <h3 id="tasks-now">Now ({groups.now.length})</h3>
            {list(groups.now, "Nothing needs attention now.")}
          </section>
          <section aria-labelledby="tasks-next">
            <h3 id="tasks-next">Next ({groups.next.length})</h3>
            {list(groups.next, "No tasks in Next.")}
          </section>
          <details className="task-someday">
            <summary className="section-toggle">Someday ({groups.someday.length})</summary>
            {list(groups.someday, "No tasks in Someday.")}
          </details>
        </div>
      ) : list(app.filteredTasks, "No tasks in this view.")}
    </section>
  );
}
