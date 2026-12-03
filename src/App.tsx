import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { BottomTabs } from "./components/BottomTabs";
import { ConversionContext, ConversionNotice } from "./components/ConversionNotice";
import { NoteEditorModal } from "./components/NoteEditorModal";
import { EntityEditorModal } from "./components/EntityEditorModal";
import { Icon } from "./components/Icon";
import { FilterControl } from "./components/FilterControl";
import { SettingsModal } from "./components/SettingsModal";
import { TopBar } from "./components/TopBar";
import { NoteComposer } from "./components/NoteComposer";
import { UndoNotice } from "./components/UndoNotice";
import { SortGroups } from "./components/SortGroups";
import { SortGroup } from "./state/noteSuggestions";
import { ProjectDetailModal } from "./components/ProjectDetailModal";
import { GoalDetailModal } from "./components/GoalDetailModal";
import { EntityType, Note, Task } from "./types";
import { LibraryTab } from "./features/LibraryTab";
import { MoreTab } from "./features/MoreTab";
import { NotesTab } from "./features/NotesTab";
import { ProjectsTab } from "./features/ProjectsTab";
import { SearchTab } from "./features/SearchTab";
import { screenHeader } from "./state/screenHeader";
import { SearchResultItem, searchScope } from "./state/search";
import { useSearch } from "./state/useSearch";
import { TasksTab } from "./features/TasksTab";
import { FilterKey, useAppData } from "./state/useAppData";
import "./styles/layout.css";
import "./styles/components.css";
import "./styles/features.css";

type EditorTarget = {
  mode: "create" | "edit";
  type: EntityType;
  id?: string;
  detail?: boolean;
  returnToNote?: string;
  /** The notes being sorted in a row. Kept here so any change to a note keeps the place. */
  sorting?: string[];
  /** Links a new task to the project or goal that needs it. */
  initialTask?: Pick<Task, "projectId" | "goalId">;
} | null;

type ConversionResult = { type: Exclude<EntityType, "note">; id: string; noteId: string };

function App() {
  const [editor, setEditor] = useState<EditorTarget>(null);
  const [lastConversion, setLastConversion] = useState<ConversionResult | null>(null);
  const [sortGroups, setSortGroups] = useState<SortGroup[] | null>(null);
  const [scrollTargetId, setScrollTargetId] = useState<string | null>(null);
  const [isLogView, setIsLogView] = useState(
    () => typeof window !== "undefined" && window.location.hash === "#/logs",
  );
  const app = useAppData(isLogView);
  const { tab, moreTab, libraryView, libraryTopicId } = app;
  const topicName = libraryTopicId && app.topicById.get(libraryTopicId)?.name;
  const screen = useMemo(
    () => searchScope({ tab, moreTab, libraryView, topicName }),
    [tab, moreTab, libraryView, topicName],
  );
  const search = useSearch(app.state, screen);
  const isSearchMode = search.isOpen;
  function editNote(id: string, sorting?: string[]) {
    setEditor({ mode: "edit", type: "note", id, sorting });
  }
  function closeEditor() {
    if (editor?.returnToNote) editNote(editor.returnToNote, editor.sorting);
    else setEditor(null);
  }
  /** Related notes first, then one note at a time. */
  function startSorting() {
    setLastConversion(null);
    if (app.activeNoteCount) setSortGroups(app.sortGroups());
  }
  function sortOneAtATime() {
    setSortGroups(null);
    const sorting = app.notesToSort();
    if (sorting.length) editNote(sorting[0], sorting);
  }
  function advanceInbox(id: string) {
    const sorting = editor?.sorting;
    const next = sorting
      ? sorting.slice(sorting.indexOf(id) + 1).find(app.stillNeedsSorting)
      : app.nextInboxNote(id)?.id;
    if (next) editNote(next, sorting);
    else setEditor(null);
  }
  function skipNote(id: string) {
    app.skipNote(id);
    advanceInbox(id);
  }
  function handleConverted(type: ConversionResult["type"], id: string, note: Note) {
    setLastConversion({ type, id, noteId: note.id });
    if (note.status === "inbox") advanceInbox(note.id);
    else setEditor({ mode: "edit", type, id, detail: type === "project" || type === "goal" });
  }
  const viewingResult = !!lastConversion && editor?.type === lastConversion.type && editor.id === lastConversion.id;
  const reviewing = app.tab === "more" && app.moreTab === "review";
  const home = reviewing ? "Review" : app.tab === "library" ? "Library" : "Inbox";
  const conversion: ConversionContext | undefined = lastConversion ? {
    open: viewingResult ? undefined : () => setEditor({
      mode: "edit",
      type: lastConversion.type,
      id: lastConversion.id,
      detail: lastConversion.type === "project" || lastConversion.type === "goal",
      returnToNote: editor?.type === "note" ? editor.id : undefined,
      sorting: editor?.sorting,
    }),
    back: () => {
      setLastConversion(null);
      if (viewingResult) {
        setEditor(null);
        if (home === "Inbox") app.showNote({ status: "inbox" });
      }
    },
    backLabel: `Back to ${home}`,
    undo: async () => {
      await app.undoTriage(lastConversion.noteId);
      setLastConversion(null);
      if (viewingResult) closeEditor();
    },
  } : undefined;
  const showConversion = !!conversion && !editor && !isSearchMode;
  const hasNotice = showConversion || !!app.undoAction;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const logScrollRef = useRef<HTMLDivElement>(null);
  function openEntity(type: EntityType, id: string) {
    setLastConversion(null);
    setEditor({
      mode: "edit",
      type,
      id,
      detail: type === "project" || type === "goal",
    });
  }

  const selectedNote =
    editor?.type === "note" && editor.id
      ? app.state.notes.find((n) => n.id === editor.id)
      : undefined;
  const selectedTask =
    editor?.type === "task" && editor.id
      ? app.state.tasks.find((t) => t.id === editor.id)
      : undefined;
  const selectedProject =
    editor?.type === "project" && editor.id
      ? app.state.projects.find((p) => p.id === editor.id)
      : undefined;
  const selectedGoal =
    editor?.type === "goal" && editor.id
      ? app.state.goals.find((g) => g.id === editor.id)
      : undefined;
  const selectedEntity =
    selectedNote ??
    selectedTask ??
    selectedProject ??
    selectedGoal;
  useEffect(() => {
    if (editor?.mode === "edit" && app.loaded && !selectedEntity)
      closeEditor();
  }, [selectedEntity, editor, app.loaded]);
  const logRowVirtualizer = useVirtualizer({
    count: app.state.logs.length,
    getScrollElement: () => logScrollRef.current,
    getItemKey: (index) => app.state.logs[index]?.id ?? index,
    estimateSize: () => 96,
    overscan: 8,
  });
  const logVirtualItems = logRowVirtualizer.getVirtualItems();

  useEffect(() => {
    const handleHashChange = () =>
      setIsLogView(window.location.hash === "#/logs");
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  useEffect(() => {
    if (!isSearchMode) return;
    const timer = window.setTimeout(() => {
      if (!searchInputRef.current) return;
      searchInputRef.current.focus();
      searchInputRef.current.select();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [isSearchMode]);

  useEffect(() => {
    if (!scrollTargetId || isSearchMode) return;

    let attempts = 0;
    let cancelled = false;

    const tryScroll = () => {
      if (cancelled) return;
      const target = document.getElementById(scrollTargetId);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        setScrollTargetId(null);
        return;
      }

      attempts += 1;
      if (attempts < 12) {
        window.requestAnimationFrame(tryScroll);
      } else {
        setScrollTargetId(null);
      }
    };

    const timer = window.setTimeout(
      () => window.requestAnimationFrame(tryScroll),
      45,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    scrollTargetId,
    isSearchMode,
    app.tab,
    app.moreTab,
    app.inboxNotes,
    app.libraryNotes,
    app.filteredTasks,
    app.filteredProjects,
    app.filteredGoals,
  ]);

  function renderFilterControl(key: FilterKey) {
    return (
      <FilterControl
        filterKey={key}
        current={app.filters[key]}
        isOpen={app.openFilterMenu === key}
        onToggle={() =>
          app.setOpenFilterMenu((prev) => (prev === key ? null : key))
        }
        onSelect={(option) => {
          app.selectFilter(key, option);
          app.setOpenFilterMenu(null);
        }}
      />
    );
  }

  function handleSearchSelect(result: SearchResultItem): void {
    search.close();
    setScrollTargetId(`item-${result.type}-${result.id}`);

    if (result.type === "note") {
      const note = app.state.notes.find((row) => row.id === result.id);
      if (note) app.showNote(note);
      return;
    }
    if (result.type === "task") {
      app.setTab("tasks");
      app.revealFilter("tasks");
      return;
    }
    if (result.type === "project") {
      app.setTab("projects");
      app.revealFilter("projects");
      return;
    }
    app.setTab("more");
    app.setMoreTab("goals");
    app.revealFilter("goals");
  }

  async function handleSaveTask(
    input: Parameters<typeof app.createTask>[0],
    revision?: string,
  ): Promise<void> {
    if (editor?.mode === "edit" && editor.id) {
      await app.updateEntity(
        "task",
        editor.id,
        (t) => ({ ...t, ...input }),
        revision,
      );
      return;
    }
    await app.createTask(input);
  }

  async function handleSaveProject(
    input: Parameters<typeof app.createProject>[0],
    revision?: string,
  ): Promise<void> {
    if (editor?.mode === "edit" && editor.id) {
      await app.updateEntity(
        "project",
        editor.id,
        (p) => ({ ...p, ...input }),
        revision,
      );
      return;
    }
    await app.createProject(input);
  }

  function handleOpenCompleteLog(): void {
    const url = new URL(window.location.href);
    url.hash = "/logs";
    window.open(url.toString(), "_blank", "noopener,noreferrer");
  }

  function handleCloseLogView(): void {
    window.close();
    window.location.hash = "";
  }

  async function handleSaveGoal(
    input: Parameters<typeof app.createGoal>[0],
    revision?: string,
  ): Promise<void> {
    if (editor?.mode === "edit" && editor.id) {
      await app.updateEntity(
        "goal",
        editor.id,
        (g) => {
          const nextMetrics =
            input.metrics && input.metrics.length > 0
              ? input.metrics.map((metric) => ({
                  id:
                    metric.id ||
                    `metric_${Date.now()}_${Math.random().toString(16).slice(2)}`,
                  name: metric.name.trim() || "Metric",
                  current: Number.isFinite(metric.current) ? metric.current : 0,
                  target: Number.isFinite(metric.target) ? metric.target : 10,
                }))
              : [
                  {
                    id: "metric_default",
                    name: "Progress",
                    current: 0,
                    target: 10,
                  },
                ];
          const primaryMetric =
            nextMetrics.find((metric) => metric.id === input.primaryMetricId) ??
            nextMetrics[0];

          return {
            ...g,
            title: input.title,
            description: input.description ?? "",
            metrics: nextMetrics,
            primaryMetricId: primaryMetric.id,
          };
        },
        revision,
      );
      return;
    }
    await app.createGoal(input);
  }

  if (!app.loaded)
    return (
      <div className="loading" aria-busy={!app.error} aria-label="Opening WowGoals">
        {app.error && (
          <section role="alert">
            <p>{app.error}</p>
            <p>
              Your local data has not been reset. Close other app windows if
              the upgrade is blocked.
            </p>
            <button onClick={() => void app.reloadAll()}>
              Retry opening data
            </button>
          </section>
        )}
      </div>
    );

  if (isLogView) {
    return (
      <div className="log-view-page">
        <section className="log-view-shell">
          <div className="card-top">
            <h2>Complete Log</h2>
            <button className="icon-button" aria-label="Close" onClick={handleCloseLogView}>
              <Icon name="close" />
            </button>
          </div>
          <div className="log-view-list cards" ref={logScrollRef}>
            {!app.logsReady && <p className="meta" role="status">{app.error || "Loading history…"}</p>}
            <div
              style={{
                height: logRowVirtualizer.getTotalSize(),
                position: "relative",
              }}
            >
              {logVirtualItems.map((virtualRow) => {
                const log = app.state.logs[virtualRow.index];
                if (!log) return null;
                return (
                  <div
                    key={virtualRow.key}
                    ref={logRowVirtualizer.measureElement}
                    data-index={virtualRow.index}
                    className="log-virtual-row"
                    style={{ transform: `translateY(${virtualRow.start}px)` }}
                  >
                    <article className="card log">
                      <div className="title">{log.action}</div>
                      <div className="tags">
                        {log.at.slice(0, 19).replace("T", " ")} |{" "}
                        {log.entityType} {log.entityId ?? ""}
                      </div>
                      <div>{log.detail}</div>
                    </article>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div
      className={`app ${app.canCapture && !isSearchMode ? "notes-mode" : ""} ${app.canCapture && app.isKeyboardVisible ? "keyboard-open" : ""} ${isSearchMode ? "search-mode" : ""} ${hasNotice ? "has-notice" : ""}`}
    >
      {isSearchMode ? (
        <SearchTab
          app={app}
          search={search}
          inputRef={searchInputRef}
          onSelect={handleSearchSelect}
        />
      ) : (
        <>
          <TopBar
            tab={app.tab}
            {...screenHeader(app)}
            onOpenSearch={() => {
              app.setOpenFilterMenu(null);
              search.open();
            }}
            onOpenSettings={() => app.setShowSettingsPopup(true)}
          />

            {app.error && (
              <div className="action-error" role="alert">
                {app.error}
                <button onClick={() => app.setError("")}>Dismiss</button>
              </div>
            )}
            {app.tab === "notes" && (
              <NotesTab
                app={app}
                ensureVisibleItemId={scrollTargetId}
                onManage={(note) => editNote(note.id)}
                onSort={startSorting}
                onReview={() => {
                  setLastConversion(null);
                  app.setTab("more");
                  app.setMoreTab("review");
                }}
              />
            )}

            {app.tab === "library" && (
              <LibraryTab
                app={app}
                filterControl={renderFilterControl("library")}
                ensureVisibleItemId={scrollTargetId}
                onManage={(note) => editNote(note.id)}
              />
            )}

            {app.tab === "tasks" && (
              <TasksTab
                app={app}
                filterControl={renderFilterControl("tasks")}
                onCreate={() => setEditor({ mode: "create", type: "task" })}
                onManage={(task) =>
                  setEditor({ mode: "edit", type: "task", id: task.id })
                }
              />
            )}

            {app.tab === "more" && (
              <MoreTab
                app={app}
                onSort={startSorting}
                onAddTask={(initialTask) =>
                  setEditor({ mode: "create", type: "task", initialTask })}
                onOpen={openEntity}
                moreTab={app.moreTab}
                setMoreTab={app.setMoreTab}
                filteredGoals={app.filteredGoals}
                showStatus={app.showStatus}
                projects={app.state.projects}
                tasks={app.state.tasks}
                logicalDay={app.logicalDay}
                dayStartHour={app.dayStartHour}
                statusLabel={app.statusLabel}
                onCreateGoal={() => setEditor({ mode: "create", type: "goal" })}
                primaryMetric={app.primaryMetric}
                renderFilterControl={renderFilterControl}
                onManageGoal={(goal) => openEntity("goal", goal.id)}
              />
            )}

            {app.tab === "projects" && (
                <ProjectsTab
                  filterControl={renderFilterControl("projects")}
                  onCreate={() => setEditor({ mode: "create", type: "project" })}
                  dayStartHour={app.dayStartHour}
                  filteredProjects={app.filteredProjects}
                  goals={app.state.goals}
                  logicalDay={app.logicalDay}
                  showStatus={app.showStatus}
                  statusLabel={app.statusLabel}
                  nextProjectTasks={app.nextProjectTasks}
                  onOpenTask={(id) => openEntity("task", id)}
                  onManage={(project) => openEntity("project", project.id)}
                />
            )}
        </>
      )}

      {app.canCapture && !isSearchMode && <NoteComposer app={app} />}
      {hasNotice && (
        <div className="bottom-notices">
          {showConversion && <ConversionNotice context={conversion} />}
          <UndoNotice app={app} />
        </div>
      )}

      {app.showSettingsPopup && (
        <SettingsModal
          lastBackupAt={app.settings.lastBackupAt}
          backupDue={app.backupDue}
          exportSafetySnapshot={app.exportSafetySnapshot}
          showDebugTools={app.showDebugTools}
          setShowDebugTools={(next) => app.setShowDebugTools(next)}
          swVersion={app.swVersion}
          logicalDay={app.logicalDay}
          logicalOffset={app.logicalOffset}
          dayStartHour={app.dayStartHour}
          reviewDay={app.reviewDay}
          soundVolume={app.soundVolume}
          showStatus={app.showStatus}
          theme={app.theme}
          isCheckingUpdate={app.isCheckingUpdate}
          isApplyingUpdate={app.isApplyingUpdate}
          closeSettingsPopup={app.closeSettingsPopup}
          checkForUpdates={app.checkForUpdates}
          exportData={app.exportData}
          importData={app.importData}
          deleteAllData={app.deleteAllData}
          decrementLogicalDay={app.decrementLogicalDay}
          incrementLogicalDay={app.incrementLogicalDay}
          resetLogicalDayToToday={app.resetLogicalDayToToday}
          setLogicalDay={app.setLogicalDay}
          setDayStartHour={app.setDayStartHour}
          setReviewDay={app.setReviewDay}
          setSoundVolume={app.setSoundVolume}
          setShowStatus={app.setShowStatus}
          setTheme={app.setTheme}
          openCompleteLog={handleOpenCompleteLog}
        />
      )}

      {editor?.detail && selectedProject && (
        <ProjectDetailModal
          key={selectedProject.id}
          project={selectedProject}
          app={app}
          close={closeEditor}
          conversion={viewingResult ? conversion : undefined}
          edit={() => setEditor({ ...editor, detail: false })}
          openTask={(id) => openEntity("task", id)}
        />
      )}
      {editor?.detail && selectedGoal && (
        <GoalDetailModal
          key={selectedGoal.id}
          goal={selectedGoal}
          app={app}
          close={closeEditor}
          conversion={viewingResult ? conversion : undefined}
          edit={() => setEditor({ ...editor, detail: false })}
          open={openEntity}
        />
      )}
      {sortGroups && (
        <SortGroups
          app={app}
          groups={sortGroups}
          next={sortOneAtATime}
          close={() => setSortGroups(null)}
        />
      )}
      {editor && selectedNote && (
        <NoteEditorModal
          key={selectedNote.id}
          app={app}
          note={selectedNote}
          conversion={selectedNote.triagedTo ? undefined : conversion}
          onOpen={openEntity}
          onConverted={handleConverted}
          onInboxResolved={advanceInbox}
          sorting={editor.sorting?.includes(selectedNote.id) ? {
            position: editor.sorting.indexOf(selectedNote.id) + 1,
            total: editor.sorting.length,
            skip: () => skipNote(selectedNote.id),
            suggested: app.suggestTopics(selectedNote.id),
          } : undefined}
          close={closeEditor}
        />
      )}
      {editor && editor.type !== "note" && !editor.detail && (
        <EntityEditorModal
          key={`${editor.mode}-${editor.type}-${editor.id ?? "new"}`}
          app={app}
          onOpen={openEntity}
          conversion={viewingResult ? conversion : undefined}
          mode={editor.mode}
          type={editor.type}
          entity={selectedTask ?? selectedProject ?? selectedGoal}
          initialTask={editor.initialTask}
          goals={app.linkableGoals}
          projects={app.linkableProjects}
          onSaveTask={handleSaveTask}
          onSaveProject={handleSaveProject}
          onSaveGoal={handleSaveGoal}
          close={closeEditor}
        />
      )}

      {!isSearchMode && <BottomTabs tab={app.tab} setTab={(next) => {
        if (next !== app.tab) setLastConversion(null);
        app.setTab(next);
      }} />}
    </div>
  );
}

export default App;
