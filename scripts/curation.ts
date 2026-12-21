import { createHash } from 'node:crypto';

// A similarity signal is only a reason to review, never proof of equivalence.
import type { Digest, HistoryView, Knowledge, WorkState } from './types.ts';

const aliases: [RegExp, string][] = [
  [/連線池|連接池|connection[ -]+pool(?:s|ing)?/gu, 'pool'],
  [/耗盡|飽和|exhaust(?:ed|ion)|saturat(?:ed|ion)/gu, 'saturation'],
  [/逾時|超時|timed? out|timeouts?/gu, 'timeout'],
  [/延遲|latency/gu, 'latency'], [/驗證|檢查|validat(?:e|ion)|verify|check/gu, 'check'],
  [/渲染|render(?:ed|ing)?/gu, 'render'], [/部署|deploy(?:ed|ment)?/gu, 'deploy'],
];
const stop = new Set(['the', 'for', 'and', 'with', 'after', 'before', 'when', 'should', 'must', 'was', 'are']);
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const fingerprint = (items: Knowledge[]) => createHash('sha256').update(JSON.stringify(items)).digest('hex');
const text = (item: Knowledge) => `${item.summary} ${item.lesson}`.normalize('NFKC').toLowerCase();

function features(item: Knowledge) {
  let line = text(item);
  for (const [pattern, word] of aliases) line = line.replace(pattern, ` ${word} `);
  const words = new Set<string>();
  for (const token of line.match(/[a-z0-9]{2,}|\p{Script=Han}+/gu) ?? []) {
    if (stop.has(token)) continue;
    if (/^[a-z0-9]/.test(token)) words.add(token);
    else for (let i = 1; i < token.length; i++) words.add(token.slice(i - 1, i + 1));
  }
  return words;
}

function scope(item: Knowledge) {
  const line = text(item);
  const environments = [...new Set(line.match(/\b(?:dev|development|prod|production|staging|stage|uat|test|qa)\b|正式環境|測試環境|開發環境/g) ?? [])].sort();
  const limits = [...new Set(line.match(/\d+(?:\.\d+)?(?:ms|s|%|mi|gi)?/g) ?? [])].sort();
  const negative = /尚未|僅限|只限|禁止|不可|不能|未驗證|不得|不要|不允許|\b(?:no|not|never|cannot|deny|denied|disabled|without|forbidden)\b|n't/.test(line);
  return JSON.stringify([item.repo, item.kind, item.service, item.environment, item.source, item.basis, environments, limits, negative]);
}

function similarity(a: Set<string>, b: Set<string>) {
  let common = 0;
  for (const token of a) if (b.has(token)) common++;
  return common < 2 ? 0 : 2 * common / (a.size + b.size);
}

// Limit work independently of total history size. An explicit anchor can also
// review older records without sending the entire archive to the model.
export function candidates(rows: Knowledge[], limit: number, anchor?: string) {
  const empty = { candidates: [], revision: undefined };
  const pool = rows.slice(0, 128).map(row => ({ row, key: scope(row), words: features(row) }));
  const first = anchor ? rows.find(r => r.id === anchor) : null;
  if (anchor && !first) return empty;
  const seeds = first ? [{ row: first, key: scope(first), words: features(first) }] : pool.slice(0, 16);
  let best = 0;
  let group: Knowledge[] = [];
  for (const seed of seeds) {
    const matches = pool.filter(p => p.row.id !== seed.row.id && p.key === seed.key)
      .map(p => ({ ...p, score: similarity(seed.words, p.words) }))
      .filter(p => p.score >= 0.5).sort((a, b) => b.score - a.score);
    if (!matches[0] || matches[0].score <= best) continue;
    const batch = [{ ...seed, score: 0 }];
    for (const m of matches) {
      if (batch.length === 5) break;
      if (!batch.every(p => similarity(p.words, m.words) >= 0.5)) continue;
      const items = [...batch, m].map(p => p.row);
      if (bytes({ candidates: items, revision: fingerprint(items) }) <= limit) batch.push(m);
    }
    if (batch[1]) {
      best = batch[1].score;
      group = batch.map(p => p.row);
    }
  }
  return group.length ? { candidates: group, revision: fingerprint(group) } : empty;
}

// A digest is a derived view, not independent evidence. All originals must be
// fresh and byte-for-byte identical to those reviewed, even across sessions.
export function projectHistory(rows: Knowledge[], digests: Digest[] = []): HistoryView[] {
  if (!digests.length || !rows.length) return rows;
  const byId = new Map(rows.map(row => [row.id, row]));
  const replacements = new Map<string, HistoryView>();
  for (const digest of digests) {
    if (digest.repo !== rows[0]?.repo) continue;
    const sources = digest.ids.map(id => byId.get(id));
    if (!sources.every(s => s !== undefined) || fingerprint(sources) !== digest.revision) continue;
    const first = sources[0];
    if (!first || !sources.every(s => scope(s) === scope(first))) continue;
    const view = { ...first, summary: digest.summary, lesson: digest.lesson, derivedFrom: digest.ids,
      updated: sources.map(s => s.updated).sort()[0] ?? first.updated };
    for (const id of digest.ids) replacements.set(id, view);
  }
  return [...new Set(rows.map(row => replacements.get(row.id) ?? row))];
}

// Automatic lossless compaction after relevance ranking: factor shared fields
// only when the exact lesson and operational scope agree. Never persist this view.
type Observation = Pick<Knowledge, 'id' | 'updated' | 'summary'>;
type Bundle = Omit<Knowledge, keyof Observation> & { observations: Observation[] };

export function shareLessons(ranked: HistoryView[], limit: number) {
  const groups = new Map<string, number>();
  const result: (HistoryView | Bundle)[] = [];
  for (const row of ranked) {
    if (row.derivedFrom) {
      result.push(row);
      continue;
    }
    const key = JSON.stringify([scope(row), row.lesson]);
    const index = groups.get(key) ?? -1;
    const previous = result[index];
    if (previous) {
      const shared = 'observations' in previous ? previous : bundle(previous);
      const observations = [...shared.observations,
        { id: row.id, updated: row.updated, summary: row.summary }];
      const packed = { ...shared, observations };
      if (observations.length <= 5 && bytes(packed) < Math.min(limit, bytes([previous, row]))) {
        result[index] = packed;
        continue;
      }
    }
    groups.set(key, result.length);
    result.push(row);
  }
  return result;
}

function bundle({ id, updated, summary, ...shared }: HistoryView): Bundle {
  return { ...shared, observations: [{ id, updated, summary }] };
}

export function approveDigest(state: WorkState, input: Digest, active: HistoryView[], limit: number) {
  const { candidates: items, revision } = candidates(active.filter(h => !h.derivedFrom), limit, input.ids[0]);
  if (!revision || input.revision !== revision || JSON.stringify(input.ids) !== JSON.stringify(items.map(i => i.id))) {
    throw new Error('Review changed or expired; request fresh candidates.');
  }
  const projected = projectHistory(items, [input]);
  if (projected.length !== 1 || !projected[0] || !items[0] || scope(projected[0]) !== scope(items[0])) {
    throw new Error('Digest changed scope, numeric constraints or negative conditions.');
  }
  if (bytes(projected) >= bytes(items)) throw new Error('Digest must reduce context size.');
  (state.digests ??= []).push(input);
}
