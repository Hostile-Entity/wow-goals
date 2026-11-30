import { ReactNode, useMemo } from "react";
import { AppData, formatDueLabel, getStatusBucket } from "../state/useAppData";
import { Project } from "../types";
import { Icon } from "../components/Icon";
import { ItemCard } from "../components/ItemCard";
import { ItemTimestamp } from "../components/ItemTimestamp";
import { Screen } from "../components/Screen";
import { ProjectNextTask } from "../components/ProjectNextTask";

interface Props {
  filterControl: ReactNode;
  onCreate(): void;
  dayStartHour: number;
  filteredProjects: AppData["filteredProjects"];
  goals: AppData["state"]["goals"];
  logicalDay: string;
  showStatus: boolean;
  statusLabel: AppData["statusLabel"];
  nextProjectTasks: AppData["nextProjectTasks"];
  onOpenTask(id: string): void;
  onManage(project: Project): void;
}
export function ProjectsTab({
  filterControl,
  onCreate,
  dayStartHour,
  filteredProjects,
  goals,
  logicalDay,
  showStatus,
  statusLabel,
  nextProjectTasks,
  onOpenTask,
  onManage,
}: Props) {
  const goalById = useMemo(
    () => new Map(goals.map((goal) => [goal.id, goal.title])),
    [goals],
  );
  return (
    <Screen toolbar={
      <div className="section-head">
        {filterControl}
        <button onClick={onCreate}><Icon name="plus" />New project</button>
      </div>
    }>
    <div className="cards">
      {!filteredProjects.length && (
        <p className="meta">
          No projects in this view. Create a project or change the filter to see
          history.
        </p>
      )}
      {filteredProjects.map((project) => {
        const bucket = getStatusBucket(project);
        return (
          <ItemCard
            key={project.id}
            type="project"
            entity={project}
            className={bucket === "in_progress" ? "is-in-progress" : bucket !== "active" ? "is-dimmed" : ""}
            actions={
              <button className="manage-btn" onClick={() => onManage(project)}><span>Open</span></button>
            }
            title={project.title}
            details={(showStatus || project.deadline || project.goalId) && (
              <>
                {project.deadline && <span>{formatDueLabel(project.deadline, logicalDay)}</span>}
                {project.goalId && <span>{goalById.get(project.goalId) ?? "Unknown goal"}</span>}
                {showStatus && <span>{statusLabel(project)}</span>}
              </>
            )}
            date={<ItemTimestamp entity={project} logicalDay={logicalDay} dayStartHour={dayStartHour} />}
          >
            <p className="project-summary">
              {project.summary || "No short description yet."}
            </p>
            {project.status === "active" && (
              <ProjectNextTask task={nextProjectTasks.get(project.id)} onOpen={onOpenTask} />
            )}
          </ItemCard>
        );
      })}
    </div>
    </Screen>
  );
}
