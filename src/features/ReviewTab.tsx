import { lazy, ReactNode, Suspense, useMemo, useState } from "react";
import { AppData, formatDueLabel } from "../state/useAppData";
import { EntityType, Task } from "../types";
import { formatWeekday } from "../state/dates";
import { LateTaskChoice, lateTaskChoices, nextMonday, reviewItems } from "../state/review";
import { Icon } from "../components/Icon";
import { LinkRow } from "../components/LinkRow";
import { TaskDeadline } from "../components/TaskDeadline";
import { useAction } from "../components/useAction";

const PastWeeks = lazy(() => import("./PastWeeks").then(({ PastWeeks }) => ({ default: PastWeeks })));

/** Long sections start short, so the review stays quick. */
function Section<T>({ title, items, children }: {
  title: string;
  items: T[];
  children(item: T): ReactNode;
}) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 5);
  return (
    <section className="review-section" aria-label={title}>
      <h3>{title} <span>{items.length}</span></h3>
      {shown.map(children)}
      {shown.length < items.length && (
        <button type="button" onClick={() => setAll(true)}>Show all {items.length}</button>
      )}
    </section>
  );
}

function Row({ id, title, onOpen, leading, actions, children }: {
  id: string;
  title: string;
  onOpen(): void;
  leading?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="card review-row" data-item={id}>
      {leading}
      <div className="review-row-text">
        <button type="button" className="browse-link title" onClick={onOpen}>{title}</button>
        {children}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

/** Everything here comes from current data, so there is nothing to fill in. */
export function ReviewTab({ app, onSort, onAddTask, onOpen }: {
  app: AppData;
  onSort(): void;
  onAddTask(link: Pick<Task, "projectId" | "goalId">): void;
  onOpen(type: EntityType, id: string): void;
}) {
  const { logicalDay, taskGroups, activeNoteCount } = app;
  const { projects, goals } = app.state;
  const action = useAction();
  const items = useMemo(
    () => reviewItems({ groups: taskGroups, projects, goals }, logicalDay),
    [taskGroups, projects, goals, logicalDay],
  );
  const choiceLabels: Record<LateTaskChoice, string> = {
    monday: formatWeekday(nextMonday(logicalDay)),
    someday: "Someday",
    archive: "Archive",
  };
  const clear = !activeNoteCount && !items.late.length && !items.projects.length &&
    items.goals.every(({ step }) => step);

  return (
    <div className="review-wrap">
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
      {clear && <p className="meta">Nothing needs attention.</p>}

      {activeNoteCount > 0 && (
        <section className="card review-row" aria-label="Inbox">
          <p className="review-row-text">
            {activeNoteCount} note{activeNoteCount === 1 ? "" : "s"} to sort
          </p>
          <button type="button" onClick={onSort}>Sort notes</button>
        </section>
      )}

      <Section title="Goals" items={items.goals}>
        {({ goal, step }) => {
          const metric = app.primaryMetric(goal);
          return (
            <Row
              key={goal.id}
              id={goal.id}
              title={goal.title}
              onOpen={() => onOpen("goal", goal.id)}
              actions={!step && (
                <button type="button" onClick={() => onAddTask({ goalId: goal.id })}>Add task</button>
              )}
            >
              <p className="meta">{metric.name}: {metric.current}/{metric.target}</p>
              {step ? <p className="meta">Next: {step}</p>
                : <p className="meta review-missing">No next step</p>}
            </Row>
          );
        }}
      </Section>

      <Section title="Projects to check" items={items.projects}>
        {({ project, overdue, stuck }) => (
          <Row
            key={project.id}
            id={project.id}
            title={project.title}
            onOpen={() => onOpen("project", project.id)}
            actions={stuck && (
              <button type="button" onClick={() => onAddTask({ projectId: project.id })}>Add task</button>
            )}
          >
            <p className="meta review-missing">
              {[
                overdue && project.deadline && formatDueLabel(project.deadline, logicalDay),
                stuck && "No next step",
              ].filter(Boolean).join(" · ")}
            </p>
          </Row>
        )}
      </Section>

      <Section title="Late tasks" items={items.late}>
        {(task) => {
          const choices = lateTaskChoices(task, logicalDay);
          return (
            <Row
              key={task.id}
              id={task.id}
              title={task.title}
              onOpen={() => onOpen("task", task.id)}
              leading={
                <button
                  className="complete-task-btn"
                  aria-label={`Complete ${task.title}`}
                  disabled={action.pending}
                  onClick={() => void action.run(() => app.completeTask(task.id))}
                >
                  <span><Icon name="check" /></span>
                </button>
              }
              actions={<>
                {!choices.includes("monday") && (
                  <button type="button" onClick={() => onOpen("task", task.id)}>Change date</button>
                )}
                {choices.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    disabled={action.pending}
                    onClick={() => void action.run(
                      () => app.resolveLateTask(task.id, choice, task.updatedAt),
                    )}
                  >
                    {choiceLabels[choice]}
                  </button>
                ))}
              </>}
            >
              <p className="meta">
                {task.deadline && <><TaskDeadline day={task.deadline} logicalDay={logicalDay} open />{" "}</>}
                {task.scheduledFor && `Planned for ${formatWeekday(task.scheduledFor)}`}
              </p>
            </Row>
          );
        }}
      </Section>

      <Section title="Next 7 days" items={items.upcoming}>
        {({ type, id, title, day, kind }) => (
          <LinkRow
            key={id}
            title={title}
            detail={`${kind} ${formatWeekday(day)}`}
            onOpen={() => onOpen(type, id)}
          />
        )}
      </Section>

      {app.reviewDue && (
        <button
          type="button"
          className="button-primary"
          disabled={action.pending}
          onClick={() => void action.run(app.finishReview, () => app.setTab("notes"))}
        >
          Finish review
        </button>
      )}

      <div>
        <button
          type="button"
          className="section-toggle"
          aria-expanded={app.showPastWeeks}
          onClick={() => app.setShowPastWeeks(!app.showPastWeeks)}
        >
          Past weeks <Icon name={app.showPastWeeks ? "down" : "right"} />
        </button>
        {app.showPastWeeks && (
          <Suspense fallback={<p className="meta" role="status">Loading past weeks…</p>}>
            {app.reviewReady ? (
              <PastWeeks
                logicalDay={logicalDay}
                dayStartHour={app.dayStartHour}
                projects={projects}
                completions={app.state.completions}
                reviews={app.state.reviews}
                logs={app.state.logs}
              />
            ) : <p className="meta" role="status">Loading past weeks…</p>}
          </Suspense>
        )}
      </div>
    </div>
  );
}
