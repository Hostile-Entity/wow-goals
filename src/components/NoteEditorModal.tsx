import { FormEvent, useId, useRef, useState } from "react";
import { AppData } from "../state/useAppData";
import { EntityType, Note, Topic } from "../types";
import { taskTitleFrom } from "../state/noteTask";
import { ConversionContext, ConversionNotice } from "./ConversionNotice";
import { CopyRow, itemText } from "./CopyRow";
import { Dialog } from "./Dialog";
import { EntityEditorModal } from "./EntityEditorModal";
import { NoteMoreMenu, TurnIntoMenu } from "./NoteMenus";
import { TitleField } from "./TitleField";
import { addTypedTopic, TopicChoice, TopicPicker } from "./TopicPicker";
import { useAction } from "./useAction";

interface Props {
  app: AppData;
  note: Note;
  conversion?: ConversionContext;
  onOpen(type: EntityType, id: string): void;
  onConverted(type: Exclude<EntityType, "note">, id: string, note: Note): void;
  onInboxResolved(id: string): void;
  /** Set while sorting a few notes in a row. */
  sorting?: { position: number; total: number; skip(): void; suggested: Topic[] };
  close(): void;
}

export function NoteEditorModal({
  app, note, conversion, onOpen, onConverted, onInboxResolved, sorting, close,
}: Props) {
  const [revision, setRevision] = useState<string | undefined>(note.updatedAt);
  const [title, setTitle] = useState(note.title);
  const [description, setDescription] = useState(note.description);
  const [topics, setTopics] = useState<TopicChoice>({
    topicIds: note.topicIds, newTopics: [], typed: "",
  });
  const draft = JSON.stringify({ title, description, topics });
  const [initial] = useState(draft);
  const dirty = draft !== initial;
  const [menu, setMenu] = useState<"turn-into" | "more" | null>(null);
  // A task being made from this note. The note's own unsaved edits stay here.
  const [taskTitle, setTaskTitle] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const lastField = useRef<HTMLTextAreaElement | null>(null);
  const formId = useId();
  const action = useAction();
  const busy = action.pending || app.busy;
  const closeMenu = () => setMenu(null);
  const guard = () =>
    !dirty ||
    window.confirm(
      "This action will use the saved item, not your unsaved edits. Continue without saving?",
    );

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || busy) return;
    let sorted = false;
    await action.run(async () => {
      const { topicIds, newTopics } = addTypedTopic(topics, app.topics);
      const saved = await app.saveNote(
        note.id, { title: title.trim(), description, topicIds, newTopics }, revision,
      );
      sorted = note.status === "inbox" && saved?.status === "reference";
    }, () => {
      // Only Sort mode moves on to the next note. Otherwise the Undo notice
      // says where the note went.
      if (!sorting) close();
      else if (sorted) onInboxResolved(note.id);
      // Without a topic, the note still needs sorting.
      else sorting.skip();
    });
  }

  function startTask() {
    const field = lastField.current;
    const selected = field &&
      taskTitleFrom(field.value, field.selectionStart, field.selectionEnd);
    setStatus("");
    setTaskTitle(selected || title.trim());
  }

  function turnInto(type: Exclude<EntityType, "note">) {
    closeMenu();
    void action.run(async () => {
      const { topicIds, newTopics } = addTypedTopic(topics, app.topics);
      const id = await app.triageNote(
        { ...note, updatedAt: revision ?? note.updatedAt, title, description, topicIds },
        type,
        newTopics,
      );
      onConverted(type, id, note);
    });
  }

  /** Errors appear in the editor, so the menu closes first. */
  function changeSaved(operation: () => Promise<unknown>, message: string) {
    if (!guard()) return;
    closeMenu();
    setStatus("");
    void action.run(operation, () => {
      if (note.status === "inbox") {
        onInboxResolved(note.id);
        return;
      }
      // This view made the change, so it can still save the rest of the note.
      setRevision(app.revisionOf("note", note.id));
      setStatus(message);
    });
  }

  function remove() {
    if (!guard()) return;
    closeMenu();
    void action.run(() => app.permanentDelete("note", note.id), () => {
      if (note.status === "inbox") onInboxResolved(note.id);
    });
  }

  const { triagedTo, triagedId } = note;
  return (
    <>
      <Dialog
        title="Edit note"
        className="entity-editor note-editor"
        close={close}
        dirty={dirty}
        busy={busy}
        header={
          <TitleField
            fieldRef={titleRef}
            form={formId}
            value={title}
            disabled={action.pending}
            onChange={setTitle}
            onFocus={() => { lastField.current = titleRef.current; }}
          />
        }
        footer={
          <>
            <TopicPicker
              topics={app.topics}
              recent={app.recentTopics}
              suggested={sorting?.suggested}
              value={topics}
              disabled={action.pending}
              onChange={setTopics}
            />
            <div className="editor-actions">
              <button
                type="button"
                title="Uses the selected text, or the current line"
                disabled={action.pending}
                // Keep the text selected, and the phone keyboard open, when tapped.
                onPointerDown={(event) => event.preventDefault()}
                onMouseDown={(event) => event.preventDefault()}
                onClick={startTask}
              >
                Add task
              </button>
              {/* Menus return focus to these buttons, so they stay enabled while saving. */}
              {!triagedTo && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setMenu("turn-into")}
                >
                  Turn into…
                </button>
              )}
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setMenu("more")}
              >
                More
              </button>
              <button
                type="submit"
                form={formId}
                className="button-primary"
                disabled={!title.trim() || busy}
              >
                {action.pending ? "Saving…" : "Save"}
              </button>
            </div>
          </>
        }
      >
        {sorting && (
          <div className="sorting-row">
            <span className="meta">Note {sorting.position} of {sorting.total}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!dirty || window.confirm("Discard your unsaved edits?")) sorting.skip();
              }}
            >
              Skip
            </button>
          </div>
        )}
        <ConversionNotice context={conversion} beforeAction={guard} />
        {triagedTo && (
          <section className="conversion-notice" aria-label="Conversion">
            <p>Converted to {triagedTo}.</p>
            {triagedId && (
              <div className="actions">
                <button
                  disabled={action.pending}
                  onClick={() => { if (guard()) onOpen(triagedTo, triagedId); }}
                >
                  Open result
                </button>
                <button
                  disabled={action.pending}
                  onClick={() => {
                    if (guard()) void action.run(() => app.undoTriage(note.id), close);
                  }}
                >
                  Undo conversion
                </button>
              </div>
            )}
          </section>
        )}
        {action.error && <p className="action-error" role="alert">{action.error}</p>}
        <form id={formId} className="text-box" onSubmit={(event) => void save(event)}>
          <textarea
            ref={descriptionRef}
            aria-label="Description"
            placeholder="Write something…"
            value={description}
            disabled={action.pending}
            onFocus={() => { lastField.current = descriptionRef.current; }}
            onChange={(event) => setDescription(event.target.value)}
          />
          <CopyRow
            text={itemText(title, description)}
            status={status}
            onStatus={setStatus}
          />
        </form>
      </Dialog>
      {menu === "turn-into" && (
        <TurnIntoMenu disabled={busy || !title.trim()} close={closeMenu} onChoose={turnInto} />
      )}
      {menu === "more" && (
        <NoteMoreMenu
          note={note}
          disabled={busy}
          close={closeMenu}
          onPin={(pinned) => changeSaved(
            () => app.setNotePinned(note.id, pinned, revision),
            pinned ? "Pinned." : "Unpinned.",
          )}
          onArchive={(archived) => changeSaved(
            () => archived
              ? app.archiveNote(note.id, revision)
              : app.unarchiveNote(note.id, revision),
            archived ? "Moved to the archive." : "Moved out of the archive.",
          )}
          onDelete={remove}
        />
      )}
      {taskTitle !== null && (
        <EntityEditorModal
          app={app}
          mode="create"
          type="task"
          initialTask={{ title: taskTitle, sourceNoteId: note.id }}
          goals={app.linkableGoals}
          projects={app.linkableProjects}
          onOpen={onOpen}
          onSaveTask={async (input) => {
            await app.createTask(input);
            setStatus(`Task “${input.title}” added.`);
          }}
          onSaveProject={app.createProject}
          onSaveGoal={app.createGoal}
          close={() => setTaskTitle(null)}
        />
      )}
    </>
  );
}
