import { FormEvent, useId, useRef, useState } from "react";
import {
  AppData,
  GoalDraft,
  ProjectDraft,
  RoutineDraft,
  TaskDraft,
} from "../state/useAppData";
import { EntityType, Goal, ItemStatus, Note, Project, Routine, Task } from "../types";
import { Dialog } from "./Dialog";
import { EntityActions } from "./EntityActions";
import { useAction } from "./useAction";
import { uid } from "../db";
import { CopyNoteButton } from "./CopyNoteButton";
import { ConversionContext, ConversionNotice } from "./ConversionNotice";
import { EntityMetadata } from "./EntityMetadata";
import { useNoteDescriptionSize } from "./useNoteDescriptionSize";
import { isOpen, statusLabel, taskPriorities } from "../state/lifecycle";
import { taskTitleFrom } from "../state/noteTask";
import { taskGroup } from "../state/taskGroups";
import { NoteDraft } from "../state/topics";
import { addTypedTopic, TopicChoice, TopicPicker } from "./TopicPicker";

interface Props {
  mode: "create" | "edit";
  type: EntityType;
  entity?: Note | Task | Project | Goal | Routine;
  /** Starts a new task made from a note. */
  initialTask?: { title: string; sourceNoteId: string };
  goals: AppData["linkableGoals"];
  projects: AppData["linkableProjects"];
  app: AppData;
  onSaveTask(input: TaskDraft, revision?: string): Promise<void>;
  onSaveProject(input: ProjectDraft, revision?: string): Promise<void>;
  onSaveGoal(input: GoalDraft, revision?: string): Promise<void>;
  onSaveRoutine(input: RoutineDraft, revision?: string): Promise<void>;
  onSaveNote(input: NoteDraft, revision?: string): Promise<Note | undefined>;
  onOpen(type: EntityType, id: string): void;
  onConverted(type: Exclude<EntityType, "note">, id: string, note: Note): void;
  onInboxResolved(id: string): void;
  conversion?: ConversionContext;
  close(): void;
}

const taskPlaces = ["doing", "open", "someday"] as const;

export function EntityEditorModal(props: Props) {
  const {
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
    onSaveRoutine,
    onSaveNote,
    onOpen,
    onConverted,
    onInboxResolved,
    conversion,
    close,
  } = props;
  const task = entity as Task | undefined;
  const goal = entity as Goal | undefined;
  const [title, setTitle] = useState(entity?.title ?? initialTask?.title ?? "");
  const [revision, setRevision] = useState(entity?.updatedAt);
  const [description, setDescription] = useState(entity?.description ?? "");
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const lastField = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const descriptionId = useId();
  const formId = useId();
  useNoteDescriptionSize(descriptionRef, type === "note");
  const [summary, setSummary] = useState(
    (entity as Project | undefined)?.summary ?? "",
  );
  const [deadline, setDeadline] = useState(task?.deadline ?? "");
  const [scheduledFor, setScheduledFor] = useState(task?.scheduledFor ?? "");
  const [goalId, setGoalId] = useState(task?.goalId ?? "");
  const [projectId, setProjectId] = useState(task?.projectId ?? "");
  const [priority, setPriority] = useState(task?.priority ?? 2);
  const [place, setPlace] = useState<ItemStatus>(entity?.status ?? "open");
  const canPlace = type === "task" && (!entity || isOpen(entity));
  const shownIn = taskGroup({ status: place, deadline, scheduledFor }, app.logicalDay);
  const [topics, setTopics] = useState<TopicChoice>({
    topicIds: type === "note" ? (entity as Note | undefined)?.topicIds ?? [] : [],
    newTopics: [],
    typed: "",
  });
  // A task being made from this note. The note's own unsaved edits stay here.
  const [taskTitle, setTaskTitle] = useState<string | null>(null);
  const [madeTask, setMadeTask] = useState("");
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
      place,
      topics,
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
      place,
      topics,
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
    let sorted = false;
    await action.run(async () => {
      const common = { title: title.trim(), description };
      if (type === "note") {
        const { topicIds, newTopics } = addTypedTopic(topics, app.topics);
        const saved = await onSaveNote({ ...common, topicIds, newTopics }, revision);
        sorted = entity?.status === "inbox" && saved?.status === "reference";
      }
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
            ...(initialTask ? { sourceNoteId: initialTask.sourceNoteId } : {}),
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
      if (type === "routine")
        await onSaveRoutine(
          { ...common, goalId: goalId || undefined },
          revision,
        );
      if (type === "goal")
        await onSaveGoal(
          { ...common, metrics, primaryMetricId: primary },
          revision,
        );
    }, () => {
      if (sorted && entity) onInboxResolved(entity.id);
      else close();
    });
  }
  function startTask() {
    const field = lastField.current;
    const selected = field &&
      taskTitleFrom(field.value, field.selectionStart ?? 0, field.selectionEnd ?? 0);
    setMadeTask("");
    setTaskTitle(selected || title.trim());
  }
  const missingGoal = goalId && !goals.some((row) => row.id === goalId);
  const missingProject =
    projectId && !projects.some((row) => row.id === projectId);
  const note = entity as Note | undefined;
  function triage(to: Exclude<EntityType, "note">) {
    if (note)
      void action.run(
        async () => {
          const { topicIds, newTopics } = addTypedTopic(topics, app.topics);
          const id = await app.triageNote(
            {
              ...note,
              updatedAt: revision ?? note.updatedAt,
              title,
              description,
              topicIds,
            },
            to,
            newTopics,
          );
          onConverted(to, id, note);
        },
      );
  }
  const sourceNoteId = initialTask?.sourceNoteId ?? (type === "task" ? task?.sourceNoteId : undefined);
  const sourceNote = app.state.notes.find((row) => row.id === sourceNoteId);
  const goalField = (
    <label className="inline-select">
      <span className="field-label">Goal</span>
      <select
        value={goalId}
        onChange={(e) => setGoalId(e.target.value)}
      >
        <option value="">None</option>
        {missingGoal && (
          <option value={goalId}>
            Existing goal (closed or missing)
          </option>
        )}
        {goals.map((row) => (
          <option key={row.id} value={row.id}>
            {row.title}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
    <Dialog
      title={`${mode === "create" ? "Create" : "Edit"} ${type}`}
      close={close}
      dirty={dirty}
      busy={action.pending || app.busy}
      initialFocus={mode === "create" ? titleRef : undefined}
      className={`entity-editor${type === "note" ? " note-editor" : ""}`}
      footer={
        <button type="submit" form={formId} className="button-primary" disabled={!title.trim() || action.pending || app.busy}>
          {action.pending ? "Saving…" : "Save"}
        </button>
      }
    >
      <ConversionNotice context={conversion} beforeAction={guard} />
      <form
        id={formId}
        className="checklist editor-checklist"
        onSubmit={(event) => void save(event)}
      >
        <fieldset disabled={action.pending} className="editor-fields">
          <fieldset className="editor-group editor-details">
          <label className="inline-select">
            <span className="field-label">Title</span>
            <input
              ref={titleRef}
              onFocus={() => { lastField.current = titleRef.current; }}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoComplete="off"
            />
          </label>
          {type === "project" && (
            <label className="inline-select">
              <span className="field-label">Short description</span>
              <textarea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                rows={2}
                placeholder="What is this project for?"
              />
            </label>
          )}
          <div className="inline-select editor-description">
            <label htmlFor={descriptionId} className="field-label" id={type === "note" ? "note-description-label" : undefined}>
              {type === "project" ? "TODO source" : "Description"}
            </label>
            <textarea
              id={descriptionId}
              ref={descriptionRef}
              onFocus={() => { lastField.current = descriptionRef.current; }}
              aria-labelledby={type === "note" ? "note-description-label" : undefined}
              aria-describedby={type === "note" ? "note-markdown-hint" : undefined}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
                rows={type === "project" ? 5 : 3}
              placeholder={
                type === "project"
                  ? "[ ] First TODO\n[x] Completed TODO"
                  : "Description"
              }
            />
            {type === "note" && (
              <div className="note-description-tools">
                <span id="note-markdown-hint" className="meta markdown-hint">
                  Markdown: **bold**, *italic*, lists, [link](url), `code`.
                </span>
                {mode === "edit" && (
                  <button
                    type="button"
                    className="make-task-button"
                    title="Uses the selected text, or the current line"
                    // Keep the text selected, and the phone keyboard open, when tapped.
                    onPointerDown={(event) => event.preventDefault()}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={startTask}
                  >
                    Make task
                  </button>
                )}
                {mode === "edit" && <CopyNoteButton title={title} description={description} />}
              </div>
            )}
            {type === "note" && (
              <p className="meta make-task-status" role="status">
                {madeTask && `Task “${madeTask}” added.`}
              </p>
            )}
          </div>
          {type === "project" && (
            <p className="meta">
               Each non-empty line is a TODO. Your short description is separate.
            </p>
          )}
          </fieldset>
          {type === "note" && (
            <TopicPicker
              topics={app.topics}
              recent={app.recentTopics}
              value={topics}
              onChange={setTopics}
            />
          )}
          {(type === "task" || type === "project") && <fieldset className="editor-group editor-schedule"><legend>Schedule</legend>
          {(type === "task" || type === "project") && (
            <label className="inline-select">
              <span className="field-label">Deadline</span>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </label>
          )}
          {type === "task" && (
            <>
              <label className="inline-select">
                <span className="field-label">Planned date</span>
                <input
                  type="date"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                />
              </label>
              <label className="inline-select">
                <span className="field-label">Priority</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value))}
                >
                  {taskPriorities.map(({ value, label }) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              {canPlace && (
                <label className="inline-select">
                  <span className="field-label">List</span>
                  <select value={place} onChange={(e) => setPlace(e.target.value as ItemStatus)}>
                    {taskPlaces.map((status) => (
                      <option key={status} value={status}>{statusLabel(status)}</option>
                    ))}
                  </select>
                </label>
              )}
              {canPlace && shownIn !== statusLabel(place).toLowerCase() && (
                <p className="meta editor-place-hint">
                  Its dates show it in {shownIn === "now" ? "Now" : "Next"}. Its saved list doesn’t change.
                </p>
              )}
            </>
          )}
          </fieldset>}
          {type === "task" && (
            <details className="editor-more">
              <summary>More</summary>
              <div className="editor-group">
                {goalField}
                <label className="inline-select">
                  <span className="field-label">Project</span>
                  <select
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                  >
                    <option value="">None</option>
                    {missingProject && (
                      <option value={projectId}>
                        Existing project (completed, archived or missing)
                      </option>
                    )}
                    {projects.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.title}
                      </option>
                    ))}
                  </select>
                </label>
                {projectId && (
                  <p className="meta">
                    Task goal links are explicit: selecting a project does not change
                    the task’s goal.{" "}
                    {goalId &&
                    projects.find((project) => project.id === projectId)?.goalId &&
                    projects.find((project) => project.id === projectId)?.goalId !==
                      goalId
                      ? "This task and project link to different goals."
                      : ""}
                  </p>
                )}
              </div>
            </details>
          )}
          {(type === "project" || type === "routine") && (
            <fieldset className="editor-group"><legend>Links</legend>{goalField}</fieldset>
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
          {type === "goal" && (
            <div className="cards">
              {metrics.map((metric) => (
                <article className="card" key={metric.id}>
                  <label className="inline-select">
                    Metric name
                    <input
                      value={metric.name}
                      onChange={(e) =>
                        setMetrics((rows) =>
                          rows.map((row) =>
                            row.id === metric.id
                              ? { ...row, name: e.target.value }
                              : row,
                          ),
                        )
                      }
                      required
                    />
                  </label>
                  <label className="inline-select">
                    Current value
                    <input
                      type="number"
                      step="any"
                      value={metric.current}
                      onChange={(e) =>
                        setMetrics((rows) =>
                          rows.map((row) =>
                            row.id === metric.id
                              ? { ...row, current: e.target.valueAsNumber }
                              : row,
                          ),
                        )
                      }
                      required
                    />
                  </label>
                  <label className="inline-select">
                    Target value
                    <input
                      type="number"
                      step="any"
                      min="0.000001"
                      value={metric.target}
                      onChange={(e) =>
                        setMetrics((rows) =>
                          rows.map((row) =>
                            row.id === metric.id
                              ? { ...row, target: e.target.valueAsNumber }
                              : row,
                          ),
                        )
                      }
                      required
                    />
                  </label>
                  <div className="actions">
                    <button type="button" onClick={() => setPrimary(metric.id)}>
                      {primary === metric.id ? "Primary" : "Set primary"}
                    </button>
                    <button
                      type="button"
                      disabled={metrics.length === 1}
                      onClick={() => {
                        const next = metrics.filter(
                          (row) => row.id !== metric.id,
                        );
                        setMetrics(next);
                        if (primary === metric.id) setPrimary(next[0].id);
                      }}
                    >
                      Remove metric
                    </button>
                  </div>
                </article>
              ))}
              <button
                type="button"
                onClick={() =>
                  setMetrics((rows) => [
                    ...rows,
                    {
                      id: uid("metric"),
                      name: "Metric",
                      current: 0,
                      target: 10,
                    },
                  ])
                }
              >
                Add metric
              </button>
            </div>
          )}
        </fieldset>
      </form>
      {action.error && (
        <p className="action-error" role="alert">
          {action.error}
        </p>
      )}
      {mode === "edit" && type === "note" && note && (
        <section aria-label="Convert to">
          {note.triagedTo ? (
            <>
              <p className="meta">Converted to {note.triagedTo}.</p>
              <div className="actions">
                {note.triagedId && (
                  <>
                    <button
                      disabled={action.pending}
                      onClick={() => {
                        if (guard()) onOpen(note.triagedTo!, note.triagedId!);
                      }}
                    >
                      Open result
                    </button>
                    <button
                      disabled={action.pending}
                      onClick={() => {
                        if (guard())
                          void action.run(() => app.undoTriage(note.id), close);
                      }}
                    >
                      Undo conversion
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <h4>Convert to…</h4>
              <p className="meta">This converts and archives the whole note.</p>
              <div className="actions">
                <button
                  disabled={action.pending || !title.trim()}
                  onClick={() => triage("task")}
                >
                  Task
                </button>
                <button
                  disabled={action.pending || !title.trim()}
                  onClick={() => triage("project")}
                >
                  Project
                </button>
                <button
                  disabled={action.pending || !title.trim()}
                  onClick={() => triage("goal")}
                >
                  Goal
                </button>
                <button
                  disabled={action.pending || !title.trim()}
                  onClick={() => triage("routine")}
                >
                  Routine
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {mode === "edit" && entity && (
        <>
          {type === "task" && (
            <div className="actions task-editor-actions">
              <button
                disabled={
                  action.pending ||
                  entity.status === "done" ||
                  entity.status === "archived"
                }
                onClick={() => {
                  if (guard())
                    void action.run(() => app.completeTask(entity.id), close);
                }}
              >
                Done
              </button>
              <button
                title="Snooze until tomorrow"
                disabled={action.pending}
                onClick={() => {
                  if (guard())
                    void action.run(() => app.postponeTask(entity.id), close);
                }}
              >
                Snooze
              </button>
            </div>
          )}
          <EntityActions
            type={type}
            entity={entity}
            app={app}
            beforeAction={guard}
            revision={type === "note" ? revision : undefined}
            onStatusChanged={() => {
              if (type !== "note") return;
              if (entity.status === "inbox") onInboxResolved(entity.id);
              // This view made the change, so it can still save the rest of the note.
              else setRevision(app.revisionOf("note", entity.id));
            }}
            onDeleted={type === "note" && entity.status === "inbox" ? () => onInboxResolved(entity.id) : undefined}
          />
          <EntityMetadata entity={entity} />
        </>
      )}
    </Dialog>
    {taskTitle !== null && note && (
      <EntityEditorModal
        {...props}
        mode="create"
        type="task"
        entity={undefined}
        conversion={undefined}
        initialTask={{ title: taskTitle, sourceNoteId: note.id }}
        onSaveTask={async (input) => {
          await app.createTask(input);
          setMadeTask(input.title);
        }}
        close={() => setTaskTitle(null)}
      />
    )}
    </>
  );
}
