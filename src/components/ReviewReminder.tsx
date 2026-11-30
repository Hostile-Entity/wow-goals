import { AppData } from "../state/useAppData";
import { Icon } from "./Icon";
import { useAction } from "./useAction";

/** One line in the Inbox, only on the day of the weekly review. */
export function ReviewReminder({ app, onStart }: {
  app: Pick<AppData, "finishReview">;
  onStart(): void;
}) {
  const action = useAction();
  return (
    <section className="review-reminder" aria-label="Weekly review reminder">
      <p>Weekly review · 5 min</p>
      <button type="button" onClick={onStart}>Start</button>
      <button
        type="button"
        className="icon-button"
        aria-label="Hide until next week"
        title="Hide until next week"
        disabled={action.pending}
        onClick={() => void action.run(app.finishReview)}
      >
        <Icon name="close" />
      </button>
    </section>
  );
}
