import { AppData } from "../state/useAppData";
import { useSelection } from "../state/useSelection";
import { Note } from "../types";
import { formatFullDay } from "../state/dates";
import { ReviewReminder } from "../components/ReviewReminder";
import { NotesList } from "../components/NotesList";
import { Screen } from "../components/Screen";
import { SelectionBar } from "../components/SelectionBar";

export function NotesTab({ app, onManage, onSort, onReview, ensureVisibleItemId }: {
  app: AppData;
  onManage(note: Note): void;
  onSort(): void;
  onReview(): void;
  ensureVisibleItemId?: string | null;
}) {
  const selection = useSelection(app.inboxNotes);
  return (
    <Screen toolbar={<>
      <div className="section-head">
        {!selection.active && <span className="inbox-day">{formatFullDay(app.logicalDay)}</span>}
        {!selection.active && app.activeNoteCount > 0 && (
          <button className="filter-btn" aria-label="Sort notes" onClick={onSort}>Sort</button>
        )}
        <SelectionBar
          app={app}
          recent={app.recentTopics}
          selection={selection}
          available={app.inboxNotes.length > 0}
        />
      </div>
      {app.reviewDue && !selection.active && <ReviewReminder app={app} onStart={onReview} />}
    </>}>
      <NotesList
        app={app}
        notes={app.inboxNotes}
        emptyMessage="Your Inbox is empty."
        selection={selection}
        ensureVisibleItemId={ensureVisibleItemId}
        onManage={onManage}
      />
    </Screen>
  );
}
