import { FormEvent, ReactNode, useId, useRef, useState } from "react";
import {
  AppData,
  GoalDraft,
  ProjectDraft,
  TaskDraft,
} from "../state/useAppData";
import { EntityType, Goal, ItemStatus, Project, Task } from "../types";
import { CopyRow, itemText } from "./CopyRow";
import { Dialog } from "./Dialog";
import { ChoiceRow } from "./ChoiceRow";
import { EntityMore } from "./EntityMore";
import { GoalMetricFields } from "./GoalMetricFields";
import { Icon } from "./Icon";
import { TitleField } from "./TitleField";
import { useAction } from "./useAction";
import { uid } from "../db";
import { ConversionContext, ConversionNotice } from "./ConversionNotice";
import { isOpen, statusLabel, taskPriorities } from "../state/lifecycle";
import { taskGroup } from "../state/taskGroups";

interface Props {
  mode: "create" | "edit";
  /** Notes have their own editor. */
  type: Exclude<EntityType, "note">;
  entity?: Task | Project | Goal;
  /** Starts a new task from a note, or for a project or goal. */
  initialTask?: Pick<Partial<Task>, "title" | "sourceNoteId" | "projectId" | "goalId">;
  goals: AppData["linkableGoals"];
  projects: AppData["linkableProjects"];
  app: AppData;
  onSaveTask(input: TaskDraft, revision?: string): Promise<void>;
  onSaveProject(input: ProjectDraft, revision?: string): Promise<void>;
  onSaveGoal(input: GoalDraft, revision?: string): Promise<void>;
  onOpen(type: EntityType, id: string): void;
  conversion?: ConversionContext;
  close(): void;
}

const placeOptions = (["doing", "open", "someday"] as const)
  .map((value) => ({ value: value as ItemStatus, label: statusLabel(value) }));
const priorityOptions = taskPriorities.map(({ value, label, tone }) => ({
  value: value as number, label, className: `task-priority-${tone}`,
}));

function SelectField({ label, value, onChange, children }: {
  label: string;
  value: string;
  onChange(value: string): void;
  children: ReactNode;
}) {
  return (
    <label className="inline-select">
      <span className="field-label">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">None</option>
        {children}
      </select>
    </label>
  );
}

function DateField({ label, value, onChange }: {
  label: string;
  value: string;
  onChange(value: string): void;
}) {
  return (
    <label className="inline-select">
      <span className="field-label">{label}</span>
      <input type="date" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

export function EntityEditorModal({
  mode,
  type,
  entity,
  initialTask,
  goals,
  projects,
  app,
  onSaveTask,
  onSaveProject,
  onSaveGoal,
  onOpen,
  conversion,
  close,
}: Props) {
  const task = entity as Task | undefined;
  const goal = entity as Goal | undefined;
  const [title, setTitle] = useState(entity?.title ?? initialTask?.title ?? "");
  const [revision, setRevision] = useState(entity?.updatedAt);
  const [description, setDescription] = useState(entity?.description ?? "");
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const formId = useId();
  const todosId = useId();
  const [summary, setSummary] = useState(
    (entity as Project | undefined)?.summary ?? "",
  );
  const [deadline, setDeadline] = useState(task?.deadline ?? "");
  const [scheduledFor, setScheduledFor] = useState(task?.scheduledFor ?? "");
  const [goalId, setGoalId] = useState(task?.goalId ?? initialTask?.goalId ?? "");
  const [projectId, setProjectId] = useState(task?.projectId ?? initialTask?.projectId ?? "");
  const [priority, setPriority] = useState(task?.priority ?? 2);
  // Follows the saved list until another one is chosen here.
  const [chosenPlace, setChosenPlace] = useState<ItemStatus | null>(null);
  const savedPlace = entity?.status ?? "open";
  const place = chosenPlace ?? savedPlace;
  const [status, setStatus] = useState("");
  const canPlace = type === "task" && (!entity || isOpen(entity));
  const shownIn = taskGroup({ status: place, deadline, scheduledFor }, app.logicalDay);
  const [metrics, setMetrics] = useState(
    type === "goal"
      ? (goal?.metrics ?? [
          { id: uid("metric"), name: "Progress", current: 0, target: 10 },
        ])
      : [],
  );
  const [primary, setPrimary] = useState(
    goal?.primaryMetricId ?? metrics[0]?.id ?? "",
  );
  const [initial] = useState(() =>
    JSON.stringify({
      title,
      description,
      summary,
      deadline,
      scheduledFor,
      goalId,
      projectId,
      priority,
      placeChanged: place !== savedPlace,
      metrics,
      primary,
    }),
  );
  const dirty =
    JSON.stringify({
      title,
      description,
      summary,
      deadline,
      scheduledFor,
      goalId,
      projectId,
      priority,
      placeChanged: place !== savedPlace,
      metrics,
      primary,
    }) !== initial;
  const action = useAction();
  const guard = () =>
    !dirty ||
    window.confirm(
      "This action will use the saved item, not your unsaved edits. Continue without saving?",
    );
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    await action.run(async () => {
      const common = { title: title.trim(), description };
      if (type === "task")
        await onSaveTask(
          {
            ...common,
            deadline: deadline || undefined,
            scheduledFor: scheduledFor || undefined,
            goalId: goalId || undefined,
            projectId: projectId || undefined,
            priority,
            ...(canPlace ? { status: place } : {}),
            ...(initialTask?.sourceNoteId ? { sourceNoteId: initialTask.sourceNoteId } : {}),
          },
          revision,
        );
      if (type === "project")
        await onSaveProject(
          {
            ...common,
            summary,
            deadline: deadline || undefined,
            goalId: goalId || undefined,
          },
          revision,
        );
      if (type === "goal")
        await onSaveGoal(
          { ...common, metrics, primaryMetricId: primary },
          revision,
        );
    }, close);
  }
  const missingGoal = goalId && !goals.some((row) => row.id === goalId);
  const missingProject =
    projectId && !projects.some((row) => row.id === projectId);
  const sourceNoteId = initialTask?.sourceNoteId ?? (type === "task" ? task?.sourceNoteId : undefined);
  const sourceNote = app.state.notes.find((row) => row.id === sourceNoteId);
  const linkedNames = [
    projects.find((row) => row.id === projectId)?.title ?? (missingProject && "Closed project"),
    goals.find((row) => row.id === goalId)?.title ?? (missingGoal && "Closed goal"),
  ].filter(Boolean).join(" · ");
  const projectGoalId = projects.find((row) => row.id === projectId)?.goalId;

  const goalField = (
    <SelectField label="Goal" value={goalId} onChange={setGoalId}>
      {missingGoal && <option value={goalId}>Existing goal (closed or missing)</option>}
      {goals.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
    </SelectField>
  );

  const taskFields = type === "task" && (
    <>
      {canPlace && (
        <ChoiceRow<ItemStatus> label="List" options={placeOptions} value={place} onChange={setChosenPlace} />
      )}
      {canPlace && shownIn !== statusLabel(place).toLowerCase() && (
        <p className="meta">
          Its dates show it in {shownIn === "now" ? "Now" : "Next"}. Its saved list doesn’t change.
        </p>
      )}
      <ChoiceRow<number>
        label="Priority"
        options={priorityOptions}
        value={priority}
        onChange={setPriority}
      />
      <div className="field-pair">
        <DateField label="Deadline" value={deadline} onChange={setDeadline} />
        <DateField label="Planned date" value={scheduledFor} onChange={setScheduledFor} />
      </div>
      <details className="editor-links">
        <summary>
          <span>Project and goal</span>
          <span className="editor-links-value">{linkedNames || "None"}</span>
          <Icon name="right" />
        </summary>
        <div className="field-pair">
          <SelectField label="Project" value={projectId} onChange={setProjectId}>
            {missingProject && (
              <option value={projectId}>
                Existing project (completed, archived or missing)
              </option>
            )}
            {projects.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
          </SelectField>
          {goalField}
        </div>
        {projectId && (
          <p className="meta">
            Task goal links are explicit: selecting a project does not change
            the task’s goal.{" "}
            {goalId && projectGoalId && projectGoalId !== goalId
              ? "This task and project link to different goals."
              : ""}
          </p>
        )}
      </details>
    </>
  );

  const projectFields = type === "project" && (
    <>
      <div className="inline-select">
        <label htmlFor={todosId} className="field-label">TODOs, one per line</label>
        <div className="text-box">
          <textarea
            id={todosId}
            className="auto-grow"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={6}
            placeholder={"[ ] First TODO\n[x] Completed TODO"}
          />
          <CopyRow text={description} status={status} onStatus={setStatus} />
        </div>
      </div>
      <div className="field-pair">
        <DateField label="Deadline" value={deadline} onChange={setDeadline} />
        {goalField}
      </div>
    </>
  );

  return (
    <Dialog
      title={`${mode === "create" ? "Create" : "Edit"} ${type}`}
      close={close}
      dirty={dirty}
      busy={action.pending || app.busy}
      initialFocus={mode === "create" ? titleRef : undefined}
      className="entity-editor"
      header={
        <TitleField
          fieldRef={titleRef}
          form={formId}
          value={title}
          placeholder={`${type[0].toUpperCase()}${type.slice(1)} title`}
          disabled={action.pending}
          onChange={setTitle}
        />
      }
      footer={
        <div className="editor-actions">
          {mode === "edit" && entity && (
            <>
              {type === "task" && (
                <>
                  <button
                    type="button"
                    disabled={action.pending || !isOpen(entity)}
                    onClick={() => {
                      if (guard()) void action.run(() => app.completeTask(entity.id), close);
                    }}
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    title="Snooze until tomorrow"
                    disabled={action.pending}
                    onClick={() => {
                      if (guard()) void action.run(() => app.postponeTask(entity.id), close);
                    }}
                  >
                    Snooze
                  </button>
                </>
              )}
              <EntityMore
                type={type}
                entity={entity}
                app={app}
                action={action}
                guard={guard}
                revision={revision}
                onStatusChanged={(next) => {
                  // This view made the change, so it can still save its other edits.
                  setRevision(app.revisionOf(type, entity.id));
                  setChosenPlace(null);
                  setStatus(`Status changed to ${statusLabel(next)}.`);
                }}
              />
            </>
          )}
          <button
            type="submit"
            form={formId}
            className="button-primary"
            disabled={!title.trim() || action.pending || app.busy}
          >
            {action.pending ? "Saving…" : "Save"}
          </button>
        </div>
      }
    >
      <ConversionNotice context={conversion} beforeAction={guard} />
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
      {type === "goal" && <p className="meta editor-status" role="status">{status}</p>}
      <form id={formId} onSubmit={(event) => void save(event)}>
        <fieldset disabled={action.pending} className="editor-fields">
          {type === "task" && (
            <div className="text-box">
              <textarea
                className="auto-grow"
                aria-label="Description"
                placeholder="Description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={6}
              />
              <CopyRow
                text={itemText(title, description)}
                status={status}
                onStatus={setStatus}
              />
            </div>
          )}
          {type === "project" && (
            <textarea
              className="auto-grow"
              aria-label="Short description"
              placeholder="What is this project for?"
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              rows={2}
            />
          )}
          {type === "goal" && (
            <textarea
              className="auto-grow"
              aria-label="Description"
              placeholder="Description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
            />
          )}
          {taskFields}
          {projectFields}
          {type === "goal" && (
            <GoalMetricFields
              metrics={metrics}
              primary={primary}
              onChange={setMetrics}
              onPrimaryChange={setPrimary}
            />
          )}
          {sourceNoteId && (
            <p className="meta source-note">
              {!sourceNote ? "The note this task was made from was deleted."
                : initialTask ? `Linked to the note “${sourceNote.title}”.`
                  : <>Made from the note{" "}
                    <button
                      type="button"
                      className="browse-link"
                      onClick={() => { if (guard()) onOpen("note", sourceNote.id); }}
                    >
                      {sourceNote.title}
                    </button>
                  </>}
            </p>
          )}
        </fieldset>
      </form>
    </Dialog>
  );
}
