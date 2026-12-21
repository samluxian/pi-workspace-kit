import { projectHistory, shareLessons } from './curation.ts';
import type { Knowledge, RecordItem, Service, Task, WorkState } from './types.ts';
import { readFileSync } from 'node:fs';

const policyKeys = ['completedDays', 'activeReviewDays', 'blockedReviewDays', 'serviceReviewDays',
  'knowledgeReviewDays', 'conventionReviewDays', 'issueReviewDays', 'validationReviewDays',
  'archiveDays', 'maintenanceHours', 'contextBytes', 'reserveTokens'] as const;
export const policy: Record<typeof policyKeys[number], number> =
  JSON.parse(readFileSync(new URL('../config/memory-policy.json', import.meta.url), 'utf8'));
for (const key of policyKeys) {
  if (!Number.isSafeInteger(policy[key]) || policy[key] < 1) throw new Error('Invalid memory policy');
}
if (policy.contextBytes < 512 || policy.contextBytes > 2700 || policy.completedDays < 14) {
  throw new Error('Unsafe memory policy');
}
// Classification terms describe the question, not instructions to execute.
const engineering = new Map([
  ['architecture', { days: policy.knowledgeReviewDays, terms: ['架構', '設計', 'architecture', 'design'] }],
  ['convention', { days: policy.conventionReviewDays, terms: ['慣例', '規範', 'convention', 'conventions'] }],
  ['issue', { days: policy.issueReviewDays, terms: ['除錯', '問題', '錯誤', 'bug', 'debug', 'issue'] }],
  ['validation', { days: policy.validationReviewDays, terms: ['驗證', '測試', 'test', 'tests', 'testing', 'validate', 'validation'] }],
]);
export const historyKinds = ['incident', 'decision', 'lesson', ...engineering.keys()];

function reviewDays(item: RecordItem) {
  if ('repos' in item) return policy.serviceReviewDays;
  return ('kind' in item && engineering.get(item.kind)?.days) || policy.knowledgeReviewDays;
}

const day = 86400000;
const normalize = (text: string) => text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const noise = /^(?:ok(?:ay)?|yes|no|done|thanks?|test|todo|tbd|n\/a|null|好[的了]?|收到|測試|完成|謝謝|待辦|繼續|進度|下一步|verified progress|next action|\.{2,})[.!。！]*$/i;
const sensitive = /[\p{Cc}\p{Cf}]|-----BEGIN|:\/\/|(?:glpat-|github_pat_|gh[pousr]_|xox[baprs]-|AIza[\w-]{20}|AKIA[A-Z0-9]{16})|bearer\s+|(?:password|passwd|secret|token|authorization|cookie|api[_-]?key|private[_-]?key)\s*["']?\s*[:=]|[\w.+-]+@[\w.-]+\.\w+|[a-z0-9_-]{12,}\.[a-z0-9_-]{12,}\.[a-z0-9_-]{12,}/iu;
const speculative = /(?:可能是|猜測|不確定|尚未確認|推測|疑似|\b(?:maybe|probably|unverified|suspect(?:ed)?|hypothesis)\b)/i;

function safe(value: unknown): boolean {
  if (typeof value === 'string') return !sensitive.test(value.normalize('NFKC'));
  if (value && typeof value === 'object') return Object.values(value).every(safe);
  return true;
}

const rawOutput = /^(?:diff --git |@@ |traceback |[\[{]\s*"|(?:stdout|stderr|user|assistant|system):|(?:\d{4}-\d\d-\d\d[T ][\d:.+-]+Z?\s+)?\[?(?:warn|error|debug|info)\]?:?\s)/i;
const oneOff = /^(?:這次|今天先|暫時|僅限本次|just (?:this once|today)|for this (?:run|session)\b)/i;

export function useful(value: unknown): value is string {
  if (typeof value !== 'string' || !safe(value)) return false;
  const text = normalize(value);
  return text.length > 1 && !noise.test(text) && /[\p{L}\p{N}]/u.test(text) && !rawOutput.test(text);
}

export function preference(value: unknown) {
  return useful(value) && !oneOff.test(normalize(value));
}

// Proposed records pass this gate before structural validation.
export function admissible(item: Partial<Record<'preferences' | 'repos' | 'dependencies' | 'summary' | 'kind' |
  'lesson' | 'basis' | 'source' | 'status' | 'next', unknown>>) {
  if (!safe(item)) return false;
  if (item.preferences) return Array.isArray(item.preferences) && item.preferences.every(preference);
  if (item.repos) return Array.isArray(item.dependencies) && item.dependencies.length <= 32;
  if (!useful(item.summary)) return false;
  if (typeof item.kind === 'string' && engineering.has(item.kind)) {
    const facts = [item.summary, item.lesson, item.basis];
    if (!item.source || !facts.every(useful) || typeof item.basis !== 'string' || item.basis.length > 160 ||
        facts.some(text => oneOff.test(normalize(text)) || speculative.test(text))) return false;
    return unique(facts).length === facts.length;
  } else if (item.basis !== undefined) return false;
  if (item.kind) return useful(item.lesson) && normalize(item.summary) !== normalize(item.lesson)
    && !speculative.test(item.summary) && !speculative.test(item.lesson);
  if (item.status === 'done') return !speculative.test(item.summary);
  return useful(item.next) && normalize(item.summary) !== normalize(item.next);
}

export function unique(values: string[]) {
  return [...new Map(values.map(v => [normalize(v), v.trim()])).values()];
}

export function evidence(source: unknown) {
  if (source === 'user') return 'user-confirmed';
  if (typeof source === 'string' && ['repository', 'test', 'monitoring'].includes(source)) return 'verified';
  throw new Error('Knowledge requires an explicit source: user, repository, test or monitoring.');
}

export function lifecycle(item: RecordItem, now = Date.now()) {
  if (!admissible(item)) return 'quarantined';
  const age = (now - Date.parse(item.updated)) / day;
  if (age < 0) return 'stale';
  if ('status' in item && item.status === 'done') return !item.pinned && age >= policy.completedDays ? 'expired' : 'done';
  if ('status' in item) return age >= (item.status === 'blocked' ? policy.blockedReviewDays : policy.activeReviewDays)
    ? 'stale' : 'active';
  if (!item.source) return 'unverified';
  if (age >= policy.archiveDays) return 'archived';
  return age >= reviewDays(item) ? 'stale' : 'active';
}

// Count each task once. A stale open task needs review, not a second badge.
export function dashboardCounts(state: WorkState, now = Date.now()) {
  const today = new Date(now).toDateString();
  const counts = { active: 0, blocked: 0, done: 0, stale: 0 };
  for (const task of state.tasks) {
    const status = lifecycle(task, now);
    if (status === 'stale') counts.stale++;
    else if (status === 'active') counts[task.status]++;
    else if (status === 'done' && new Date(task.updated).toDateString() === today) counts.done++;
  }
  for (const records of [state.services, state.history]) {
    for (const row of records) if (lifecycle(row, now) === 'stale') counts.stale++;
  }
  return counts;
}

export function health(state: WorkState, now = Date.now()) {
  const counts = { active: 0, done: 0, stale: 0, archived: 0, expired: 0, unverified: 0, quarantined: 0 };
  for (const group of [state.tasks, state.services, state.history]) {
    for (const item of group) counts[lifecycle(item, now)]++;
  }
  counts.quarantined += state.preferences.filter(p => !preference(p)).length;
  return { enabled: true, counts, lastMaintenance: state.lastMaintenance ?? null,
    due: !state.lastMaintenance || now - Date.parse(state.lastMaintenance) >= policy.maintenanceHours * 3600000 };
}

// Only expired completed tasks are disposable. Stale and legacy knowledge remain searchable.
export function maintain(state: WorkState, now = Date.now()) {
  const before = health(state, now);
  if (!before.due) return { removed: 0, skipped: true };
  state.tasks = state.tasks.filter(t => lifecycle(t, now) !== 'expired');
  state.lastMaintenance = new Date(now).toISOString();
  return { removed: before.counts.expired, skipped: false };
}

// UTF-8 bytes are a deliberately conservative proxy for byte-based BPE tokenizers.
// Count the entire serialized result including JSON punctuation, never slice strings.
export function bounded(data: object, limit = policy.contextBytes) {
  const out: Record<string, unknown> = { ...data, truncated: true };
  const lists: [unknown[], unknown[]][] = [];
  for (const [key, value] of Object.entries(data)) {
    if (!Array.isArray(value)) continue;
    const kept: unknown[] = [];
    out[key] = kept;
    lists.push([kept, value]);
  }
  let omitted = false;
  const size = () => Buffer.byteLength(JSON.stringify(out));
  if (size() > limit) return { truncated: true };
  for (let i = 0; lists.some(([, items]) => i < items.length); i++) {
    for (const [kept, items] of lists) {
      if (i >= items.length) continue;
      kept.push(items[i]);
      if (size() > limit) {
        kept.pop();
        omitted = true;
      }
    }
  }
  if (!omitted) delete out.truncated;
  return out;
}

export function freshHistory(state: WorkState, repo: string, now = Date.now()) {
  const rows = state.history.filter(h => h.repo === repo && lifecycle(h, now) === 'active');
  return projectHistory(rows, state.digests);
}

// Preserve field order and separators: matching includes literal multi-word queries.
function searchText(item: Partial<Task & Knowledge & Service>) {
  return normalize([item.name, item.id, item.service, item.environment, item.workflow, item.summary,
    item.lesson, item.basis, item.next, ...(item.dependencies ?? [])].join(' '));
}

const categoryTerms = new Set([...engineering.values()].flatMap(category => category.terms));
const filler = new Set(['the', 'and', 'for', 'please', 'add', 'run', 'help', '幫我', '請幫', '一下']);

export function recall(state: WorkState, repo: string, terms: string[] = [], now = Date.now()) {
  const query = [...new Set(terms.map(normalize).filter(Boolean))];
  const subjects = query.filter(word => !categoryTerms.has(word) && !filler.has(word));
  const rank = (item: RecordItem) => {
    const text = searchText(item);
    const category = 'kind' in item ? engineering.get(item.kind) : undefined;
    // A specific topic must match the record, not just its category.
    // Keep category-only lookups useful for explicit broad requests.
    const matches = (subjects.length ? subjects : query).filter(word => text.includes(word)).length;
    const categoryMatch = query.some(word => category?.terms.includes(word));
    if ('kind' in item && terms.length && !matches && (subjects.length || !categoryMatch)) return -1;
    const freshness = Math.max(0, 1 - (now - Date.parse(item.updated)) / (reviewDays(item) * day));
    return matches * 10 + (categoryMatch ? 2 : 0) + freshness + ('confidence' in item && item.confidence === 'verified' ? 0.25 : 0) + ('pinned' in item && item.pinned ? 1 : 0);
  };
  const select = <T extends RecordItem>(items: T[]) => items.filter(i => lifecycle(i, now) === 'active')
    .map(item => ({ item, score: rank(item) })).filter(x => x.score >= 0).sort((a, b) => b.score - a.score).map(x => x.item);
  const tasks = select(state.tasks.filter(t => t.repo === repo));
  return bounded({ enabled: true, repo, blocked: tasks.filter(t => t.status === 'blocked'),
    active: tasks.filter(t => t.status === 'active'), preferences: unique(state.preferences.filter(preference)),
    services: select(state.services.filter(s => Object.values(s.repos).includes(repo))),
    history: shareLessons(select(freshHistory(state, repo, now)), Math.floor(policy.contextBytes / 3)) });
}
