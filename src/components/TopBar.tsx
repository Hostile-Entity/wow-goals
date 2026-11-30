import { Tab } from "../state/useAppData";
import { Icon, Ribbon } from "./Icon";

interface TopBarProps {
  tab: Tab;
  title: string;
  subtitle: string;
  /** Adds the topic's ribbon to its page. */
  topicTone?: string;
  onOpenSearch(): void;
  onOpenSettings(): void;
}

export function TopBar({ tab, title, subtitle, topicTone, onOpenSearch, onOpenSettings }: TopBarProps) {
  return (
    <header className="topbar">
      <span className="portrait"><Icon name={tab} /></span>
      <div className={`topbar-text ${topicTone ?? ""}`}>
        <h1>{topicTone && <Ribbon />}<span>{title}</span></h1>
        <p>{subtitle}</p>
      </div>
      <div className="topbar-actions">
        <button className="icon-button" onClick={onOpenSearch} aria-label="Search" title="Search">
          <Icon name="search" />
        </button>
        <button
          className="icon-button"
          onClick={onOpenSettings}
          aria-label="Open app settings"
          title="Settings"
        >
          <Icon name="settings" />
        </button>
      </div>
    </header>
  );
}
