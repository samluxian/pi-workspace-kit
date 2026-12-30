import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const config = fileURLToPath(new URL('../', import.meta.url));

// A minimal fake of the Pi host. Event payloads and the context are partial on
// purpose, so the harness uses loose types at this boundary only.
type Handler = (event: any, ctx: any) => unknown;

// Install a copy at the same depth as the installer so the tracker resolves the workspace root.
async function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pi extensions '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dest = join(root, '.pi/extensions');
  mkdirSync(join(root, '.pi'), { mode: 0o700 });
  cpSync(join(config, 'extensions'), dest, { recursive: true });
  for (const repo of ['api', 'web']) mkdirSync(join(root, repo, '.git'), { recursive: true });
  const hooks = new Map<string, Set<Handler>>();
  const notices: string[] = [];
  const ctx: any = { cwd: root, mode: 'tui', hasUI: true, ui: { notify: (msg: string) => notices.push(msg) } };
  async function emit(name: string, event: object = {}): Promise<any> {
    for (const fn of hooks.get(name) ?? []) await fn(event, ctx);
  }
  const pi = { on(name: string, fn: Handler) {
    if (!hooks.has(name)) hooks.set(name, new Set());
    hooks.get(name)!.add(fn);
  } };
  const mod = await import(pathToFileURL(join(dest, 'validation-tracker', 'index.ts')).href);
  mod.default(pi);
  return { emit, notices };
}

test('validation hints distinguish repos, failures, retries and concurrent edits', async t => {
  const { emit, notices } = await fixture(t);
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
