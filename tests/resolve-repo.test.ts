import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const resolver = fileURLToPath(new URL('../scripts/resolve-repo.ts', import.meta.url));

function fixture(t: import('node:test').TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'pi-repo-resolver-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const workspace = join(root, 'workspace with spaces');
  mkdirSync(workspace);
  const aliases = join(workspace, '.pi-repo-aliases.json');
  const repo = (name: string, { worktree = false } = {}) => {
    const dir = join(workspace, name);
    mkdirSync(dir);
    const marker = join(dir, '.git');
    if (worktree) writeFileSync(marker, 'gitdir: /not-read/by-the-resolver\n');
    else mkdirSync(marker);
    return dir;
  };
  const run = (query: string) => {
    const result = spawnSync(process.execPath, [resolver, '--workspace-root', workspace, '--', query], { encoding: 'utf8' });
    if (result.error) throw result.error;
    return { code: result.status, output: result.stdout ? JSON.parse(result.stdout) : null, error: result.stderr };
  };
  return { root, workspace, aliases, repo, run };
}

function expectResult(result: ReturnType<ReturnType<typeof fixture>['run']>, code: number, output: unknown) {
  assert.deepEqual(result, { code, output, error: '' });
}

test('exact names win over local aliases; aliases may point to linked worktrees', (t) => {
  const { aliases, repo, run } = fixture(t);
  const exact = repo('platform');
  const charts = repo('platform-charts', { worktree: true });
  writeFileSync(aliases, JSON.stringify({ '圖表 repo': 'platform-charts', platform: 'platform-charts' }));
  expectResult(run('platform'), 0, { status: 'resolved', matchedBy: 'exact', path: exact });
  expectResult(run('圖表 repo'), 0, { status: 'resolved', matchedBy: 'alias', path: charts });
});

test('ambiguous and single partial matches only produce suggestions', (t) => {
  const { workspace, repo, run } = fixture(t);
  repo('ops-charts');
  repo('app-charts');
  mkdirSync(join(workspace, 'charts-not-a-repo'));
  expectResult(run('CHARTS'), 1, { status: 'ambiguous', candidates: ['app-charts', 'ops-charts'] });
  expectResult(run('ops'), 1, { status: 'not-found', candidates: ['ops-charts'] });
  expectResult(run('unknown'), 1, { status: 'not-found', candidates: [] });
});

test('does not search nested repos or follow repository and marker symlinks', (t) => {
  const { root, workspace, repo, run } = fixture(t);
  const external = join(root, 'external');
  mkdirSync(join(external, '.git'), { recursive: true });
  symlinkSync(external, join(workspace, 'linked-repo'));
  const markerLink = join(workspace, 'linked-marker');
  mkdirSync(markerLink);
  symlinkSync(join(external, '.git'), join(markerLink, '.git'));
  mkdirSync(join(repo('parent'), 'nested', '.git'), { recursive: true });
  for (const query of ['linked-repo', 'linked-marker', 'nested', 'linked']) {
    expectResult(run(query), 1, { status: 'not-found', candidates: [] });
  }
});

test('rejects path inputs and aliases that could escape the workspace', (t) => {
  const { aliases, run } = fixture(t);
  writeFileSync(aliases, JSON.stringify({ escape: '../outside', missing: 'removed-repo' }));
  assert.equal(run('../outside').code, 2);
  assert.equal(run('escape').code, 2);
  expectResult(run('missing'), 1, { status: 'stale-alias', candidates: [] });
  expectResult(run('toString'), 1, { status: 'not-found', candidates: [] });
});

test('malformed or symlinked alias files fail closed; exact names still resolve', (t) => {
  const { root, aliases, repo, run } = fixture(t);
  const exact = repo('platform');
  writeFileSync(aliases, '{invalid');
  assert.match(run('alias').error, /Invalid \.pi-repo-aliases\.json/);
  assert.equal(run('alias').code, 2);
  rmSync(aliases);
  const external = join(root, 'external.json');
  writeFileSync(external, JSON.stringify({ alias: 'platform' }));
  symlinkSync(external, aliases);
  assert.match(run('alias').error, /non-symlink/);
  assert.equal(run('alias').code, 2);
  expectResult(run('platform'), 0, { status: 'resolved', matchedBy: 'exact', path: exact });
});
