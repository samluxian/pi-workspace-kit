import { approveDigest, candidates } from './curation.ts';
import { historyKinds, dashboardCounts, freshHistory, admissible, bounded, evidence, health, lifecycle, maintain, policy, recall, unique, preference } from './memory.ts';
import { isDeepStrictEqual } from 'node:util';
import { briefing, gitSummary, repeatedWork } from './briefing.ts';
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

import type { Digest, Identity, Knowledge, RecordItem, Report, Service, Task, WorkState } from './types.ts';

const usage = `node scripts/work.ts [--workspace-root PATH] COMMAND [REPO]
  candidates REPO [ID]  Read-only: up to 5 related active knowledge records
  compact             Approved digest: {"repo":"api","ids":["a","b"],"revision":"...","summary":"...","lesson":"..."}
  uncompact           Restore original view: {"repo":"api","id":"a"}
  dashboard           Local footer counts only\n  health              Read-only lifecycle counts, no note contents
  maintain            Daily cleanup of expired completed tasks only
  recall REPO         Bounded fresh context, exact repo only
  init                Enable local checkpoints for this workspace
  briefing            Human-readable daily report; Git only for PI_WORK_REPOS=api,charts
  catalog [NAME]      Look up service or related repo (metadata only)
  history [REPO [KIND [ID]]]  Original records, including review status
  service             Upsert: {"source":"user","name":"api","repos":{"source":"api","deployment":"ops"},"dependencies":["db"]}
  learn               Upsert: {"source":"monitoring","repo":"api","id":"timeout","service":"billing","environment":"dev","kind":"incident","summary":"...","lesson":"..."}
  remove-service      Remove: {"name":"api"}
  unlearn             Remove: {"repo":"api","id":"timeout"}
  status              Check memory readiness without returning saved data
  today [REPO]        Open work and today's completions
  resume-work [REPO]  Unfinished tasks, most recently updated first
  wrap-up [REPO]      Completed today and outstanding handoffs
  profile             Replace preferences: {"preferences":["..."]}
  checkpoint          Upsert: {"repo":"api","id":"latency","workflow":"diagnosis","status":"active","summary":"...","next":"..."}
  complete            Finish an open task: {"repo":"api","id":"latency","summary":"...","updated":"<last ISO timestamp>"}
  forget              Remove one task: {"repo":"api","id":"latency"}
Write commands except init take a single sanitized JSON object on stdin.
Status: active | blocked | done. For done, omit next. Optional pinned: true protects tasks.
Knowledge kinds: ${historyKinds.join(' | ')}.
For architecture, convention, issue or validation include basis (up to 160 characters):
a sanitized, independently checkable observation, not a command or raw output.
Knowledge source: user | repository | monitoring | test. Supply previousUpdated
from catalog/history to replace or explicitly revalidate an existing record.
Queries are bounded by default; --local-view is only for local UI, never model context.`;

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid work data or arguments. See --help.');
}

function fields(obj: unknown, keys: string[]): asserts obj is Record<string, unknown> {
  requireValid(obj && typeof obj === 'object' && !Array.isArray(obj)
    && Object.keys(obj).every(k => keys.includes(k)));
}

function label(value: unknown): asserts value is string {
  requireValid(typeof value === 'string' && /^[\p{L}\p{N}_.-]{1,120}$/u.test(value)
    && value !== '.' && value !== '..');
}

function note(value: unknown): asserts value is string {
  requireValid(typeof value === 'string' && value.trim() && value.length <= 300
    && !/[\x00-\x1f\x7f]|-----BEGIN|:\/\/|\b(?:bearer\s+|(?:password|secret|token|api[_-]?key)\s*[:=])|glpat-|ghp_/i.test(value));
}

function timestamp(item: Record<string, unknown>) {
  requireValid(typeof item.updated === 'string' && Number.isFinite(Date.parse(item.updated))
    && new Date(item.updated).toISOString() === item.updated);
}

function provenance(item: Record<string, unknown>) {
  // Do not upgrade pre-policy records to verified facts merely by reading them.
  if (item.source === undefined && item.confidence === undefined) return;
  requireValid(item.confidence === evidence(item.source));
}

function validateDigest(d: unknown): asserts d is Digest {
  fields(d, ['repo', 'ids', 'revision', 'summary', 'lesson']);
  label(d.repo);
  requireValid(Array.isArray(d.ids) && d.ids.length >= 2 && d.ids.length <= 5);
  d.ids.forEach(label);
  requireValid(typeof d.revision === 'string' && /^[a-f0-9]{64}$/.test(d.revision));
  note(d.summary);
  note(d.lesson);
  requireValid(admissible({ ...d, kind: 'lesson' }));
}

function validateService(service: unknown): asserts service is Service {
  fields(service, ['name', 'repos', 'dependencies', 'updated', 'source', 'confidence']);
  provenance(service);
  label(service.name);
  fields(service.repos, ['source', 'deployment', 'chart', 'infrastructure']);
  requireValid(Object.keys(service.repos).length && Array.isArray(service.dependencies));
  Object.values(service.repos).forEach(label);
  service.dependencies.forEach(label);
  timestamp(service);
}

function validateKnowledge(entry: unknown): asserts entry is Knowledge {
  fields(entry, ['repo', 'id', 'kind', 'summary', 'lesson', 'updated', 'source', 'confidence', 'environment', 'service', 'basis']);
  if (entry.basis !== undefined) note(entry.basis);
  if (entry.environment !== undefined) label(entry.environment);
  if (entry.service !== undefined) label(entry.service);
  provenance(entry);
  label(entry.repo);
  label(entry.id);
  requireValid(typeof entry.kind === 'string' && historyKinds.includes(entry.kind));
  note(entry.summary);
  note(entry.lesson);
  timestamp(entry);
}

function validateTask(task: unknown): asserts task is Task {
  fields(task, ['repo', 'id', 'status', 'summary', 'next', 'updated', 'workflow', 'pinned']);
  if (task.pinned !== undefined) requireValid(typeof task.pinned === 'boolean');
  if (task.workflow !== undefined) label(task.workflow);
  label(task.repo);
  label(task.id);
  requireValid(typeof task.status === 'string' && ['active', 'blocked', 'done'].includes(task.status));
  note(task.summary);
  if (task.status === 'done') requireValid(task.next === undefined);
  else note(task.next);
  timestamp(task);
}

function validate(state: unknown): asserts state is WorkState {
  fields(state, ['version', 'preferences', 'tasks', 'services', 'history', 'lastMaintenance', 'digests']);
  if (state.digests !== undefined) {
    requireValid(Array.isArray(state.digests));
    const used = new Set();
    for (const d of state.digests) {
      validateDigest(d);
      for (const id of d.ids) {
        const key = d.repo + '/' + id;
        requireValid(!used.has(key));
        used.add(key);
      }
    }
  }
  if (state.lastMaintenance !== undefined) timestamp({ updated: state.lastMaintenance });
  // Existing v1 state needs no rewrite or migration on a read.
  if (!Object.hasOwn(state, 'services')) state.services = [];
  if (!Object.hasOwn(state, 'history')) state.history = [];
  requireValid(Array.isArray(state.services) && Array.isArray(state.history));
  for (const service of state.services) {
    validateService(service);
  }
  const historyKeys = new Set<string>();
  for (const entry of state.history) {
    validateKnowledge(entry);
    const key = entry.repo + '/' + entry.id;
    requireValid(!historyKeys.has(key));
    historyKeys.add(key);
  }
  requireValid(state.version === 1 && Array.isArray(state.preferences)
    && state.preferences.length <= 12 && Array.isArray(state.tasks));
  state.preferences.forEach(note);
  const seen = new Set();
  for (const task of state.tasks) {
    validateTask(task);
    const key = `${task.repo}/${task.id}`;
    requireValid(!seen.has(key));
    seen.add(key);
  }
}

function invalidate(state: WorkState, { repo, id }: Identity) {
  if (state.digests) state.digests = state.digests.filter(d => d.repo !== repo || !d.ids.includes(id));
}

function reviewBatch(state: WorkState, repo: string, anchor?: string) {
  const rows = freshHistory(state, repo).filter(h => !h.derivedFrom);
  return candidates(rows, policy.contextBytes, anchor);
}

function update(state: WorkState, command: string) {
  const raw = readFileSync(0, 'utf8');
  requireValid(Buffer.byteLength(raw) <= 16384);
  const input: unknown = JSON.parse(raw);
  if (command === 'compact') {
    validateDigest(input);
    approveDigest(state, input, freshHistory(state, input.repo), policy.contextBytes);
  } else if (command === 'uncompact') {
    fields(input, ['repo', 'id']);
    label(input.repo);
    label(input.id);
    invalidate(state, { repo: input.repo, id: input.id });
  } else if (command === 'profile') {
    fields(input, ['preferences']);
    requireValid(Array.isArray(input.preferences) && admissible(input));
    state.preferences = unique(input.preferences);
  } else if (['service', 'remove-service', 'learn', 'unlearn'].includes(command)) {
    const service = command === 'service' || command === 'remove-service';
    const remove = command === 'remove-service' || command === 'unlearn';
    const keys = service ? ['name'] : ['repo', 'id'];
    const details = service ? ['repos', 'dependencies'] : ['kind', 'summary', 'lesson', 'environment', 'service', 'basis'];
    fields(input, remove ? keys : [...keys, ...details, 'source', 'previousUpdated']);
    if (service) label(input.name);
    else {
      label(input.repo);
      label(input.id);
    }
    const list = service ? state.services : state.history;
    const index = service ? state.services.findIndex(row => row.name === input.name)
      : state.history.findIndex(row => row.repo === input.repo && row.id === input.id);
    const old = list[index];
    if (remove) {
      if (old) list.splice(index, 1);
    } else {
      const { previousUpdated, ...record } = input;
      record.confidence = evidence(record.source);
      if (service) {
        requireValid(Array.isArray(record.dependencies));
        record.dependencies.forEach(label);
        record.dependencies = unique(record.dependencies);
      }
      requireValid(admissible(record));
      if (old && !previousUpdated && isDeepStrictEqual(old, { ...record, updated: old.updated })) return;
      if (old?.updated !== previousUpdated) throw new Error('Knowledge conflict. Review the current record before replacing it.');
      const next = { ...record, updated: new Date().toISOString() };
      if (service) {
        validateService(next);
        if (old) state.services.splice(index, 1);
        state.services.unshift(next);
        validate(state);
        return;
      }
      validateKnowledge(next);
      if (state.history.some(h => h !== old && h.repo === record.repo && h.kind === record.kind &&
          h.environment === record.environment && h.service === record.service &&
          unique([h.summary, next.summary]).length === 1 && unique([h.lesson, next.lesson]).length === 1)) {
        throw new Error('Duplicate knowledge. Reuse the existing record.');
      }
      if (old) state.history.splice(index, 1);
      state.history.unshift(next);
    }
    if (!service && old && 'repo' in old) invalidate(state, old);
  } else {
    if (command === 'complete') {
      fields(input, ['repo', 'id', 'summary', 'updated']);
      const task = state.tasks.find(t => t.repo === input.repo && t.id === input.id);
      requireValid(task && task.status !== 'done' && task.updated === input.updated);
      task.status = 'done';
      note(input.summary);
      task.summary = input.summary;
      task.updated = new Date().toISOString();
      delete task.next;
      requireValid(admissible(task));
      validate(state);
      return;
    }
    fields(input, command === 'forget' ? ['repo', 'id'] : ['repo', 'id', 'status', 'summary', 'next', 'workflow', 'pinned']);
    label(input.repo);
    label(input.id);
    const old = state.tasks.find(t => t.repo === input.repo && t.id === input.id);
    if (old?.workflow && input.workflow === undefined) input.workflow = old.workflow;
    if (command === 'checkpoint') {
      if (old?.pinned && input.pinned === undefined) input.pinned = true;
      requireValid(admissible(input));
      if (old && isDeepStrictEqual(old, { ...input, updated: old.updated })) return;
    }
    state.tasks = state.tasks.filter(t => t.repo !== input.repo || t.id !== input.id);
    if (command === 'checkpoint') {
      const next = { ...input, updated: new Date().toISOString() };
      validateTask(next);
      state.tasks.unshift(next);
    }
  }
  validate(state);
  if (command === 'learn' && 'id' in input && typeof input.repo === 'string' && typeof input.id === 'string') {
    return reviewBatch(state, input.repo, input.id).candidates.length;
  }
}

function report(state: WorkState, command: string, repo?: string, kind?: string, id?: string): Report {
  const visible = <T extends RecordItem>(rows: T[]) => rows.map(row => ({ ...row, lifecycle: lifecycle(row) }))
    .filter(row => row.lifecycle !== 'quarantined');
  if (command === 'history') {
    const history = visible(state.history.filter(e => (!repo || e.repo === repo) &&
      (!kind || e.kind === kind) && (!id || e.id === id)));
    return { enabled: true, history };
  }
  const services = visible(state.services).filter(s => !repo || s.name === repo || Object.values(s.repos).includes(repo));
  if (command === 'catalog') return { enabled: true, services };
  const date = new Date().toDateString();
  const tasks = visible(state.tasks.filter(t => !repo || t.repo === repo))
    .filter(t => t.lifecycle !== 'expired' && (command !== 'briefing' || t.lifecycle !== 'stale'));
  const updatedToday = (t: Task) => new Date(t.updated).toDateString() === date;
  const result: Report = { enabled: true, date, preferences: state.preferences.filter(preference) };
  if (command === 'resume-work' && repo) {
    result.services = services.filter(s => s.lifecycle === 'active' && Object.values(s.repos).includes(repo));
    result.history = freshHistory(state, repo).slice(0, 5);
  }
  result.repeated = repeatedWork(tasks);
  if (command !== 'resume-work') {
    result.done = tasks.filter(t => t.status === 'done' && updatedToday(t));
  }
  const pending = tasks.filter(t => t.status !== 'done');
  if (command === 'wrap-up') {
    if (repo) result.reviewCandidates = reviewBatch(state, repo).candidates.length;
    result.inProgressToday = pending.filter(updatedToday);
    result.carriedOver = pending.filter(t => !updatedToday(t));
  } else {
    result.active = pending.filter(t => t.status === 'active');
    result.blocked = pending.filter(t => t.status === 'blocked');
  }
  return result;
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true,
    options: { 'local-view': { type: 'boolean' }, 'workspace-root': { type: 'string' }, help: { type: 'boolean' } } });
  if (values.help) return usage;
  const [command = '', repo, anchor, id] = positionals;
  if (command === 'history' && anchor !== undefined) requireValid(historyKinds.includes(anchor));
  if (id !== undefined) label(id);
  if (anchor !== undefined) label(anchor);
  const query = ['dashboard', 'candidates', 'recall', 'select', 'health', 'status', 'today', 'resume-work', 'wrap-up', 'briefing', 'history', 'catalog'].includes(command);
  requireValid(query || ['compact', 'uncompact', 'maintain', 'init', 'profile', 'checkpoint', 'complete', 'forget', 'service', 'remove-service', 'learn', 'unlearn'].includes(command));
  requireValid(positionals.length <= (command === 'history' ? 4 : command === 'candidates' ? 3 : query ? 2 : 1));
  if (repo !== undefined) label(repo);
  const root = realpathSync(values['workspace-root'] ?? fileURLToPath(new URL('../../', import.meta.url)));
  function queryResult(state: WorkState | null) {
    if (command === 'candidates') {
      requireValid(repo);
      if (!state) return { enabled: false };
      return reviewBatch(state, repo, anchor);
    }
    if (command === 'status') return state ? 'ready' : 'missing';
    if (command === 'dashboard') return state ? dashboardCounts(state) : {};
    if (command === 'health') return state ? health(state) : { enabled: false };
    if (command === 'recall' || command === 'select') {
      requireValid(repo);
      const terms = command === 'select' ? JSON.parse(readFileSync(0, 'utf8')) : [];
      requireValid(Array.isArray(terms) && terms.length <= 16 && terms.every(t => typeof t === 'string' && t.length <= 48));
      return state ? recall(state, repo, terms) : { enabled: false };
    }
    const result = state ? report(state, command, repo, anchor, id) : { enabled: false };
    if (command !== 'briefing') return values['local-view'] ? result : bounded(result);
    requireValid(repo === undefined);
    const names = [...new Set((process.env.PI_WORK_REPOS || '').split(',').filter(Boolean))];
    names.forEach(label);
    const text = briefing(result, names.map(name => gitSummary(root, name)));
    if (values['local-view'] || Buffer.byteLength(text) <= policy.contextBytes) return text;
    const lines = [];
    for (const line of text.split('\n')) {
      if (Buffer.byteLength([...lines, line].join('\n')) <= policy.contextBytes - 64) lines.push(line);
    }
    return [...lines, '部分記錄已省略。'].join('\n');
  }
  requireValid(process.getuid);
  const uid = process.getuid();
  const pi = join(root, '.pi');
  const dir = join(pi, 'work');
  const file = join(dir, 'state.json');
  const stat = (path: string) => lstatSync(path, { throwIfNoEntry: false });
  const init = command === 'init';
  for (const path of [pi, dir]) {
    if (!stat(path)) {
      if (!init) {
        if (query) return queryResult(null);
        throw new Error('Run memory-init first.');
      }
      mkdirSync(path, { mode: 0o700 });
    }
    const info = stat(path);
    requireValid(info?.isDirectory() && info.uid === uid && !(info.mode & (path === dir ? 0o077 : 0o022)));
  }
  function read(): WorkState | null {
    const info = stat(file);
    if (!info) return null;
    requireValid(info.isFile() && info.nlink === 1 && info.uid === uid && !(info.mode & 0o077));
    const state: unknown = JSON.parse(readFileSync(file, 'utf8'));
    validate(state);
    return state;
  }
  if (query) return queryResult(read());
  if (command === 'maintain' && !stat(file)) return { enabled: false };
  const lock = join(dir, '.lock');
  const tmp = join(dir, randomUUID());
  mkdirSync(lock, { mode: 0o700 });
  try {
    let state = read();
    let result: { enabled: true; reviewCandidates?: number } | ReturnType<typeof maintain> = { enabled: true };
    if (init) {
      if (state) return { enabled: true };
      state = { version: 1, preferences: [], tasks: [], services: [], history: [] };
    } else {
      if (!state) throw new Error('Run memory-init first.');
      if (command === 'maintain') {
        result = maintain(state);
        if (result.skipped) return result;
      } else {
        const before = JSON.stringify(state);
        const count = update(state, command);
        if (count) result.reviewCandidates = count;
        if (before === JSON.stringify(state)) return result;
      }
    }
    writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(tmp, file);
    return result;
  } finally {
    rmSync(tmp, { force: true });
    rmSync(lock, { recursive: true });
  }
}

try {
  const result = main();
  console.log(typeof result === 'string' ? result : JSON.stringify(result));
} catch (error) {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  if (code === 'EEXIST') console.error('Work memory busy; retry after the writer finishes.');
  else if (error instanceof Error && error.constructor === Error && !code) console.error(error.message);
  else console.error('Cannot access local work data. Check JSON, paths and permissions.');
  process.exitCode = 2;
}
