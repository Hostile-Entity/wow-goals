import { ReactNode, useMemo } from "react";
import { AppData } from "../state/useAppData";
import { Task } from "../types";
import { isOpen, taskPriorities } from "../state/lifecycle";
import { formatDay } from "../state/dates";
import { useAction } from "../components/useAction";
import { Icon } from "../components/Icon";
import { ItemCard } from "../components/ItemCard";
import { Screen } from "../components/Screen";
import { ExpandableDescription } from "../components/ExpandableDescription";
import { TaskDeadline } from "../components/TaskDeadline";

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
    const open = isOpen(task);
    const hasDetails = showStatus || task.deadline || task.scheduledFor || task.projectId || task.goalId;

    return (
      <ItemCard
        key={task.id}
        type="task"
        entity={task}
        accessibleLabel={`${task.title}, ${priority.label.toLowerCase()} priority`}
        className={`task-priority-${priority.tone} ${open ? "" : "is-dimmed"}`}
        leading={open && (
          <button
            className="complete-task-btn"
            aria-label={`Complete ${task.title}`}
            disabled={action.pending}
            onClick={() => void action.run(() => app.completeTask(task.id))}
          >
            <span><Icon name="check" /></span>
          </button>
        )}
        title={task.title}
        actions={<button className="manage-btn" onClick={() => onManage(task)}><span>Edit</span></button>}
        details={hasDetails && (
          <>
            {task.deadline && <TaskDeadline day={task.deadline} logicalDay={logicalDay} open={open} />}
            {task.scheduledFor && <span>Planned for {formatDay(task.scheduledFor, logicalDay)}</span>}
            {task.projectId && <span>{projectName(task.projectId)}</span>}
            {task.goalId && <span>{goalById.get(task.goalId) ?? "Unknown goal"}</span>}
            {showStatus && <span>{statusLabel(task)}</span>}
          </>
        )}
      >
        {task.description && (
          <ExpandableDescription className="entity-description" previewLines={3}>
            {task.description}
          </ExpandableDescription>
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
    <Screen toolbar={
      <div className="section-head">
        {filterControl}
        <button onClick={onCreate}><Icon name="plus" />New task</button>
      </div>
    }>
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
      {app.filters.tasks === "actionable" ? (
        <div className="task-groups">
          <section aria-labelledby="tasks-now">
            <h3 id="tasks-now">Now <span>{groups.now.length}</span></h3>
            {list(groups.now, "Nothing needs attention now.")}
          </section>
          <section aria-labelledby="tasks-next">
            <h3 id="tasks-next">Next <span>{groups.next.length}</span></h3>
            {list(groups.next, "No tasks in Next.")}
          </section>
          <details className="task-someday">
            <summary className="section-toggle">
              Someday <span>{groups.someday.length}</span><Icon name="right" />
            </summary>
            {list(groups.someday, "No tasks in Someday.")}
          </details>
        </div>
      ) : list(app.filteredTasks, "No tasks in this view.")}
    </Screen>
  );
}
