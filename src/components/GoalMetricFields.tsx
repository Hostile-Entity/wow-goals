import { useId } from "react";
import { uid } from "../db";
import { GoalMetric } from "../types";
import { Icon } from "./Icon";

/** Each metric is a name, its two numbers, and whether it is the one shown on the goal. */
export function GoalMetricFields({ metrics, primary, onChange, onPrimaryChange }: {
  metrics: GoalMetric[];
  primary: string;
  onChange(metrics: GoalMetric[]): void;
  onPrimaryChange(id: string): void;
}) {
  const primaryName = useId();
  const update = (id: string, patch: Partial<GoalMetric>) =>
    onChange(metrics.map((metric) => metric.id === id ? { ...metric, ...patch } : metric));
  function remove(id: string) {
    const next = metrics.filter((metric) => metric.id !== id);
    onChange(next);
    if (primary === id) onPrimaryChange(next[0].id);
  }
  return (
    <section className="goal-metrics" aria-label="Metrics">
      <div className="section-head">
        <h4>Metrics <span>{metrics.length}</span></h4>
        <button
          type="button"
          aria-label="Add metric"
          onClick={() => onChange([
            ...metrics, { id: uid("metric"), name: "Metric", current: 0, target: 10 },
          ])}
        >
          <Icon name="plus" />Metric
        </button>
      </div>
      {metrics.map((metric) => (
        <div className="card metric-fields" key={metric.id}>
          <div className="metric-name">
            <input
              aria-label="Metric name"
              placeholder="Metric name"
              value={metric.name}
              onChange={(event) => update(metric.id, { name: event.target.value })}
              required
            />
            {metrics.length > 1 && (
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove metric ${metric.name}`}
                title="Remove metric"
                onClick={() => remove(metric.id)}
              >
                <Icon name="trash" />
              </button>
            )}
          </div>
          <div className="field-pair">
            <label className="inline-select">
              <span className="field-label">Current value</span>
              <input
                type="number"
                step="any"
                value={metric.current}
                onChange={(event) => update(metric.id, { current: event.target.valueAsNumber })}
                required
              />
            </label>
            <label className="inline-select">
              <span className="field-label">Target value</span>
              <input
                type="number"
                step="any"
                min="0.000001"
                value={metric.target}
                onChange={(event) => update(metric.id, { target: event.target.valueAsNumber })}
                required
              />
            </label>
          </div>
          {metrics.length > 1 && (
            <label className="metric-primary">
              <input
                type="radio"
                name={primaryName}
                checked={primary === metric.id}
                onChange={() => onPrimaryChange(metric.id)}
              />
              Show on the goal
            </label>
          )}
        </div>
      ))}
    </section>
  );
}
