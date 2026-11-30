export type EntityType = "note" | "task" | "project" | "goal";

export type ItemStatus =
  | "inbox"
  | "reference"
  | "open"
  | "doing"
  | "someday"
  | "done"
  | "planned"
  | "active"
  | "achieved"
  | "archived"
  // Legacy values are read only during migration; current lifecycles exclude them.
  | "processed"
  | "paused"
  | "discarded";

export interface BaseEntity {
  id: string;
  title: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  status: ItemStatus;
}

export type TopicColor =
  | "blue" | "orange" | "green" | "purple" | "red"
  | "teal" | "yellow" | "pink" | "brown" | "gray";

/** A flat label for notes. Projects are separate. */
export interface Topic {
  id: string;
  name: string;
  /** Missing on topics saved before colors existed. */
  color?: TopicColor;
  createdAt: string;
  updatedAt: string;
}

export interface Note extends BaseEntity {
  /** No duplicates. Order has no meaning. */
  topicIds: string[];
  /** Independent of status: an archived note remembers its pin. */
  pinned: boolean;
  triagedTo?: EntityType;
  triagedId?: string;
  triagePreviousStatus?: ItemStatus;
}

export interface Goal extends BaseEntity {
  metrics: GoalMetric[];
  primaryMetricId: string;
}

export interface GoalMetric {
  id: string;
  name: string;
  current: number;
  target: number;
}

export interface Project extends BaseEntity {
  goalId?: string;
  deadline?: string;
  /** Description remains the original newline TODO source; summary is prose. */
  summary: string;
  completedAt?: string;
}

export interface Task extends BaseEntity {
  goalId?: string;
  projectId?: string;
  deadline?: string;
  priority: number;
  postponedCount: number;
  lastPostponedAt?: string;
  /** Planned work date, independent of the deadline. */
  scheduledFor?: string;
  /** The note this task was made from. The note may since have been deleted. */
  sourceNoteId?: string;
  legacyPriority?: number;
}

export interface DailyCompletion {
  id: string;
  entityType: "task";
  entityId: string;
  date: string;
  completedAt: string;
}

export interface WeeklyReview {
  id: string;
  revision?: string;
  weekKey: string;
  inboxCleared: boolean;
  tasksPrioritized: boolean;
  weekPlanned: boolean;
  goalsChecked: boolean;
  note: string;
  createdAt: string;
}

export interface EventLog {
  id: string;
  at: string;
  action: string;
  entityType: string;
  entityId?: string;
  detail: string;
}

export interface AppSettings {
  id: "settings";
  dayOffset: number;
  dayStartHour: number;
  soundVolume: number;
  showStatus: boolean;
  theme: "light" | "wow";
  listDensity: "comfortable";
  /** Unused since schema 6, and always empty after that upgrade. */
  focusTaskIds: string[];
  lastBackupAt?: string;
  /** 0 is Sunday, which is also used when this is missing. */
  reviewDay?: number;
  /** The last day the review was done or its reminder was hidden. */
  reviewHandledOn?: string;
}

export interface AppStateData {
  notes: Note[];
  topics: Topic[];
  tasks: Task[];
  projects: Project[];
  goals: Goal[];
  completions: DailyCompletion[];
  reviews: WeeklyReview[];
  logs: EventLog[];
  settings: AppSettings;
}
