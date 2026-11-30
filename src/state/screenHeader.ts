import type { AppData } from "./useAppData";
import { formatFullDay } from "./dates";
import { FilterKey, filterLabel } from "./lifecycle";
import { topicTone } from "./topicColors";

const count = (total: number, one: string, adjective = "") =>
  `${total} ${adjective ? `${adjective} ` : ""}${one}${total === 1 ? "" : "s"}`;

/** The title and short count at the top of each screen. */
export function screenHeader(app: Pick<
  AppData,
  | "tab" | "moreTab" | "libraryView" | "libraryTopicId" | "topicById" | "filters" | "logicalDay"
  | "inboxNotes" | "libraryNotes" | "libraryCounts"
  | "filteredTasks" | "filteredProjects" | "filteredGoals"
>): { title: string; subtitle: string; topicTone?: string } {
  // Count what the current view shows, such as "3 planned projects".
  const inView = (key: FilterKey, total: number, one: string) => {
    const filter = app.filters[key];
    return count(total, one, filter === "all" ? "" : filterLabel(key, filter).toLowerCase());
  };
  switch (app.tab) {
    case "notes": {
      const total = app.inboxNotes.length;
      return { title: "Inbox", subtitle: total ? `${count(total, "note")} to sort` : "Nothing to sort" };
    }
    case "library": {
      const topic = app.libraryTopicId === undefined
        ? undefined : app.topicById.get(app.libraryTopicId);
      if (topic)
        return {
          title: topic.name,
          subtitle: count(app.libraryCounts.byTopic.get(topic.id) ?? 0, "note"),
          topicTone: topicTone(topic),
        };
      if (app.libraryView === "topics")
        return { title: "Library", subtitle: count(app.libraryCounts.all, "note", "saved") };
      return { title: "All notes", subtitle: inView("library", app.libraryNotes.length, "note") };
    }
    case "tasks":
      return { title: "Tasks", subtitle: inView("tasks", app.filteredTasks.length, "task") };
    case "projects":
      return { title: "Projects", subtitle: inView("projects", app.filteredProjects.length, "project") };
    default:
      return {
        title: "More",
        subtitle: app.moreTab === "goals"
          ? inView("goals", app.filteredGoals.length, "goal")
          : formatFullDay(app.logicalDay),
      };
  }
}
