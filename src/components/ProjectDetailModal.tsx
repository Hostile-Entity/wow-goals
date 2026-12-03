import { FormEvent, useState } from "react";
import { AppData } from "../state/useAppData";
import { isOpen } from "../state/lifecycle";
import { projectTodos } from "../state/projectTodos";
import { Project } from "../types";
import { Dialog } from "./Dialog";
import { EntityMore } from "./EntityMore";
import { LinkRow } from "./LinkRow";
import { useAction } from "./useAction";
import { ConversionContext, ConversionNotice } from "./ConversionNotice";

export function ProjectDetailModal({
  project,
  app,
  edit,
  openTask,
  close,
  conversion,
}: {
  project: Project;
  app: AppData;
  edit(): void;
  openTask(id: string): void;
  close(): void;
  conversion?: ConversionContext;
}) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [editRevision, setEditRevision] = useState(project.updatedAt);
  // The last deleted TODO, until it is put back or another one is deleted.
  const [deleted, setDeleted] = useState<{ index: number; line: string; text: string } | null>(null);
  const action = useAction();
  const todos = projectTodos(project.description);
  const linked = app.state.tasks.filter(
    (task) => task.projectId === project.id,
  );
  const canChange = project.status === "planned" || project.status === "active";
  const guard = () =>
    (!text && editing === null) ||
    window.confirm("Discard the unsaved TODO draft?");
  function add(event: FormEvent) {
    event.preventDefault();
    void action.run(
      () => app.addProjectTodo(project.id, text),
      () => setText(""),
    );
  }
  function row(todo: ReturnType<typeof projectTodos>[number]) {
    return (
      <div className="detail-todo" key={todo.sourceIndex}>
        <label>
          <input
            type="checkbox"
            checked={todo.checked}
            disabled={action.pending || !canChange}
            onChange={(event) =>
              void action.run(() =>
                app.toggleProjectTodo(
                  project.id,
                  todo.sourceIndex,
                  event.target.checked,
                  project.updatedAt,
                ),
              )
            }
          />
          <span className={todo.checked ? "project-todo-done" : ""}>
            {todo.text}
          </span>
        </label>
        {editing === todo.sourceIndex ? (
          <form
            className="row"
            onSubmit={(event) => {
              event.preventDefault();
              void action.run(
                () =>
                  app.editProjectTodo(
                    project.id,
                    todo.sourceIndex,
                    editText,
                    editRevision,
                  ),
                () => setEditing(null),
              );
            }}
          >
            <input
              aria-label="Edit TODO text"
              value={editText}
              onChange={(event) => setEditText(event.target.value)}
              autoFocus
            />
            <button disabled={action.pending}>Save TODO</button>
            <button
              type="button"
              className="danger"
              disabled={action.pending}
              onClick={() => {
                let line = "";
                void action.run(
                  async () => {
                    line = await app.deleteProjectTodo(project.id, todo.sourceIndex, editRevision);
                  },
                  () => {
                    setEditing(null);
                    setDeleted({ index: todo.sourceIndex, line, text: todo.text });
                  },
                );
              }}
            >
              Delete
            </button>
            <button type="button" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </form>
        ) : (
          <button
            className="manage-btn"
            disabled={action.pending || !canChange}
            onClick={() => {
              if (guard()) {
                setEditing(todo.sourceIndex);
                setEditText(todo.text);
                setEditRevision(project.updatedAt);
              }
            }}
          >
            <span>Edit</span>
          </button>
        )}
      </div>
    );
  }
  return (
    <Dialog
      title={project.title}
      className="entity-detail"
      close={close}
      dirty={Boolean(text || editing !== null)}
      busy={action.pending || app.busy}
      footer={
        <>
          <form onSubmit={add} className="row">
            <input
              aria-label="New TODO"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Add a TODO…"
              disabled={!canChange || action.pending}
            />
            <button
              className="button-primary"
              aria-label="Add TODO"
              disabled={!text.trim() || !canChange || action.pending}
            >
              Add
            </button>
          </form>
          <div className="editor-actions">
            <button type="button" onClick={() => { if (guard()) edit(); }}>Edit project</button>
            <EntityMore type="project" entity={project} app={app} action={action} guard={guard} />
          </div>
        </>
      }
    >
      <ConversionNotice context={conversion} beforeAction={guard} />
      <p className="entity-description">
        {project.summary ||
          "No short description yet. Add one in Edit project."}
      </p>
      <p className="meta">
        {app.statusLabel(project)} · {todos.filter((todo) => !todo.checked).length} TODOs left
      </p>
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
      <section className="detail-todos" aria-label="TODOs">
        <h4>TODOs</h4>
        {deleted && (
          <div className="todo-deleted">
            <p role="status">Deleted “{deleted.text}”.</p>
            <button
              className="undo-btn"
              disabled={action.pending || !canChange}
              onClick={() =>
                void action.run(
                  () => app.restoreProjectTodo(project.id, deleted.index, deleted.line, project.updatedAt),
                  () => setDeleted(null),
                )
              }
            >
              Undo
            </button>
          </div>
        )}
        {todos.filter((todo) => !todo.checked).map(row)}
        {!todos.length && <p className="meta">No TODOs yet.</p>}
      </section>
      <details>
        <summary>
          Completed ({todos.filter((todo) => todo.checked).length})
        </summary>
        {todos.filter((todo) => todo.checked).map(row)}
      </details>
      <h4>
        Linked Tasks ({linked.filter(isOpen).length} open / {linked.length}{" "}
        total)
      </h4>
      <div className="cards">
        {linked.map((task) => (
          <LinkRow
            key={task.id}
            title={task.title}
            detail={app.statusLabel(task)}
            onOpen={() => { if (guard()) openTask(task.id); }}
          />
        ))}
      </div>
    </Dialog>
  );
}
