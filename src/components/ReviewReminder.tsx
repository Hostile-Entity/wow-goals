import { AppData } from "../state/useAppData";
import { Icon } from "./Icon";
import { useAction } from "./useAction";

/** Stands out in the Inbox, only on the day of the weekly review. */
export function ReviewReminder({ app, onStart }: {
  app: Pick<AppData, "finishReview">;
  onStart(): void;
}) {
  const action = useAction();
  return (
    <section className="review-reminder" aria-label="Weekly review reminder">
      <Icon name="more" />
      <p>Weekly review <span className="meta">5 minutes</span></p>
      <button type="button" className="button-primary" onClick={onStart}>Start</button>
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
