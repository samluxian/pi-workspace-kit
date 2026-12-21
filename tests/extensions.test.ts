import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const config = fileURLToPath(new URL('../', import.meta.url));
const task = { repo: 'api', id: 'lint', status: 'active', summary: 'started', next: 'run checks', workflow: 'lint' };

const entries = ['work-dashboard', 'work-context', 'work-memory', 'proactive-agent'];

// A minimal fake of the Pi host. Event payloads and the context are partial on
// purpose, so the harness uses loose types at this boundary only.
type Handler = (event: any, ctx: any) => unknown;
type Command = (args: string, ctx: any) => Promise<unknown>;

async function fixture(t: TestContext, enabled = entries) {
  const root = mkdtempSync(join(tmpdir(), 'pi extensions '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dest = join(root, '.pi/extensions');
  mkdirSync(join(root, '.pi'), { mode: 0o700 });
  cpSync(join(config, 'extensions'), dest, { recursive: true });
  cpSync(join(config, 'package.json'), join(dest, 'package.json'));
  symlinkSync(join(config, 'AGENTS.md'), join(root, 'AGENTS.md'));
  for (const repo of ['api', 'web']) mkdirSync(join(root, repo, '.git'), { recursive: true });
  const hooks = new Map<string, Set<Handler>>();
  const commands = new Map<string, Command>();
  const notices: string[] = [];
  const status = new Map<string, unknown>();
  const ctx: any = { cwd: root, mode: 'tui', hasUI: true, ui: {
    notify: (msg: string) => notices.push(msg), setStatus: (k: string, v: unknown) => status.set(k, v),
  } };
  async function emit(name: string, event: object = {}): Promise<any> {
    const results: unknown[] = [];
    for (const fn of hooks.get(name) ?? []) results.push(await fn(event, ctx));
    return results.find(Boolean);
  }
  function on(name: string, fn: Handler) {
    if (!hooks.has(name)) hooks.set(name, new Set());
    hooks.get(name)!.add(fn);
    return () => hooks.get(name)!.delete(fn);
  }
  const skills = readdirSync(join(config, '.agents/skills')).map(name => ({
    name: 'skill:' + name, source: 'skill',
    sourceInfo: { scope: 'project', path: join(config, '.agents/skills', name, 'SKILL.md') },
  }));
  const pi = { on, events: { on, emit }, getCommands: () => skills, registerCommand(name: string, cmd: { handler: Command }) {
    assert.ok(!commands.has(name));
    commands.set(name, cmd.handler);
  } };
  for (const name of entries) {
    if (!enabled.includes(name)) rmSync(join(dest, name), { recursive: true });
  }
  for (const name of enabled) {
    const mod = await import(pathToFileURL(join(dest, name, 'index.ts')).href);
    mod.default(pi);
  }
  function cli(cmd: string, input?: unknown): any {
    return JSON.parse(execFileSync(process.execPath, [join(config, 'scripts/work.ts'), '--workspace-root', root, cmd],
      { input: JSON.stringify(input), encoding: 'utf8' }));
  }
  cli('init');
  cli('checkpoint', task);
  return { ctx, commands, cli, emit, status, notices, skills, run: (name: string, args = '') => commands.get(name)!(args, ctx) };
}

test('each extension loads with only shared helpers and its own files', async t => {
  for (const name of entries) {
    const { commands, emit } = await fixture(t, [name]);
    assert.ok(commands.size, name);
    await emit('session_shutdown');
  }
});

test('natural language selects installed project skills without requiring commands', async t => {
  const { emit, skills, ctx } = await fixture(t);
  const input = (text: string, options?: object) => emit('input', { source: 'interactive', text, ...options });
  for (const [text, skill] of [
    ['今天先做什麼？', 'daily-briefing'], ['幫我安排這週的工作', 'work-planning'],
    ['繼續昨天的工作', 'work-handoff'], ['收工', 'work-handoff'], ['我的待辦', 'work-state'],
    ['有什麼工作卡住了？', 'work-state'], ['api 對應哪個 repo？', 'work-knowledge'],
    ['api 的服務依賴關係', 'work-knowledge'], ['事故復盤', 'incident-retrospective'], ['最近有哪些工作值得自動化？', 'workflow-improvement'],
    ['Plan my day', 'work-planning'], ['記憶健康', 'memory-review'], ['整理記憶', 'memory-curation'], ['壓縮記憶', 'memory-curation'],
  ] as const) {
    assert.deepEqual(await input(text), { action: 'transform', text: `/skill:${skill} ${text}` });
  }
  for (const text of ['/today', '不要收工', '修改收工報表', '收工\n另外請看測試', '剛發生 502',
    'React 的依賴關係', '修正本機測試的 500', 'review this diff', '修正今天做什麼的路由']) {
    assert.equal(await input(text), undefined);
  }
  for (const options of [{ source: 'extension' }, { streamingBehavior: 'steer' }, { images: [{}] }]) {
    assert.equal(await input('收工', options), undefined);
  }
  ctx.mode = 'rpc';
  assert.equal(await input('收工'), undefined);
  ctx.mode = 'tui';
  skills.find(s => s.name === 'skill:work-handoff')!.sourceInfo.scope = 'user';
  assert.equal(await input('收工'), undefined);
  skills.length = 0;
  assert.equal(await input('今天做什麼'), undefined);
});

test('coding and compound requests reach normal skill selection unchanged', async t => {
  const { emit, skills } = await fixture(t);
  for (const [text, candidate] of [
    ['api/ 追一下登入的呼叫關係', 'codebase-exploration'],
    ['幫我新增一個 API', 'feature-development'],
    ['比較模組化單體和微服務架構', 'software-architecture'],
    ['設計向後相容的 API 契約', 'api-design'],
    ['設計訂單索引與交易隔離', 'database-design'],
    ['只重構這個模組，不改行為', 'refactoring'],
    ['分析本機 benchmark 的效能瓶頸', 'performance-analysis'],
    ['升級套件並更新 lockfile', 'dependency-management'],
    ['規劃資料遷移與回滾，不要執行', 'migration-planning'],
    ['debug this failing CI test', 'systematic-debugging'],
    ['補上回歸測試', 'test-development'],
    ['幫我 review 這次修改', 'code-review'],
    ['幫我做部署前審查', 'pre-deploy-code-review'],
    ['查本機 500 的原因，不要修改', 'systematic-debugging'],
    ['收工前先 review 這個 diff', 'code-review'],
    ['幫我查線上 500', 'sre-investigation'],
  ]) {
    const skill = skills.find(s => s.name === 'skill:' + candidate);
    assert.ok(skill, candidate);
    const header = readFileSync(skill.sourceInfo.path, 'utf8').split('\n---')[0] ?? '';
    assert.ok(header.split('\n').includes('name: ' + candidate), candidate);
    assert.doesNotMatch(header, /^disable-model-invocation:\s*true/m);
    assert.match(header, /^description:\s*\S/m);
    assert.equal(await emit('input', { source: 'interactive', text }), undefined, text);
  }
});

test('successful edit loads the checkpoint skill transiently without copying tool results or writing state', async t => {
  const { emit, cli } = await fixture(t);
  const context = () => emit('context', { messages: [] });
  const before = cli('today');
  await emit('tool_result', { toolName: 'read' });
  await emit('tool_result', { toolName: 'edit', isError: true });
  assert.equal(await context(), undefined);
  await emit('tool_result', { toolName: 'write', content: 'PRIVATE_MARKER' });
  const note = (await context()).messages[0];
  assert.equal(note.customType, 'local-work-state');
  assert.match(note.content, /name: work-state/);
  assert.doesNotMatch(note.content, /PRIVATE_MARKER/);
  await emit('agent_settled');
  assert.equal(await context(), undefined);
  assert.deepEqual(cli('today'), before);
});

test('live budget shrinks across model calls, never splits records or grows with tool steps', async t => {
  const { ctx, cli, emit } = await fixture(t);
  const usage = { tokens: 500, contextWindow: 128000 };
  ctx.getContextUsage = () => usage;
  for (let i = 0; i < 5; i++) {
    cli('checkpoint', { ...task, id: 'task-' + i, summary: '查詢後端延遲'.repeat(35) });
  }
  await emit('before_agent_start', { messageType: 'user', prompt: 'api/\n查詢後端延遲' });
  await emit('tool_result', { toolName: 'edit' });
  const messages = async () => (await emit('context', { messages: [] }))?.messages ?? [];
  const full = await messages();
  assert.equal(full.length, 2);
  assert.ok(Buffer.byteLength(JSON.stringify(full)) <= 2700);
  const data = JSON.parse(full[1].content.split('\n')[1]);
  assert.equal(data.active[0].summary, '查詢後端延遲'.repeat(35));
  assert.deepEqual(await messages(), full);
  usage.tokens = 100000;
  assert.ok(Buffer.byteLength(JSON.stringify(await messages())) <= 990);
  usage.tokens = 124000;
  assert.deepEqual(await messages(), []);
});

test('project hints use only exact explicit repo metadata and share the transient budget', async t => {
  const { ctx, emit, run } = await fixture(t);
  const dir = join(ctx.cwd, 'api');
  writeFileSync(join(dir, 'package.json'), 'PRIVATE_MARKER');
  writeFileSync(join(dir, 'pnpm-lock.yaml'), '');
  writeFileSync(join(dir, 'vitest.config.ts'), '');
  symlinkSync(join(dir, 'package.json'), join(dir, 'Cargo.toml'));
  symlinkSync(dir, join(ctx.cwd, 'linked'));
  const begin = (prompt: string) => emit('before_agent_start', { messageType: 'user', prompt });
  const messages = async () => (await emit('context', { messages: [] }))?.messages ?? [];
  const hints = async () => (await messages()).find((m: any) => m.customType === 'project-hints');
  await run('resume-work', 'api');
  for (const prompt of ['continue', 'linked/ inspect', 'ap/ inspect', '../ inspect']) {
    await begin(prompt);
    assert.equal(await hints(), undefined);
  }
  await begin('api/ 補測試');
  const note = await hints();
  assert.deepEqual(JSON.parse(note.content.split('\n')[1]).hints, ['Node', 'pnpm', 'Vitest']);
  assert.doesNotMatch(note.content, /PRIVATE_MARKER|Rust/);
  await emit('tool_result', { toolName: 'edit', input: { path: 'api/index.ts' } });
  assert.equal((await messages())[0].customType, 'local-work-state');
  assert.ok(Buffer.byteLength(JSON.stringify(await messages())) <= 1024);
  ctx.getContextUsage = () => ({ tokens: 124000, contextWindow: 128000 });
  assert.deepEqual(await messages(), []);
  await emit('agent_settled');
  delete ctx.getContextUsage;
  assert.deepEqual(await messages(), []);
});

test('explicit aliases share exact repo hints and memory, never leak a previous selection', async t => {
  const { ctx, emit, cli, run, notices } = await fixture(t);
  writeFileSync(join(ctx.cwd, '.pi-repo-aliases.json'), JSON.stringify({ backend: 'api', bad: '../web', web: 'api' }));
  writeFileSync(join(ctx.cwd, 'api/go.mod'), '');
  cli('learn', { repo: 'api', id: 'billing', kind: 'validation', source: 'test',
    summary: 'Billing regression', lesson: 'Check invoice totals', basis: 'Billing fixture verifies rounding' });
  const context = async (prompt: string) => {
    await emit('before_agent_start', { messageType: 'user', prompt });
    const messages = (await emit('context', { messages: [] }))?.messages ?? [];
    await emit('agent_settled');
    return messages.map((m: any) => JSON.parse(m.content.split('\n')[1]));
  };
  await run('history', 'backend validation');
  assert.match(notices.at(-1) ?? '', /Billing regression/);
  const [project, memory] = await context('backend/ 補登入測試');
  assert.equal(project.repo, 'api');
  assert.deepEqual(project.hints, ['Go']);
  assert.equal(memory.active[0].repo, 'api');
  assert.equal(memory.history, undefined);
  for (const prompt of ['幫我分析 web 專案', '解釋 REST API', 'bad/ inspect', 'web/ inspect', 'ap/ inspect']) {
    await run('resume-work', 'backend');
    assert.deepEqual(await context(prompt), [], prompt);
    assert.deepEqual(await context('continue'), []);
  }
  await run('resume-work', 'backend');
  assert.equal((await context('繼續'))[0].repo, 'api');
});

test('validation hints distinguish repos, failures, retries and concurrent edits', async t => {
  const { emit, notices } = await fixture(t, ['proactive-agent']);
  const edit = (path: string) => emit('tool_result', { toolName: 'edit', input: { path } });
  async function bash(command: string, isError = false, during = async () => {}) {
    const event = { toolCallId: 'id', toolName: 'bash' };
    await emit('tool_execution_start', { ...event, args: { command } });
    await during();
    await emit('tool_result', { ...event, input: { command }, isError });
    await emit('tool_execution_end', { ...event, isError });
  }
  await edit('api/a.go');
  await edit('web/index.ts');
  await bash('cd api && go test ./...');
  await bash('cd web && npm test', true);
  await bash('cd web && npm test -- other');
  await bash('cd web && npm run lint');
  await emit('agent_settled');
  assert.match(notices[0] ?? '', /web.*失敗.*npm test/);
  assert.doesNotMatch(notices[0] ?? '', /api/);
  await edit('api/a.go');
  await bash('cd api && go test ./...', true);
  await bash('cd api && go test ./...');
  await emit('agent_settled');
  assert.equal(notices.length, 1);
  await edit('api/a.go');
  await bash('cd api && go test ./...', false, () => edit('api/a.go'));
  for (const cmd of ['echo test', 'pytest --help', 'pytest || true', 'go test | tail']) {
    await bash('cd api && ' + cmd);
  }
  await bash('cd web && npm test');
  await emit('agent_settled');
  assert.match(notices[1] ?? '', /api（1）.*未觀察/);
  await edit('api/schema.proto');
  await bash('cd api && go test ./...');
  await emit('agent_settled');
  assert.match(notices[2] ?? '', /相容性/);
  await edit('web/app.ts');
  await emit('tool_execution_start', { toolCallId: 'blocked', toolName: 'bash', args: { command: 'cd web && npm test' } });
  await emit('tool_execution_end', { toolCallId: 'blocked', isError: true });
  await emit('agent_settled');
  assert.match(notices[3] ?? '', /無法確認/);

  await edit('web/app.ts');
  await bash('cd web && npm test', true);
  await bash('cd web && npm test', false, () => edit('web/other.ts'));
  await bash('cd web && npm run lint');
  await emit('agent_settled');
  assert.match(notices[4] ?? '', /web（2）.*需重驗.*npm test/);

  await edit('web/app.ts');
  await bash('cd web && npm test', true);
  await edit('web/other.ts');
  await bash('cd web && npm test');
  await emit('agent_settled');
  assert.equal(notices.length, 5);
  await edit('web/index.ts');
  for (const cmd of ['npm test --workspace api', 'node --test --test-only', 'npm test -wapi', 'pnpm test --filter=api']) {
    await bash('cd web && ' + cmd);
  }
  await emit('agent_settled');
  assert.match(notices[5] ?? '', /未觀察/);
});

test('footer hides zero counts and schedules the next local date boundary', async () => {
  const { footer, untilMidnight } = await import('../extensions/work-dashboard/index.ts');
  assert.equal(footer({}), undefined);
  assert.equal(footer({ active: 0, blocked: 0, done: 0, stale: 0 }), undefined);
  assert.equal(footer({ active: 3, blocked: 1 }), '◉ 3 active · ⚠ 1 blocked');
  assert.equal(footer({ done: 5 }), '✓ 5 done');
  assert.equal(footer({ stale: 2 }), '⚠ 2 stale');
  assert.equal(untilMidnight(new Date(2026, 11, 31, 23, 59, 59, 500)), 500);
});

test('startup briefing only in interactive mode, footer updates, all commands registered', async t => {
  const { ctx, commands, emit, notices, status, run } = await fixture(t);
  assert.deepEqual([...commands.keys()].sort(), ['automation', 'blocked', 'catalog', 'done', 'history', 'memory',
    'resume-work', 'tasks', 'today', 'wrap-up']);
  for (const key of ['PI_WORK_BRIEFED', 'PI_WORK_REPOS']) {
    const old = process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
    delete process.env[key];
  }
  ctx.mode = 'print';
  await emit('session_start', { reason: 'startup' });
  assert.equal(notices.length, 0);
  ctx.mode = 'tui';
  await emit('session_start', { reason: 'startup' });
  assert.match(notices[0] ?? '', /api\/lint/);
  assert.equal(status.get('local-work'), '◉ 1 active');
  process.env.PI_WORK_BRIEFED = '1';
  await emit('session_start', { reason: 'startup' });
  assert.equal(notices.length, 1);
  for (const cmd of ['today', 'tasks', 'blocked', 'catalog', 'history', 'memory', 'wrap-up', 'automation']) await run(cmd);
  assert.ok(notices.every(n => !n.includes('操作失敗')));
  await emit('session_shutdown');
  assert.equal(status.get('local-work'), undefined);
});

test('history filters by kind and ID and displays the evidence source in the local UI', async t => {
  const { cli, notices, run } = await fixture(t);
  const note = { repo: 'api', id: 'ordering', kind: 'convention', source: 'repository',
    summary: 'Stable ordering', lesson: 'Keep a secondary sort key', basis: 'Cursor uses both columns' };
  cli('learn', note);
  cli('learn', { ...note, id: 'old', kind: 'issue', summary: 'Other issue' });
  await run('history', 'api convention ordering');
  assert.match(notices[0] ?? '', /repository.*Cursor uses both columns/);
  assert.doesNotMatch(notices[0] ?? '', /Other issue/);
  await run('history', 'api unknown');
  assert.match(notices[1] ?? '', /操作失敗/);
});

test('resume context is transient, repo-scoped and never changes the system prompt', async t => {
  const { cli, run, emit } = await fixture(t);
  cli('checkpoint', { ...task, repo: 'other', summary: 'unrelated' });
  await run('resume-work', 'api');
  const event = { messageType: 'user', prompt: 'continue' };
  assert.equal(await emit('before_agent_start', event), undefined);
  const result = await emit('context', { messages: [] });
  assert.equal(result.messages[0].role, 'custom');
  assert.match(result.messages[0].content, /started/);
  assert.doesNotMatch(result.messages[0].content, /unrelated/);
  await emit('agent_settled');
  await emit('before_agent_start', event);
  assert.equal(await emit('context', { messages: [] }), undefined);
});

test('done rejects stale progress and preserves workflow; review notice follows successful edits', async t => {
  const { ctx, cli, run, emit, notices } = await fixture(t);
  ctx.ui.input = async () => {
    cli('checkpoint', { ...task, summary: 'newer' });
    return 'obsolete';
  };
  await run('done', 'api lint');
  assert.equal(cli('today').active[0].summary, 'newer');
  ctx.ui.input = async () => 'verified';
  await run('done', 'api lint');
  const done = cli('today').done[0];
  assert.equal(done.summary, 'verified');
  assert.equal(done.workflow, 'lint');
  await emit('tool_result', { toolName: 'edit' });
  await emit('agent_settled');
  assert.match(notices.at(-1) ?? '', /驗證/);
  const count = notices.length;
  await emit('tool_result', { toolName: 'write' });
  const check = { toolName: 'bash', toolCallId: 'check', args: { command: 'node --test' } };
  await emit('tool_execution_start', check);
  await emit('tool_result', { ...check, input: check.args });
  await emit('tool_execution_end', { ...check, isError: false });
  await emit('agent_settled');
  assert.equal(notices.length, count);
});
