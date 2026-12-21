export interface Identity {
  repo: string;
  id: string;
}

export interface Task extends Identity {
  status: 'active' | 'blocked' | 'done';
  summary: string;
  updated: string;
  next?: string;
  workflow?: string;
  pinned?: boolean;
}

interface Evidence {
  updated: string;
  source?: 'user' | 'repository' | 'test' | 'monitoring';
  confidence?: 'verified' | 'user-confirmed';
}

export interface Service extends Evidence {
  name: string;
  repos: Record<string, string>;
  dependencies: string[];
}

export type KnowledgeKind = 'incident' | 'decision' | 'lesson' | 'architecture' | 'convention' | 'issue' | 'validation';

export interface Knowledge extends Evidence, Identity {
  kind: KnowledgeKind;
  summary: string;
  lesson: string;
  environment?: string;
  service?: string;
  basis?: string;
}

export type HistoryView = Knowledge & { derivedFrom?: string[] };
export type RecordItem = Task | Service | Knowledge;

export interface Digest {
  repo: string;
  ids: string[];
  revision: string;
  summary: string;
  lesson: string;
}

export interface WorkState {
  version: 1;
  tasks: Task[];
  preferences: string[];
  services: Service[];
  history: Knowledge[];
  digests?: Digest[];
  lastMaintenance?: string;
}

export interface Report {
  enabled: boolean;
  date?: string;
  preferences?: string[];
  active?: Task[];
  blocked?: Task[];
  done?: Task[];
  inProgressToday?: Task[];
  carriedOver?: Task[];
  services?: Service[];
  history?: HistoryView[];
  repeated?: { workflow: string; count: number }[];
  reviewCandidates?: number;
}
