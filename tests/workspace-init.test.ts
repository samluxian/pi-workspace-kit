import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

// Isolate HOME and workspace. No network or real package installs.
test('workspace-init bootstraps once, preserves notes and leaves check/contract-only read-only for memory', t => {
  const root = mkdtempSync(join(tmpdir(), 'pi init '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'config');
  const workspace = join(root, 'custom workspace');
  const file = join(workspace, '.pi/work/state.json');
  const bin = join(root, 'bin');
  const home = join(root, 'home');
  for (const path of [workspace, bin, home]) mkdirSync(path);
  for (const path of ['Makefile', 'AGENTS.md', 'package.json', 'package-lock.json', 'config/kuberc', 'scripts/work.ts',
    'config/memory-policy.json', 'scripts/curation.ts', 'scripts/memory.ts', 'scripts/briefing.ts', 'scripts/init-workspace.sh',
    'scripts/workspace.ts']) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    copyFileSync(new URL(`../${path}`, import.meta.url), join(repo, path));
  }
  mkdirSync(join(repo, '.agents/skills'), { recursive: true });
  cpSync(new URL('../extensions/', import.meta.url), join(repo, 'extensions'), { recursive: true });
  const stub = (name: string, body: string) => writeFileSync(join(bin, name), `#!/bin/bash\nset -eu\n${body}\n`, { mode: 0o700 });
  const npm = '[[ $1 == ci && -f package-lock.json && "$*" == *--omit=dev* && "$*" == *--ignore-scripts* ]]';
  stub('npm', npm);
  // Initialization must not depend on Python; any call is recorded as a failure.
  stub('python3', 'echo "$*" >> "$0.calls"; exit 1');
  stub('pi', `[[ $1 == install ]]
    mkdir -p .pi/npm/node_modules/pi-web-access
    echo '{"name":"pi-web-access","version":"1"}' > .pi/npm/node_modules/pi-web-access/package.json
    echo '{}' > .pi/settings.json`);
  function make(target: string, success = true) {
    const res = spawnSync('make', ['-s', target, `WORKSPACE_ROOT=${workspace}`], {
      cwd: repo, encoding: 'utf8', env: { PATH: `${bin}:${process.env.PATH}`, HOME: home },
    });
    assert.equal(res.status === 0, success, res.stderr);
    assert.doesNotMatch(res.stdout + res.stderr, /PRIVATE_MARKER/);
    return res.stdout;
  }
  assert.match(make('workspace-check'), /local memory: missing/);
  make('workspace-contract-only');
  assert.ok(!existsSync(join(workspace, '.pi')));
  assert.ok(!existsSync(join(repo, 'calls')));
  const collision = join(workspace, '.pi/extensions/work-memory');
  mkdirSync(join(workspace, '.pi'), { mode: 0o700 });
  mkdirSync(collision, { recursive: true });
  writeFileSync(join(collision, 'index.js'), 'unmanaged');
  make('workspace-init', false);
  assert.equal(readFileSync(join(collision, 'index.js'), 'utf8'), 'unmanaged');
  rmSync(collision, { recursive: true });
  const shared = join(workspace, '.pi/extensions/shared');
  mkdirSync(shared);
  writeFileSync(join(shared, 'client.js'), 'unmanaged');
  make('workspace-init', false);
  assert.equal(readFileSync(join(shared, 'client.js'), 'utf8'), 'unmanaged');
  rmSync(shared, { recursive: true });
  rmSync(join(repo, 'config/kuberc'));
  make('workspace-init', false);
  assert.ok(!existsSync(file));
  assert.ok(!existsSync(join(home, '.kube')));
  assert.ok(!existsSync(join(repo, 'calls')));
  copyFileSync(new URL('../config/kuberc', import.meta.url), join(repo, 'config/kuberc'));
  stub('npm', 'exit 1');
  make('workspace-init', false);
  stub('npm', npm);
  const installed = make('workspace-init');
  assert.match(installed, /kuberc: ready/);
  assert.doesNotMatch(installed, /venv/);
  assert.match(installed, /Pi shared helpers: ready/);
  assert.ok(existsSync(join(shared, 'repository.ts')));
  assert.ok(!existsSync(join(bin, 'python3.calls')));
  const state = JSON.parse(readFileSync(file, 'utf8'));
  state.preferences.push('PRIVATE_MARKER');
  writeFileSync(file, JSON.stringify(state));
  make('workspace-init');
  const check = make('workspace-check');
  assert.match(check, /local memory: ready/);
  assert.equal(check.match(/Pi extension \([^)]+\): ready/g)?.length, 4);
  assert.match(check, /Pi shared helpers: ready/);
  assert.ok(!existsSync(join(shared, 'index.js')));
  assert.ok(!existsSync(join(shared, 'index.ts')));
  assert.match(check, /Pi extension manifest: ready/);
  writeFileSync(join(shared, '..', 'package-lock.json'), '{}');
  assert.match(make('workspace-check'), /Pi extension manifest: drifted/);
  writeFileSync(join(shared, 'skills.ts'), 'drift');
  assert.match(make('workspace-check'), /Pi shared helpers: drifted/);
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify(state));
  writeFileSync(file, 'PRIVATE_MARKER');
  make('workspace-init', false);
  assert.equal(readFileSync(file, 'utf8'), 'PRIVATE_MARKER');
});
