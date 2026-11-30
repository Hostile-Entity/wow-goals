import { ReactNode, useMemo } from "react";
import {
  AppData,
  FilterKey,
  MoreTab as MoreTabId,
  getStatusBucket,
} from "../state/useAppData";
import { EntityType, Goal, Task } from "../types";
import { isOpen } from "../state/lifecycle";
import { Icon } from "../components/Icon";
import { ItemCard } from "../components/ItemCard";
import { ItemTimestamp } from "../components/ItemTimestamp";
import { Screen } from "../components/Screen";
import { ReviewTab } from "./ReviewTab";

interface MoreTabProps {
  app: AppData;
  onSort(): void;
  onAddTask(link: Pick<Task, "projectId" | "goalId">): void;
  onOpen(type: EntityType, id: string): void;
  moreTab: MoreTabId;
  setMoreTab(tab: MoreTabId): void;
  filteredGoals: AppData["filteredGoals"];
  showStatus: boolean;
  projects: AppData["state"]["projects"];
  tasks: AppData["state"]["tasks"];
  logicalDay: AppData["logicalDay"];
  dayStartHour: AppData["dayStartHour"];
  statusLabel: AppData["statusLabel"];
  onCreateGoal(): void;
  primaryMetric: AppData["primaryMetric"];
  renderFilterControl(key: FilterKey): ReactNode;
  onManageGoal(goal: Goal): void;
}

export function MoreTab({
  app,
  onSort,
  onAddTask,
  onOpen,
  moreTab,
  setMoreTab,
  filteredGoals,
  showStatus,
  projects,
  tasks,
  logicalDay,
  dayStartHour,
  statusLabel,
  onCreateGoal,
  primaryMetric,
  renderFilterControl,
  onManageGoal,
}: MoreTabProps) {
  const linkedProjectCountByGoal = useMemo(() => {
    const map = new Map<string, number>();
    for (const project of projects) {
      if (!project.goalId || !isOpen(project)) continue;
      map.set(project.goalId, (map.get(project.goalId) ?? 0) + 1);
    }
    return map;
  }, [projects]);
  const linkedTaskCountByGoal = useMemo(() => {
    const map = new Map<string, number>();
    for (const task of tasks) {
      if (!task.goalId || !isOpen(task)) continue;
      map.set(task.goalId, (map.get(task.goalId) ?? 0) + 1);
    }
    return map;
  }, [tasks]);
  return (
    <Screen key={moreTab} toolbar={<>
      <div className="more-tabs">
        {[
          ["review", "Review"],
          ["goals", "Goals"],
        ].map(([id, label]) => (
          <button
            key={id}
            className={moreTab === id ? "active" : ""}
            aria-pressed={moreTab === id}
            onClick={() => setMoreTab(id as MoreTabId)}
          >
            {label}
          </button>
        ))}
      </div>
      {moreTab === "goals" && (
        <div className="section-head">
          {renderFilterControl("goals")}
          <button onClick={onCreateGoal}><Icon name="plus" />New goal</button>
        </div>
      )}
    </>}>
      {moreTab === "goals" && (
          <div className="cards">
            {filteredGoals.map((goal) => {
              const pMetric = primaryMetric(goal);
              const bucket = getStatusBucket(goal);
              const cardToneClass =
                bucket === "in_progress"
                  ? "is-in-progress"
                  : bucket !== "active"
                    ? "is-dimmed"
                    : "";
              return (
                <ItemCard
                  key={goal.id}
                  type="goal"
                  entity={goal}
                  className={cardToneClass}
                  actions={
                    <button className="manage-btn" onClick={() => onManageGoal(goal)}><span>Open</span></button>
                  }
                  title={goal.title}
                  details={
                    <>
                      <span>
                        open linked:{" "}
                        {linkedProjectCountByGoal.get(goal.id) ?? 0} projects,{" "}
                        {linkedTaskCountByGoal.get(goal.id) ?? 0} tasks
                      </span>
                      {showStatus && <span>{statusLabel(goal)}</span>}
                    </>
                  }
                  date={<ItemTimestamp entity={goal} logicalDay={logicalDay} dayStartHour={dayStartHour} />}
                >
                  <div className="goal-metric-stack">
                    {[pMetric].map((metric) => {
                      const progress =
                        metric.target > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (metric.current / metric.target) * 100,
                              ),
                            )
                          : 0;
                      return (
                        <div key={metric.id} className="goal-metric-item">
                          <div className="tags entity-summary">
                            {metric.name}: {metric.current}/{metric.target}{" "}
                            ({progress}%)
                          </div>
                          <div className="bar">
                            <i style={{ width: `${progress}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </ItemCard>
              );
            })}
          </div>
      )}

      {moreTab === "review" && (
        <>
          <h3>Weekly Review</h3>
          <ReviewTab app={app} onSort={onSort} onAddTask={onAddTask} onOpen={onOpen} />
        </>
      )}
    </Screen>
  );
}
