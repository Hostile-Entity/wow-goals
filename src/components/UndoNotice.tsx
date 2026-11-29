import { AppData } from "../state/useAppData";
import { useAction } from "./useAction";

/** Stays above the tabs, so it can be reached from anywhere in a long list. */
export function UndoNotice({ app }: {
  app: Pick<AppData, "undoAction" | "undoLastAction" | "dismissUndo">;
}) {
  const action = useAction();
  if (!app.undoAction) return null;
  return (
    <section className="undo-notice" aria-label="Undo last action">
      <p role="status">{app.undoAction.message}</p>
      <div className="actions">
        <button
          className="undo-btn"
          disabled={action.pending}
          onClick={() => void action.run(app.undoLastAction)}
        >
          Undo
        </button>
        <button disabled={action.pending} onClick={app.dismissUndo}>Dismiss</button>
      </div>
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
    </section>
  );
}
