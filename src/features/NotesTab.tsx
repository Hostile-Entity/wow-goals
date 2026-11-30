import { AppData } from "../state/useAppData";
import { useSelection } from "../state/useSelection";
import { Note } from "../types";
import { formatFullDay } from "../state/dates";
import { NotesList } from "../components/NotesList";
import { Screen } from "../components/Screen";
import { SelectionBar } from "../components/SelectionBar";

export function NotesTab({ app, onManage, ensureVisibleItemId }: {
  app: AppData;
  onManage(note: Note): void;
  ensureVisibleItemId?: string | null;
}) {
  const selection = useSelection(app.inboxNotes);
  return (
    <Screen toolbar={
      <div className="section-head">
        {!selection.active && <span>{formatFullDay(app.logicalDay)}</span>}
        <SelectionBar
          app={app}
          recent={app.recentTopics}
          selection={selection}
          available={app.inboxNotes.length > 0}
        />
      </div>
    }>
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
