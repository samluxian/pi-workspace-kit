import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardCounts, health, lifecycle, maintain, policy, recall } from '../scripts/memory.ts';
import { candidates, shareLessons } from '../scripts/curation.ts';
import { pack } from '../extensions/work-context/budget.ts';
import type { Knowledge, Task, WorkState } from '../scripts/types.ts';

// Fixtures omit fields these functions ignore, and the bounded views are plain
// JSON-shaped data; cast only at these test boundaries.
const asState = (value: object) => value as WorkState;
const view = (...args: Parameters<typeof recall>): any => recall(...args);
const pick = (...args: Parameters<typeof shareLessons>): any[] => shareLessons(...args);

const now = Date.UTC(2026, 1, 1);
const day = 86400000;
const daysAgo = (n: number) => new Date(now - n * day).toISOString();
const item: Knowledge = { repo: 'api', id: 'pool', kind: 'incident', source: 'test', confidence: 'verified',
  summary: '查詢延遲 pool timeout', lesson: 'Check pending connections', updated: daysAgo(60) };

test('local midnight resets only done; stale open tasks are not counted twice', () => {
  const midnight = new Date(2027, 0, 1).getTime();
  const task: Task = { repo: 'api', id: 'review', summary: 'Checked rendering', status: 'done',
    updated: new Date(midnight - 1000).toISOString() };
  const state = asState({ services: [], history: [], tasks: [
    task, { ...task, id: 'open', status: 'active', next: 'Review diff' },
    { ...task, id: 'wait', status: 'blocked', next: 'Request access' },
    { ...task, id: 'old', status: 'active', next: 'Verify schema', updated: new Date(midnight - 20 * day).toISOString() },
  ] });
  const counts = { active: 1, blocked: 1, done: 1, stale: 1 };
  assert.deepEqual(dashboardCounts(state, midnight - 1), counts);
  assert.deepEqual(dashboardCounts(state, midnight), { ...counts, done: 0 });
});

test('retrieval ranks relevant complete records against 1000 notes; scopes precede relevance', () => {
  const state = asState({ tasks: [], preferences: ['以繁體中文回答'], services: [], history: [
    ...Array.from({ length: 1000 }, (_, i) => ({ ...item, id: 'test-' + i, updated: daysAgo(1),
      summary: '延遲驗證「' + i + '」 ' + '📝'.repeat(30) })),
    { ...item, id: 'stale', updated: daysAgo(200) }, { ...item, repo: 'other' },
    { ...item, id: 'legacy', source: undefined, confidence: undefined }, item,
  ] });
  const result = view(state, 'api', ['timeout', '延遲'], now);
  assert.equal(result.history[0], item);
  assert.ok(result.truncated);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) <= policy.contextBytes);
  const message = pack({ ...result, timestamp: now }, undefined, 1024)[0]!;
  assert.ok(Buffer.byteLength(JSON.stringify(message)) <= 1024);
  const data = JSON.parse(message.content.split('\n')[1]!);
  assert.deepEqual(data.history[0], item);
  assert.deepEqual(view(state, 'api', ['timeout'], now).history, [item]);
  assert.deepEqual(view(state, 'api', ['unrelated'], now).history, []);
});

test('candidate bounds and operational boundaries; shared lessons preserve observations', () => {
  const seed: Knowledge = { ...item, environment: 'dev', service: 'orders' };
  for (const change of [{ repo: 'ops' }, { service: 'other' }, { environment: 'prod' },
    { kind: 'decision' }, { source: 'monitoring' }, { summary: 'never ' + seed.summary },
    { summary: seed.summary + ' 30ms' }, { summary: seed.summary + ' PROD' }] as Partial<Knowledge>[]) {
    const pair: Knowledge[] = [seed, { ...seed, id: 'other', ...change }];
    assert.deepEqual(candidates(pair, 2700).candidates, []);
    assert.deepEqual(shareLessons(pair, 900), pair);
  }
  const many: Knowledge[] = Array.from({ length: 50 }, (_, n) => ({ ...seed, id: 'n' + n }));
  assert.equal(candidates(many, 2700).candidates.length, 5);
  assert.equal(candidates(many, 512).candidates.length, 0);
  const small = candidates(many, 900);
  assert.ok(Buffer.byteLength(JSON.stringify(small)) <= 900);
  const shared = pick(many.slice(0, 2), 900);
  assert.equal(shared.length, 1);
  assert.deepEqual(shared[0].observations.map((x: Knowledge) => x.id), ['n0', 'n1']);
  assert.equal(shared[0].lesson, seed.lesson);
  const state = { repo: 'api', timestamp: now, blocked: [], active: [], preferences: [], services: [], history: shared };
  const single = pack({ ...state, history: [many[0]!] }, undefined, 2700)[0];
  const tight = Buffer.byteLength(JSON.stringify(single)) + 32;
  const [fallback] = pack(state, undefined, tight);
  assert.ok(fallback);
  assert.deepEqual(JSON.parse(fallback.content.split('\n')[1]!).history, [many[0]]);
  assert.ok(Buffer.byteLength(JSON.stringify(fallback)) <= tight);
});

test('engineering recall matches intent and evidence; distinct observations never compact together', () => {
  const validation: Knowledge = { ...item, kind: 'validation', basis: 'Cursor fixture reproduces a duplicate row', updated: daysAgo(1) };
  const other: Knowledge = { ...validation, id: 'second', basis: 'Ordering fixture reproduces a duplicate row' };
  const state = asState({ tasks: [], preferences: [], services: [], history: [validation, other] });
  for (const word of ['測試', '驗證', 'TESTS']) {
    assert.deepEqual(view(state, 'api', [word], now).history, state.history);
  }
  assert.deepEqual(view(state, 'api', ['cursor'], now).history, [validation]);
  assert.deepEqual(view(state, 'api', ['cursor', 'tests'], now).history, [validation]);
  assert.deepEqual(view(state, 'api', ['login', 'tests'], now).history, []);
  assert.deepEqual(view(state, 'api', ['登入', '測試'], now).history, []);
  assert.deepEqual(view(state, 'api', ['unrelated'], now).history, []);
  assert.deepEqual(candidates(state.history, 2700).candidates, []);
  for (const [kind, days] of [['issue', 30], ['validation', 30], ['convention', 90], ['architecture', 180]] as const) {
    const row: Knowledge = { ...validation, kind, updated: daysAgo(days) };
    assert.equal(lifecycle(row, now - 1), 'active');
    assert.equal(lifecycle(row, now), 'stale');
    assert.deepEqual(view({ ...state, history: [row] }, 'api', [], now).history, []);
  }
});

test('review deadlines suppress recall without deleting long-lived data or renewing timestamps', () => {
  const task: Task = { repo: 'api', id: 'lint', status: 'blocked', updated: daysAgo(7),
    summary: '等待測試權限', next: '確認執行結果' };
  const service = { name: 'billing', repos: { source: 'api' }, dependencies: [], updated: daysAgo(30),
    source: 'user', confidence: 'user-confirmed' };
  const state = asState({ preferences: [], tasks: [task, { ...task, id: 'schema', status: 'active', updated: daysAgo(14) }],
    services: [service], history: [{ ...item, updated: daysAgo(180) }, { ...item, id: 'older', updated: daysAgo(365) }] });
  assert.equal(health(state, now).counts.stale, 4);
  assert.equal(health(state, now).counts.archived, 1);
  assert.equal(lifecycle(task, now - 1), 'active');
  const before = structuredClone(state);
  assert.deepEqual(view(state, 'api', [], now).services, []);
  assert.equal(maintain(state, now).removed, 0);
  assert.deepEqual(state, { ...before, lastMaintenance: daysAgo(0) });
  assert.equal(maintain(state, now + day - 1).skipped, true);
  assert.equal(maintain(state, now + day).skipped, false);
});
