import { FormEvent, PointerEvent, useState } from "react";
import { AppData } from "../state/useAppData";

/** Used by the Inbox and by topic pages. */
export function NoteComposer({ app }: {
  app: Pick<
    AppData, "addNote" | "noteInput" | "setNoteInput" | "noteTextareaRef" | "noteComposerRef"
  >;
}) {
  const [isAdding, setIsAdding] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isAdding) return;
    setIsAdding(true);
    try {
      await app.addNote();
    } catch {
      /* The state hook displays a retryable error and retains the draft. */
    } finally {
      setIsAdding(false);
    }
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (!isAdding) event.currentTarget.form?.requestSubmit();
  }

  return (
    <form ref={app.noteComposerRef} onSubmit={(event) => void submit(event)} className="notes-composer">
      <div className="row">
        <textarea
          ref={app.noteTextareaRef}
          value={app.noteInput}
          onChange={(event) => app.setNoteInput(event.target.value)}
          placeholder="Add a note..."
          aria-label="Add a note..."
          rows={1}
        />
        <button
          className="button-primary add-note-btn"
          type="button"
          onPointerDown={handlePointerDown}
          onClick={(event) => {
            if (event.detail === 0 && !isAdding) event.currentTarget.form?.requestSubmit();
          }}
          disabled={isAdding}
        >
          {isAdding ? "Adding..." : "Add"}
        </button>
      </div>
    </form>
  );
}
