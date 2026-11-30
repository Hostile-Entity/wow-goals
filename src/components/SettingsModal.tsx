import { ReactNode, useId, useRef, useState } from "react";
import { formatDateTime } from "../state/dates";
import { weekdays } from "../state/review";
import { ChoiceRow } from "./ChoiceRow";
import { Dialog } from "./Dialog";
import { Icon, IconName } from "./Icon";
import { useAction } from "./useAction";

type SafetyCopy = "pre-v2" | "pre-v3" | "pre-v4" | "pre-v5" | "pre-v6" | "pre-v7" | "pre-import";

interface SettingsModalProps {
  lastBackupAt?: string;
  backupDue: boolean;
  exportSafetySnapshot(which: SafetyCopy): Promise<void>;
  showDebugTools: boolean;
  setShowDebugTools(next: boolean): void;
  swVersion: string;
  logicalDay: string;
  logicalOffset: number;
  dayStartHour: number;
  reviewDay: number;
  soundVolume: number;
  showStatus: boolean;
  theme: "light" | "wow";
  isCheckingUpdate: boolean;
  isApplyingUpdate: boolean;
  closeSettingsPopup(): void;
  checkForUpdates(): Promise<void>;
  exportData(): Promise<void>;
  importData(file: File): Promise<unknown>;
  deleteAllData(): Promise<void>;
  decrementLogicalDay(): Promise<void>;
  incrementLogicalDay(): Promise<void>;
  resetLogicalDayToToday(): Promise<void>;
  setLogicalDay(day: string): Promise<void>;
  setDayStartHour(hour: number): Promise<void>;
  setReviewDay(day: number): Promise<void>;
  setSoundVolume(volume: number): Promise<void>;
  setShowStatus(next: boolean): Promise<void>;
  setTheme(next: "light" | "wow"): Promise<void>;
  openCompleteLog(): void;
}

const themeOptions = [
  { value: "light", label: "Light" },
  { value: "wow", label: "WOW" },
] as const;

const hours = Array.from({ length: 24 }, (_, hour) => hour);

const safetyCopies: readonly { value: SafetyCopy; label: string }[] = [
  { value: "pre-import", label: "Before the last restore" },
  { value: "pre-v7", label: "Before routines were removed" },
  { value: "pre-v6", label: "Before the Library upgrade" },
  { value: "pre-v5", label: "Before the status upgrade" },
  { value: "pre-v4", label: "Before the interface upgrade" },
  { value: "pre-v2", label: "Before the first upgrade" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section className="settings-section" aria-labelledby={titleId}>
      <h4 id={titleId} className="field-label">{title}</h4>
      {children}
    </section>
  );
}

/** A setting that does something when tapped. */
function ActionRow({ icon, label, detail, value, arrow, className = "", ...button }: {
  icon: IconName;
  label: string;
  /** A quiet second line. */
  detail?: string;
  /** Shown on the right. */
  value?: ReactNode;
  arrow?: IconName;
  className?: string;
  disabled?: boolean;
  "aria-expanded"?: boolean;
  "aria-haspopup"?: "dialog";
  onClick(): void;
}) {
  const detailId = useId();
  return (
    <button
      type="button"
      className={`settings-row ${className}`}
      aria-describedby={detail ? detailId : undefined}
      {...button}
    >
      <Icon name={icon} />
      <span className="settings-row-text">
        {label}
        {detail && <span id={detailId} className="meta" aria-hidden="true">{detail}</span>}
      </span>
      {value && <span className="meta">{value}</span>}
      {arrow && <Icon name={arrow} />}
    </button>
  );
}

export function SettingsModal({
  lastBackupAt,
  backupDue,
  exportSafetySnapshot,
  showDebugTools,
  setShowDebugTools,
  swVersion,
  logicalDay,
  logicalOffset,
  dayStartHour,
  reviewDay,
  soundVolume,
  showStatus,
  theme,
  isCheckingUpdate,
  isApplyingUpdate,
  closeSettingsPopup,
  checkForUpdates,
  exportData,
  importData,
  deleteAllData,
  decrementLogicalDay,
  incrementLogicalDay,
  resetLogicalDayToToday,
  setLogicalDay,
  setDayStartHour,
  setReviewDay,
  setSoundVolume,
  setShowStatus,
  setTheme,
  openCompleteLog,
}: SettingsModalProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const action = useAction();
  const [info, setInfo] = useState("");
  const [showSafetyCopies, setShowSafetyCopies] = useState(false);

  return (
    <Dialog
      title="Settings"
      className="entity-detail"
      close={closeSettingsPopup}
      busy={action.pending}
      // Always visible, because most of these actions are further down.
      footer={action.error ? <p className="action-error" role="alert">{action.error}</p>
        : info && <p role="status">{info}</p>}
    >
      <ChoiceRow
        label="Theme"
        options={themeOptions}
        value={theme}
        onChange={(next) => void action.run(() => setTheme(next))}
      />

      <Section title="Preferences">
        <div className="settings-group">
          <label className="settings-row">
            <span className="settings-row-text">Show status on cards</span>
            <input
              type="checkbox"
              checked={showStatus}
              onChange={(event) => {
                const next = event.target.checked;
                void action.run(() => setShowStatus(next));
              }}
            />
          </label>
          <label className="settings-row settings-select">
            <span className="settings-row-text">New day starts at</span>
            <select
              value={dayStartHour}
              onChange={(event) => {
                const hour = Number(event.target.value);
                void action.run(() => setDayStartHour(hour));
              }}
            >
              {hours.map((hour) => (
                <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>
              ))}
            </select>
            <Icon name="down" />
          </label>
          <label className="settings-row settings-select">
            <span className="settings-row-text">Weekly review reminder</span>
            <select
              value={reviewDay}
              onChange={(event) => {
                const day = Number(event.target.value);
                void action.run(() => setReviewDay(day));
              }}
            >
              {weekdays.map((name, day) => <option key={name} value={day}>{name}</option>)}
            </select>
            <Icon name="down" />
          </label>
          <div className="settings-row">
            <span>Button sounds</span>
            <input
              className="settings-volume-slider"
              type="range"
              aria-label="Button click volume"
              min={0}
              max={100}
              value={soundVolume}
              onChange={(e) => {
                void action.run(() =>
                  setSoundVolume(Number(e.currentTarget.value)),
                );
              }}
            />
            <span className="meta settings-volume-value">
              {soundVolume === 0 ? "Muted" : `${soundVolume}%`}
            </span>
          </div>
        </div>
      </Section>

      <Section title="Backup">
        <div className="settings-group">
          <ActionRow
            icon="download"
            label="Export data"
            detail={!lastBackupAt ? "No backup yet"
              : `Last export: ${formatDateTime(lastBackupAt)}${backupDue ? " · Backup due" : ""}`}
            disabled={action.pending}
            onClick={() => void action.run(exportData)}
          />
          <ActionRow
            icon="upload"
            label="Import data"
            detail="Replaces your current data"
            disabled={action.pending}
            onClick={() => importInputRef.current?.click()}
          />
          <ActionRow
            icon="history"
            label="Safety copies"
            arrow="right"
            aria-haspopup="dialog"
            onClick={() => setShowSafetyCopies(true)}
          />
        </div>
        <p className="meta">
          Your data is stored only in this browser, and installing the app
          doesn’t back it up. Export it regularly and keep the file somewhere safe.
        </p>
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (file) {
              setInfo("");
              void action.run(
                () => importData(file),
                () => setInfo("Backup restored successfully."),
              );
            }
            e.currentTarget.value = "";
          }}
        />
      </Section>

      <Section title="App">
        <div className="settings-group">
          <ActionRow
            icon="refresh"
            label={isApplyingUpdate ? "Applying update…"
              : isCheckingUpdate ? "Checking for update…"
                : "Check for update"}
            value={<><span className="visually-hidden">Version </span>{swVersion}</>}
            disabled={isCheckingUpdate || isApplyingUpdate}
            onClick={() => void checkForUpdates()}
          />
          <ActionRow icon="log" label="Complete log" arrow="right" onClick={openCompleteLog} />
          <ActionRow
            icon="tool"
            label="Debug tools"
            arrow="down"
            aria-expanded={showDebugTools}
            onClick={() => setShowDebugTools(!showDebugTools)}
          />
          {showDebugTools && (
            <div className="settings-debug">
              <p className="meta">
                Logical day: {logicalDay} (offset{" "}
                {logicalOffset >= 0 ? `+${logicalOffset}` : logicalOffset})
              </p>
              <div className="settings-debug-actions">
                <button onClick={() => void action.run(decrementLogicalDay)}>-1 day</button>
                <button onClick={() => void action.run(incrementLogicalDay)}>+1 day</button>
                <button onClick={() => void action.run(resetLogicalDayToToday)}>Today</button>
                <button
                  onClick={() => {
                    const day = window.prompt(
                      "Set logical day YYYY-MM-DD",
                      logicalDay,
                    );
                    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day))
                      void action.run(() => setLogicalDay(day));
                  }}
                >
                  Set date
                </button>
              </div>
            </div>
          )}
        </div>
      </Section>

      <div className="settings-group">
        <ActionRow
          icon="trash"
          label="Delete all data"
          className="danger"
          disabled={action.pending}
          onClick={() => void action.run(deleteAllData)}
        />
      </div>

      {showSafetyCopies && (
        <Dialog title="Safety copies" className="bottom-menu" close={() => setShowSafetyCopies(false)}>
          <p className="meta">
            The app keeps a copy of your data before a restore and before some
            upgrades. Choose one to export.
          </p>
          <div className="menu-actions">
            {safetyCopies.map(({ value, label }) => (
              <button
                key={value}
                disabled={action.pending}
                onClick={() => {
                  // Errors appear in Settings, behind this menu.
                  setShowSafetyCopies(false);
                  void action.run(() => exportSafetySnapshot(value));
                }}
              >
                <Icon name="download" />{label}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
