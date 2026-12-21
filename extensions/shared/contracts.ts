export interface Task {
  repo: string;
  id: string;
  summary: string;
  updated: string;
  next?: string;
  lifecycle: string;
}

type Group = 'active' | 'blocked' | 'done' | 'inProgressToday' | 'carriedOver';
export type TaskReport = { enabled: boolean } & Partial<Record<Group, Task[]>>;
export type Counts = Partial<Record<'active' | 'blocked' | 'done' | 'stale', number>>;

interface Service {
  name: string;
  repos: Record<string, string>;
  dependencies: string[];
  lifecycle: string;
}

interface History {
  repo: string;
  kind: string;
  source?: string;
  lesson: string;
  basis?: string;
  observations?: Pick<Task, 'id' | 'summary' | 'updated'>[];
}

export interface Selection {
  repo: string;
  active: Task[];
  blocked: Task[];
  preferences: string[];
  services: Service[];
  history: History[];
}

export interface Hint {
  role: 'custom';
  customType: string;
  display: false;
  timestamp: number;
  content: string;
}

type OptionalReport<T> = { enabled: false } | ({ enabled: true } & T);

export interface WorkResults {
  status: string;
  briefing: string;
  dashboard: Counts;
  'resume-work': TaskReport;
  'wrap-up': TaskReport;
  today: OptionalReport<{ repeated: { workflow: string; count: number }[] }>;
  health: OptionalReport<{ due: boolean; counts: { stale: number; unverified: number; quarantined: number } }>;
  catalog: { services?: Service[] };
  history: { history?: (History & Task)[] };
  select: OptionalReport<Selection>;
  maintain: unknown;
  profile: unknown;
  forget: unknown;
  checkpoint: unknown;
  complete: unknown;
}
