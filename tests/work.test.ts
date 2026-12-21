import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/work.ts', import.meta.url));
const task = { repo: 'api', id: 'review', summary: '測試完成', status: 'active', next: '確認相容性' };

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'local work '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, '.pi', 'work');
  const file = join(dir, 'state.json');
  // CLI output is untyped JSON; assertions inspect it field by field.
  function run(args: string, data?: unknown, status = 0): any {
    const result = spawnSync(process.execPath, [script, '--workspace-root', root, ...args.split(' ')],
      { input: JSON.stringify(data), encoding: 'utf8' });
    assert.equal(result.status, status, result.stderr);
    if (status) {
      assert.equal(result.stdout, '');
      assert.doesNotMatch(result.stderr, /PRIVATE_MARKER/);
    } else return JSON.parse(result.stdout);
  }
  return { root, dir, file, run };
}

test('briefing is independent of memory, local and scope-limited; start launches in workspace', t => {
  const { root } = fixture(t);
  const api = join(root, 'api');
  mkdirSync(api);
  execFileSync('git', ['init', '-q', '-b', 'feature', api]);
  writeFileSync(join(api, 'PRIVATE_MARKER'), 'test');
  symlinkSync(api, join(root, 'linked'));
  const env = { ...process.env, PI_WORK_REPOS: 'api,linked,missing', PATH: `${root}:${process.env.PATH}` };
  const make = (target: string) => execFileSync('make', ['-s', target, `WORKSPACE_ROOT=${root}`], {
    cwd: join(script, '../..'), env, encoding: 'utf8',
  });
  writeFileSync(join(root, 'pi'), '#!/bin/sh\npwd\n', { mode: 0o700 });
  const output = make('start');
  assert.match(output, /api \[feature\].*未追蹤 1/);
  assert.match(output, /linked：無法取得/);
  assert.match(output, /missing：無法取得/);
  assert.doesNotMatch(output, /PRIVATE_MARKER/);
  assert.equal(output.trim().split('\n').at(-1), root);
  env.PI_WORK_REPOS = '';
  assert.doesNotMatch(make('briefing'), /feature/);
  assert.ok(!existsSync(join(root, '.pi')));
});

test('catalog and lessons are scoped metadata and can be removed', t => {
  const { run } = fixture(t);
  run('init');
  const service = { source: 'user', name: 'billing', repos: { source: 'api', deployment: 'ops' }, dependencies: ['db'] };
  run('service', service);
  run('service', { ...service, repos: { source: '../escape' } }, 2);
  run('learn', { source: 'monitoring', repo: 'api', id: 'pool', kind: 'incident', summary: 'Pool exhausted', lesson: 'Check wait duration' });
  assert.equal(run('catalog ops').services[0].name, 'billing');
  assert.equal(run('resume-work api').history[0].id, 'pool');
  assert.deepEqual(run('resume-work ops').history, []);
  assert.deepEqual(run('catalog unrelated').services, []);
  run('unlearn', { repo: 'api', id: 'pool' });
  run('remove-service', { name: 'billing' });
  assert.deepEqual(run('history').history, []);
  assert.deepEqual(run('catalog').services, []);
});

test('engineering history is explicit, scoped, evidence-backed and filterable before truncation', t => {
  const { file, run } = fixture(t);
  assert.deepEqual(run('history api validation'), { enabled: false });
  assert.ok(!existsSync(file));
  run('init');
  const record = { repo: 'api', id: 'cursor', kind: 'validation', source: 'test',
    summary: 'Rows with tied timestamps disappear', lesson: 'Use tied timestamps in pagination cases',
    basis: 'The cursor regression fails without a secondary key' };
  for (const basis of [undefined, record.summary, '可能是排序', 'stdout: PRIVATE_MARKER', 'a'.repeat(161)]) {
    run('learn', { ...record, basis }, 2);
  }
  run('learn', { ...record, kind: 'lesson' }, 2);
  run('learn', { ...record, lesson: '這次先略過驗證' }, 2);
  run('learn', record);
  for (const kind of ['architecture', 'convention', 'issue']) {
    run('learn', { ...record, id: kind, kind, source: 'repository', summary: kind + ' ' + '中文'.repeat(110) });
  }
  run('learn', { ...record, id: 'second', summary: 'Different limit' });
  run('learn', { ...record, repo: 'other' });
  const before = readFileSync(file, 'utf8');
  assert.ok(run('history api').truncated);
  const result = run('history api validation cursor');
  assert.equal(result.history.length, 1);
  const [saved] = result.history;
  assert.equal(saved.repo, 'api');
  assert.equal(saved.basis, record.basis);
  assert.equal(saved.confidence, 'verified');
  assert.deepEqual(run('history api issue cursor').history, []);
  run('history api invalid', undefined, 2);
  run('learn', { ...record, basis: 'Other evidence' }, 2);
  assert.equal(readFileSync(file, 'utf8'), before);
  run('learn', { ...record, basis: 'Other evidence', previousUpdated: saved.updated });
  assert.equal(run('history api validation cursor').history[0].basis, 'Other evidence');
  run('unlearn', { repo: 'api', id: 'cursor' });
  assert.deepEqual(run('history api validation cursor').history, []);
  assert.equal(run('history other validation cursor').history.length, 1);
});

test('bilingual candidates, reversible compact view, concurrent updates and source invalidation', t => {
  const { run, file } = fixture(t);
  run('init');
  const a = { repo: 'api', service: 'billing', environment: 'dev', source: 'test', kind: 'lesson',
    id: 'first', summary: 'Connection pool exhaustion caused timeout', lesson: 'Check pool saturation' };
  const b = { ...a, id: 'second', summary: '連線池耗盡導致逾時', lesson: '檢查連線池飽和' };
  run('learn', a);
  assert.equal(run('learn', b).reviewCandidates, 2);
  assert.equal(run('wrap-up api').reviewCandidates, 2);
  const batch = run('candidates api');
  const digest = { repo: 'api', ids: batch.candidates.map((c: { id: string }) => c.id), revision: batch.revision,
    summary: 'Pool exhaustion caused timeout', lesson: 'Check pool saturation' };
  const original = run('history api');
  run('compact', { ...digest, summary: 'Production only, never check' }, 2);
  run('compact', { ...digest, ids: ['second', 'unknown'] }, 2);
  run('compact', digest);
  assert.deepEqual(run('history api'), original);
  const compact = run('recall api').history;
  assert.equal(compact.length, 1);
  assert.deepEqual(compact[0].derivedFrom, digest.ids);
  assert.equal(compact[0].updated, original.history[1].updated);
  assert.deepEqual(run('candidates api').candidates, []);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  const stale = structuredClone(saved);
  stale.history[0].updated = '2020-01-01T00:00:00.000Z';
  writeFileSync(file, JSON.stringify(stale));
  assert.deepEqual(run('recall api').history, [saved.history[1]]);
  writeFileSync(file, JSON.stringify(saved));
  run('uncompact', { repo: 'api', id: 'first' });
  assert.equal(run('recall api').history.length, 2);
  run('compact', digest);
  run('learn', { ...b, previousUpdated: original.history[0].updated, lesson: 'Check saturation before deploying' });
  assert.equal(run('recall api').history.length, 2);
  run('compact', digest, 2);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).digests, []);
});

test('workflow signal uses distinct recent completions and survives status changes', t => {
  const { run, file } = fixture(t);
  run('init');
  for (const id of ['one', 'two', 'two', 'three']) {
    run('checkpoint', { ...task, id, workflow: 'review' });
    run('checkpoint', { ...task, id, status: 'done', next: undefined });
  }
  assert.deepEqual(run('wrap-up').repeated, [{ workflow: 'review', count: 3 }]);
  const state = JSON.parse(readFileSync(file, 'utf8'));
  state.tasks[0].updated = '2000-01-01T00:00:00.000Z';
  writeFileSync(file, JSON.stringify(state));
  assert.deepEqual(run('today').repeated, []);
});

test('opt-in only; repeated init preserves private state across sessions', t => {
  const { root, dir, file, run } = fixture(t);
  assert.deepEqual(run('today'), { enabled: false });
  run('checkpoint', task, 2);
  assert.ok(!existsSync(join(root, '.pi')));
  run('init');
  run('profile', { preferences: ['繁體中文'] });
  run('checkpoint', task);
  run('init');
  assert.equal(statSync(dir).mode & 0o777, 0o700);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(run('resume-work api').preferences, ['繁體中文']);
  assert.equal(run('today').active[0].summary, task.summary);
});

test('handoff scopes by repo, retains blockers and excludes past completions', t => {
  const { file, run } = fixture(t);
  run('init');
  run('checkpoint', task);
  run('checkpoint', { ...task, repo: 'charts', status: 'blocked' });
  run('checkpoint', { ...task, status: 'done', next: undefined });
  assert.equal(run('resume-work api').blocked.length, 0);
  assert.equal(run('resume-work').active.length, 0);
  const handoff = run('wrap-up');
  assert.equal(handoff.done.length, 1);
  assert.equal(handoff.inProgressToday[0].repo, 'charts');
  const state = JSON.parse(readFileSync(file, 'utf8'));
  for (const item of state.tasks) item.updated = '2000-01-01T00:00:00.000Z';
  writeFileSync(file, JSON.stringify(state));
  assert.equal(run('wrap-up').carriedOver[0].repo, 'charts');
  assert.equal(run('today').done.length, 0);
  assert.equal(run('today').blocked.length, 1);
  run('forget', { repo: 'charts', id: task.id });
  assert.deepEqual(run('resume-work').blocked, []);
});

test('admission rejects junk, hypotheses, identifiers and stale replacement without leaking data', t => {
  const { file, run } = fixture(t);
  run('init');
  const item = { repo: 'api', id: 'pool', kind: 'incident', summary: 'Pool exhausted', lesson: 'Check wait duration' };
  const valid = { ...item, source: 'monitoring' };
  run('learn', item, 2);
  run('learn', { ...valid, source: 'inferred' }, 2);
  run('learn', { ...valid, summary: '可能是連線池耗盡' }, 2);
  run('checkpoint', { ...task, summary: 'OK' }, 2);
  run('profile', { preferences: ['這次先跳過完整測試'] }, 2);
  run('checkpoint', { ...task, summary: '2026-01-02T11:11:00Z ERROR raw tool response' }, 2);
  run('checkpoint', { ...task, next: task.summary }, 2);
  run('checkpoint', { ...task, id: 'ghp_PRIVATE_MARKER' }, 2);
  run('profile', { preferences: ['繁體中文', ' 繁體中文 '] });
  run('learn', valid);
  const before = readFileSync(file, 'utf8');
  const data = run('recall api');
  assert.deepEqual(data.preferences, ['繁體中文']);
  assert.equal(data.history[0].confidence, 'verified');
  run('learn', valid);
  run('learn', { ...valid, id: 'duplicate' }, 2);
  run('learn', { ...valid, summary: 'Verified new cause' }, 2);
  assert.equal(readFileSync(file, 'utf8'), before);
  run('learn', { ...valid, summary: 'Verified new cause', previousUpdated: data.history[0].updated });
  assert.equal(run('history api').history[0].summary, 'Verified new cause');
});

test('legacy knowledge stays unverified; maintenance keeps stale, pinned and open items', t => {
  const { file, run } = fixture(t);
  run('init');
  const updated = '2020-01-01T00:00:00.000Z';
  const done = { id: 'old', repo: 'api', summary: 'Checked deployment', status: 'done', updated };
  const legacy = { version: 1, preferences: [], tasks: [done, { ...done, id: 'keep', pinned: true },
    { ...task, updated }], history: [{ repo: 'api', id: 'past', summary: 'Pool saturated',
      lesson: 'Check connection count', kind: 'lesson', updated }] };
  writeFileSync(file, JSON.stringify(legacy));
  const report = run('health');
  assert.equal(report.counts.expired, 1);
  assert.equal(report.counts.unverified, 1);
  assert.equal(report.counts.stale, 1);
  assert.deepEqual(run('recall api').history, []);
  assert.deepEqual(run('recall api').active, []);
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify(legacy));
  assert.equal(run('maintain').removed, 1);
  const state = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(state.tasks.map((t: { id: string }) => t.id), ['keep', 'review']);
  assert.deepEqual(state.history, legacy.history);
  assert.equal(run('maintain').skipped, true);
});

test('invalid updates, contention and corrupt state fail closed without echoing input', t => {
  const { file, dir, run } = fixture(t);
  run('init');
  const before = readFileSync(file);
  for (const change of [{ repo: '../api' }, { next: '' }, { status: 'unknown' },
    { raw: 'PRIVATE_MARKER' }, { summary: 'token=PRIVATE_MARKER' }]) {
    run('checkpoint', { ...task, ...change }, 2);
  }
  mkdirSync(join(dir, '.lock'));
  run('checkpoint', task, 2);
  assert.deepEqual(readFileSync(file), before);
  rmSync(join(dir, '.lock'), { recursive: true });
  writeFileSync(file, 'PRIVATE_MARKER');
  run('today', undefined, 2);
  run('init', undefined, 2);
  assert.equal(readFileSync(file, 'utf8'), 'PRIVATE_MARKER');
});

test('does not follow workspace metadata, memory directory or state symlinks', t => {
  const { root, dir, file, run } = fixture(t);
  for (const path of [join(root, '.pi'), dir, file]) {
    symlinkSync(root, path);
    run('init', undefined, 2);
    run('today', undefined, 2);
    unlinkSync(path);
    if (path !== file) mkdirSync(path, { mode: 0o700 });
  }
});
