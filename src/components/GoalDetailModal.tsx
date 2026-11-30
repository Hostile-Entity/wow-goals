import { lazy, Suspense, useEffect, useState } from "react";
import { AppData } from "../state/useAppData";
import { EntityType, Goal } from "../types";
import { isOpen } from "../state/lifecycle";
import { Dialog } from "./Dialog";
import { EntityMore } from "./EntityMore";
import { LinkRow } from "./LinkRow";
import { useAction } from "./useAction";
import { ConversionContext, ConversionNotice } from "./ConversionNotice";

const GoalMetricChartsModal = lazy(() => import("./GoalMetricChartsModal")
  .then(({ GoalMetricChartsModal }) => ({ default: GoalMetricChartsModal })));

export function GoalDetailModal({
  goal,
  app,
  edit,
  open,
  close,
  conversion,
}: {
  goal: Goal;
  app: AppData;
  edit(): void;
  open(type: EntityType, id: string): void;
  close(): void;
  conversion?: ConversionContext;
}) {
  const [charts, setCharts] = useState(false);
  const { setWantsChartHistory } = app;
  useEffect(() => {
    if (!charts) return;
    setWantsChartHistory(true);
    return () => setWantsChartHistory(false);
  }, [charts, setWantsChartHistory]);
  const [value, setValue] = useState(String(app.primaryMetric(goal).current));
  const action = useAction();
  const primary = app.primaryMetric(goal);
  const dirty = !value.trim() || Number(value) !== primary.current;
  const guard = () =>
    !dirty || window.confirm("Discard the unsaved metric value?");
  const linked = [
    ...app.state.projects.map((row) => ({ ...row, type: "project" as const })),
    ...app.state.tasks.map((row) => ({ ...row, type: "task" as const })),
  ].filter((row) => row.goalId === goal.id);
  return (
    <Dialog
      title={goal.title}
      className="entity-detail"
      close={close}
      dirty={dirty}
      busy={action.pending || app.busy}
      footer={
        <div className="editor-actions">
          <button type="button" onClick={() => { if (guard()) edit(); }}>Edit goal</button>
          <button type="button" onClick={() => setCharts(true)}>Chart history</button>
          <EntityMore type="goal" entity={goal} app={app} action={action} guard={guard} />
        </div>
      }
    >
      <ConversionNotice context={conversion} beforeAction={guard} />
      {goal.description && <p className="entity-description">{goal.description}</p>}
      <p className="meta">{app.statusLabel(goal)}</p>
      {action.error && <p role="alert" className="action-error">{action.error}</p>}
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          void action.run(() =>
            app.updateEntity("goal", goal.id, (row: Goal) => ({
              ...row,
              metrics: row.metrics.map((metric) =>
                metric.id === primary.id
                  ? { ...metric, current: Number(value) }
                  : metric,
              ),
            })),
          );
        }}
      >
        <label className="inline-select">
          <span className="field-label">{primary.name} (target {primary.target})</span>
          <input
            aria-label="Primary metric value"
            type="number"
            step="any"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            required
          />
        </label>
        <button disabled={action.pending}>Update value</button>
      </form>
      <details>
        <summary>All metrics ({goal.metrics.length})</summary>
        {goal.metrics.map((metric) => (
          <p key={metric.id}>
            {metric.name}: {metric.current}/{metric.target}
          </p>
        ))}
      </details>
      <h4>Open linked work ({linked.filter(isOpen).length})</h4>
      <div className="cards">
        {linked.filter(isOpen).map((row) => (
          <LinkRow
            key={row.id}
            title={row.title}
            detail={row.type === "project" ? "Project" : "Task"}
            onOpen={() => { if (guard()) open(row.type, row.id); }}
          />
        ))}
      </div>
      <details>
        <summary>
          Other linked work ({linked.filter((row) => !isOpen(row)).length})
        </summary>
        <div className="cards">
          {linked.filter((row) => !isOpen(row)).map((row) => (
            <LinkRow
              key={row.id}
              title={row.title}
              detail={app.statusLabel(row)}
              onOpen={() => { if (guard()) open(row.type, row.id); }}
            />
          ))}
        </div>
      </details>
      {charts && !app.logsReady && <p className="meta" role="status">Loading chart history…</p>}
      {charts && app.logsReady && (
        <Suspense fallback={<p className="meta" role="status">Loading charts…</p>}>
          <GoalMetricChartsModal
            goal={goal}
            logs={app.state.logs}
            dayStartHour={app.dayStartHour}
            close={() => setCharts(false)}
          />
        </Suspense>
      )}
    </Dialog>
  );
}
