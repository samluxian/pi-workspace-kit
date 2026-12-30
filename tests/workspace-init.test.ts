import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

// Isolate HOME and workspace. No network or real package installs.
test('workspace-init installs managed extensions, refuses collisions and leaves contract-only Pi-free', t => {
  const root = mkdtempSync(join(tmpdir(), 'pi init '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'config');
  const workspace = join(root, 'custom workspace');
  const bin = join(root, 'bin');
  const home = join(root, 'home');
  for (const path of [workspace, bin, home]) mkdirSync(path);
  for (const path of ['Makefile', 'AGENTS.md', 'package.json', 'package-lock.json', 'config/kuberc',
    'scripts/init-workspace.sh', 'scripts/workspace.ts']) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    copyFileSync(new URL(`../${path}`, import.meta.url), join(repo, path));
  }
  mkdirSync(join(repo, '.agents/skills'), { recursive: true });
  // The kit ships no extension; install a fake one to exercise the installer.
  mkdirSync(join(repo, 'extensions/demo'), { recursive: true });
  writeFileSync(join(repo, 'extensions/demo/index.ts'), 'export default function demo() {}\n');
  const manifest = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
  manifest.pi.extensions = ['./extensions/demo'];
  writeFileSync(join(repo, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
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
    return res.stdout;
  }
  assert.match(make('workspace-check'), /AGENTS link: missing/);
  make('workspace-contract-only');
  assert.ok(!existsSync(join(workspace, '.pi')));
  const collision = join(workspace, '.pi/extensions/demo');
  mkdirSync(join(workspace, '.pi'), { mode: 0o700 });
  mkdirSync(collision, { recursive: true });
  writeFileSync(join(collision, 'index.js'), 'unmanaged');
  make('workspace-init', false);
  assert.equal(readFileSync(join(collision, 'index.js'), 'utf8'), 'unmanaged');
  rmSync(collision, { recursive: true });
  rmSync(join(repo, 'config/kuberc'));
  make('workspace-init', false);
  assert.ok(!existsSync(join(home, '.kube')));
  copyFileSync(new URL('../config/kuberc', import.meta.url), join(repo, 'config/kuberc'));
  stub('npm', 'exit 1');
  make('workspace-init', false);
  stub('npm', npm);
  // A former managed extension is removed on reinstall; unknown ones are preserved.
  writeFileSync(join(workspace, '.pi/pi-workspace-kit-managed.json'), '{"version":1,"extensions":["demo","work-memory"]}');
  mkdirSync(join(workspace, '.pi/extensions/work-memory'), { recursive: true });
  mkdirSync(join(workspace, '.pi/extensions/mine'));
  const installed = make('workspace-init');
  assert.match(installed, /kuberc: ready/);
  assert.ok(!existsSync(join(workspace, '.pi/extensions/work-memory')));
  assert.ok(!existsSync(join(bin, 'python3.calls')));
  const check = make('workspace-check');
  assert.equal(check.match(/Pi extension \([^)]+\): ready/g)?.length, 1);
  assert.match(check, /Pi extension \(mine\): unmanaged \(preserved\)/);
  assert.match(check, /Pi extension manifest: ready/);
  writeFileSync(join(workspace, '.pi/extensions/package-lock.json'), '{}');
  assert.match(make('workspace-check'), /Pi extension manifest: drifted/);
  writeFileSync(join(workspace, '.pi/extensions/demo/index.ts'), 'drift');
  assert.match(make('workspace-check'), /Pi extension \(demo\): drifted/);
});
