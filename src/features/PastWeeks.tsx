import {
  Fragment,
  TouchEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  addDays,
  formatWeekLabel,
  getWeekDays,
  startOfWeek,
  toDayString,
  toWeekKey,
} from "../db";
import {
  DailyCompletion,
  EventLog,
  Project,
  WeeklyReview,
} from "../types";
import { historicalProjects, projectProgressByDay } from "../state/history";

interface PastWeeksProps {
  logicalDay: string;
  dayStartHour: number;
  projects: Project[];
  completions: DailyCompletion[];
  reviews: WeeklyReview[];
  logs: EventLog[];
}

/** The checklist that reviews had before they used current data. */
const checklist = [
  ["goalsChecked", "Goals reviewed"],
  ["inboxCleared", "Notes cleaned"],
  ["tasksPrioritized", "Tasks prioritized"],
  ["weekPlanned", "Week planned"],
] as const;

function buildTrackedStartDay(
  logicalDay: string,
  completions: DailyCompletion[],
  reviews: WeeklyReview[],
  logs: EventLog[],
  projects: Project[],
): string {
  const dayCandidates = [logicalDay];

  for (const completion of completions) {
    dayCandidates.push(toDayString(completion.completedAt));
    if (completion.date) dayCandidates.push(completion.date);
  }
  for (const review of reviews) {
    dayCandidates.push(toDayString(review.createdAt));
  }
  for (const log of logs) {
    dayCandidates.push(toDayString(log.at));
  }
  for (const project of projects) {
    dayCandidates.push(toDayString(project.createdAt));
  }

  return dayCandidates.sort((a, b) => a.localeCompare(b))[0] ?? logicalDay;
}

/** Older saved reviews, which can't be changed, and what was completed each day. */
export function PastWeeks({
  logicalDay,
  dayStartHour,
  projects,
  completions,
  reviews,
  logs,
}: PastWeeksProps) {
  const trackedStartDay = useMemo(
    () =>
      buildTrackedStartDay(
        logicalDay,
        completions,
        reviews,
        logs,
        projects,
      ),
    [logicalDay, completions, reviews, logs, projects],
  );
  const firstWeekStart = startOfWeek(trackedStartDay);
  const currentWeekKey = toWeekKey(logicalDay);
  const currentWeekStart = startOfWeek(logicalDay);

  const weekKeys = useMemo(() => {
    const weeks: string[] = [];
    let cursor = firstWeekStart;
    while (cursor.localeCompare(currentWeekStart) <= 0) {
      weeks.push(toWeekKey(cursor));
      cursor = addDays(cursor, 7);
    }
    return weeks;
  }, [firstWeekStart, currentWeekStart]);

  const [selectedWeek, setSelectedWeek] = useState(currentWeekKey);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (!weekKeys.includes(selectedWeek)) {
      setSelectedWeek(currentWeekKey);
    }
  }, [weekKeys, selectedWeek, currentWeekKey]);

  const selectedReview = useMemo(
    () => reviews.find((review) => review.weekKey === selectedWeek),
    [reviews, selectedWeek],
  );

  const weekDays = useMemo(() => getWeekDays(selectedWeek), [selectedWeek]);
  const dayLabels = weekDays.map((day) => Number(day.slice(8, 10)).toString());
  const selectedWeekIndex = Math.max(0, weekKeys.indexOf(selectedWeek));

  const taskCounts = useMemo(() => {
    const entries = weekDays.map((day) => [day, 0] as const);
    const counts = new Map<string, number>(entries);
    for (const completion of completions) {
      const day = completion.date;
      if (!counts.has(day)) continue;
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    return counts;
  }, [completions, weekDays, dayStartHour]);

  const projectProgress = useMemo(
    () => projectProgressByDay(logs, dayStartHour),
    [logs, dayStartHour],
  );
  const trackedProjects = useMemo(
    () =>
      historicalProjects(
        projects,
        new Set([
          ...projects
            .filter((project) => toDayString(project.createdAt) <= weekDays[6])
            .map((project) => project.id),
          ...[...projectProgress]
            .filter(([, days]) => weekDays.some((day) => days.has(day)))
            .map(([id]) => id),
        ]),
        logs,
      ),
    [projects, projectProgress, weekDays, logs],
  );

  const projectTodoDoneMap = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    for (const project of trackedProjects) {
      map.set(project.id, new Map(weekDays.map((day) => [day, 0] as const)));
    }
    for (const [id, counts] of projectProgress)
      for (const [day, count] of counts)
        if (weekDays.includes(day)) map.get(id)?.set(day, count);
    return map;
  }, [trackedProjects, projectProgress, weekDays]);

  function goToPrevWeek(): void {
    if (selectedWeekIndex <= 0) return;
    setSelectedWeek(weekKeys[selectedWeekIndex - 1]);
  }

  function goToNextWeek(): void {
    if (selectedWeekIndex >= weekKeys.length - 1) return;
    setSelectedWeek(weekKeys[selectedWeekIndex + 1]);
  }

  function handleTouchStart(e: TouchEvent<HTMLElement>): void {
    touchStartX.current = e.changedTouches[0]?.clientX ?? null;
  }

  function handleTouchEnd(e: TouchEvent<HTMLElement>): void {
    const startX = touchStartX.current;
    const endX = e.changedTouches[0]?.clientX;
    touchStartX.current = null;
    if (startX === null || typeof endX !== "number") return;
    const delta = endX - startX;
    if (delta <= -40) goToNextWeek();
    if (delta >= 40) goToPrevWeek();
  }

  return (
    <section
      className="review-past-weeks"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="review-week-header">
        <button
          type="button"
          onClick={goToPrevWeek}
          disabled={selectedWeekIndex <= 0}
        >
          Prev
        </button>
        <h3>{formatWeekLabel(selectedWeek)}</h3>
        <button
          type="button"
          onClick={goToNextWeek}
          disabled={selectedWeekIndex >= weekKeys.length - 1}
        >
          Next
        </button>
      </div>
      <p className="meta">
        Completion days are saved when recorded; changing your day boundary does
        not rewrite history. Project counts show net TODO changes, including
        unchecks.
      </p>

      {selectedReview && (
        <section className="card review-saved" aria-label="Saved review">
          {selectedReview.note && <p>{selectedReview.note}</p>}
          <p className="meta">
            {checklist.filter(([key]) => selectedReview[key]).map(([, label]) => label).join(" · ")
              || "Nothing was ticked."}
          </p>
        </section>
      )}

      <div className="review-grid-wrap">
        <div className="review-grid">
          <div className="review-grid-head" />
          {dayLabels.map((label, index) => (
            <div
              key={`day-head-${weekDays[index]}`}
              className="review-grid-head"
            >
              {label}
            </div>
          ))}

          <div className="review-grid-label">Tasks completed</div>
          {weekDays.map((day) => (
            <div
              key={`task-${day}`}
              className="review-grid-cell review-grid-value"
            >
              {taskCounts.get(day) ?? 0}
            </div>
          ))}

          {trackedProjects.map((project) => (
            <Fragment key={`project-row-${project.id}`}>
              <div
                key={`project-label-${project.id}`}
                className="review-grid-label"
              >
                <span
                  className="review-label-text"
                  title={`${project.title} TODOs`}
                >
                  {project.title} TODOs
                </span>
              </div>
              {weekDays.map((day) => (
                <div
                  key={`project-${project.id}-${day}`}
                  className="review-grid-cell review-grid-value"
                >
                  {projectTodoDoneMap.get(project.id)?.get(day) ?? 0}
                </div>
              ))}
            </Fragment>
          ))}
        </div>
      </div>
    </section>
  );
}
