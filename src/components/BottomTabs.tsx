import { Tab } from "../state/useAppData";
import { Icon } from "./Icon";

interface BottomTabsProps {
  tab: Tab;
  setTab(tab: Tab): void;
}

const tabs: [Tab, string][] = [
  ["notes", "Inbox"],
  ["library", "Library"],
  ["tasks", "Tasks"],
  ["projects", "Projects"],
  ["more", "More"],
];

export function BottomTabs({ tab, setTab }: BottomTabsProps) {
  return (
    <nav className="tabs" aria-label="Main navigation">
      {tabs.map(([id, label]) => (
        <button
          key={id}
          aria-current={tab === id ? "page" : undefined}
          className={tab === id ? "active" : ""}
          onClick={() => setTab(id)}
        >
          <Icon name={id} />
          {label}
        </button>
      ))}
    </nav>
  );
}
