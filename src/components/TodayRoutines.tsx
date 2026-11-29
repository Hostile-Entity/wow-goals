import { AppData } from "../state/useAppData";
import { useAction } from "./useAction";

export function TodayRoutines({ app }: {
  app: Pick<AppData, "todaysRoutines" | "isRoutineCompletedToday" | "completeRoutine">;
}) {
  const action = useAction();
  if (!app.todaysRoutines.length) return null;
  return (
    <section aria-labelledby="todays-routines">
      <h3 id="todays-routines">Today’s routines</h3>
      <div className="routine-grid">
        {app.todaysRoutines.map((routine) => {
          const done = app.isRoutineCompletedToday(routine.id);
          return (
            <button
              key={routine.id}
              className={`routine-btn ${done ? "is-done" : "is-pending"}`}
              aria-pressed={done}
              disabled={action.pending}
              onClick={() => void action.run(() => app.completeRoutine(routine.id))}
            >
              <span className="routine-btn-mark" aria-hidden="true">{done ? "✓" : ""}</span>
              <span className="routine-btn-title">{routine.title}</span>
            </button>
          );
        })}
      </div>
      {action.error && <p className="action-error" role="alert">{action.error}</p>}
    </section>
  );
}
