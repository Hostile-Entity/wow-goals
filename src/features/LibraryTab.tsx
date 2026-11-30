import { ReactNode, useState } from "react";
import { AppData } from "../state/useAppData";
import { topicTone } from "../state/topicColors";
import { LibraryView, topicView } from "../state/topics";
import { Note } from "../types";
import { Icon, Ribbon } from "../components/Icon";
import { NotesList } from "../components/NotesList";
import { Screen } from "../components/Screen";
import { TopicDialog } from "../components/TopicDialog";

export function LibraryTab({ app, filterControl, onManage, ensureVisibleItemId }: {
  app: AppData;
  filterControl: ReactNode;
  onManage(note: Note): void;
  ensureVisibleItemId?: string | null;
}) {
  const [editing, setEditing] = useState<"new" | "topic" | null>(null);
  const { libraryView: view, libraryCounts: counts, libraryTopicId } = app;
  const topic = libraryTopicId === undefined ? undefined : app.topicById.get(libraryTopicId);
  const emptyMessage = topic ? "No notes in this topic yet. Add one below."
    : app.filters.library === "archived" ? "No archived notes."
      : "No Library notes yet. Give an Inbox note a topic to move it here.";
  const row = (target: LibraryView, name: string, count: number, tone?: string) => (
    <button
      key={target}
      className={`library-row ${tone ? `topic-row ${tone}` : "card all-notes"}`}
      onClick={() => app.setLibraryView(target)}
    >
      {tone ? <Ribbon /> : <Icon name="library" />}
      <span className="title">{name}</span>{" "}
      {tone && <span className="leader" aria-hidden="true" />}
      <span className="count">
        {count}<span className="visually-hidden"> note{count === 1 ? "" : "s"}</span>
      </span>
      {!tone && <Icon name="right" />}
    </button>
  );

  return (
    <>
      {view === "topics" ? (
        <Screen key={view}>
          {row("all", "All notes", counts.all)}
          <div className="section-head topics-heading">
            <h2>Topics <span>{app.topics.length}</span></h2>
            <button aria-label="New topic" onClick={() => setEditing("new")}>
              <Icon name="plus" />Topic
            </button>
          </div>
          {app.topics.map((item) =>
            row(topicView(item.id), item.name, counts.byTopic.get(item.id) ?? 0, topicTone(item)))}
          {!app.topics.length && (
            <p className="meta">No topics yet. Add one, such as Ideas or To buy.</p>
          )}
        </Screen>
      ) : (
        <Screen key={view} toolbar={
          <div className={`section-head library-head ${topic ? topicTone(topic) : ""}`}>
            <button aria-label="Back to Library" onClick={() => app.setLibraryView("topics")}>
              <Icon name="left" />Library
            </button>
            {topic ? (
              <button aria-label={`Edit topic ${topic.name}`} onClick={() => setEditing("topic")}>
                Edit topic
              </button>
            ) : filterControl}
          </div>
        }>
          <NotesList
            app={app}
            notes={app.libraryNotes}
            archived={app.archivedTopicNotes}
            topicId={libraryTopicId}
            emptyMessage={emptyMessage}
            ensureVisibleItemId={ensureVisibleItemId}
            onManage={onManage}
          />
        </Screen>
      )}
      {(editing === "new" || (editing === "topic" && topic)) && (
        <TopicDialog
          app={app}
          topic={editing === "topic" ? topic : undefined}
          close={() => setEditing(null)}
          onCreated={(id) => app.setLibraryView(topicView(id))}
        />
      )}
    </>
  );
}
