import { ReactNode, useState } from "react";
import { AppData } from "../state/useAppData";
import { topicTone } from "../state/topicColors";
import { LibraryView, topicView } from "../state/topics";
import { Note } from "../types";
import { NotesList } from "../components/NotesList";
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
  const row = (target: LibraryView, name: string, count: number, tone = "") => (
    <button key={target} className={`card library-row ${tone}`} onClick={() => app.setLibraryView(target)}>
      <span className="title">{name}</span>{" "}
      <span className="meta-row">{count} note{count === 1 ? "" : "s"}</span>
    </button>
  );

  return (
    <section>
      {view === "topics" ? (
        <>
          <div className="section-head sticky-head">
            <h2>Library</h2>
            <button onClick={() => setEditing("new")}>+ Topic</button>
          </div>
          <div className="cards">
            {row("all", "All notes", counts.all)}
          </div>
          <h3>Topics</h3>
          <div className="cards">
            {app.topics.map((item) =>
              row(topicView(item.id), item.name, counts.byTopic.get(item.id) ?? 0, topicTone(item)))}
            {!app.topics.length && (
              <p className="meta">No topics yet. Add one, such as Ideas or To buy.</p>
            )}
          </div>
        </>
      ) : (
        <>
          <div className={`section-head sticky-head library-head ${topic ? topicTone(topic) : ""}`}>
            <button aria-label="Back to Library" onClick={() => app.setLibraryView("topics")}>
              <span aria-hidden="true">‹</span> Library
            </button>
            <h2>{topic?.name ?? "All notes"}</h2>
            {topic ? (
              <button aria-label={`Edit topic ${topic.name}`} onClick={() => setEditing("topic")}>
                Edit
              </button>
            ) : filterControl}
          </div>
          <NotesList
            key={view}
            app={app}
            notes={app.libraryNotes}
            archived={app.archivedTopicNotes}
            topicId={libraryTopicId}
            emptyMessage={emptyMessage}
            ensureVisibleItemId={ensureVisibleItemId}
            onManage={onManage}
          />
        </>
      )}
      {(editing === "new" || (editing === "topic" && topic)) && (
        <TopicDialog
          app={app}
          topic={editing === "topic" ? topic : undefined}
          close={() => setEditing(null)}
          onCreated={(id) => app.setLibraryView(topicView(id))}
        />
      )}
    </section>
  );
}
