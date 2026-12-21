import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

const helper = new URL('../scripts/workspace.ts', import.meta.url).pathname;
function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'workspace helper '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'settings.json');
  const run = (...args: string[]) => {
    const result = spawnSync(process.execPath, [helper, ...args], { encoding: 'utf8' });
    return { status: result.status, out: result.stdout.trim() };
  };
  return { dir, file, run };
}

test('web-access registration keeps one parent entry and preserves unrelated settings', t => {
  const { file, run } = fixture(t);
  writeFileSync(file, JSON.stringify({ theme: 'dark', packages: ['../pi-workspace-kit', 'npm:pi-web-access@1',
    { source: 'npm:pi-web-access', extensions: [], skills: ['a'] }, 'npm:other'] }));
  assert.equal(run('unregister-package', file, '../pi-workspace-kit').status, 0);
  assert.equal(run('register-web-access', file, 'npm:pi-web-access').status, 0);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')),
    { theme: 'dark', packages: ['npm:pi-web-access', 'npm:other'] });
  writeFileSync(file, JSON.stringify({ packages: ['../pi-workspace-kit'] }));
  run('unregister-package', file, '../pi-workspace-kit');
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {});
});

test('invalid or non-object settings are never replaced', t => {
  const { file, run } = fixture(t);
  for (const text of ['{bad', '[]', 'null']) {
    for (const command of ['unregister-package', 'register-web-access']) {
      writeFileSync(file, text);
      assert.equal(run(command, file, 'npm:pi-web-access').status, 1);
      assert.equal(readFileSync(file, 'utf8'), text);
    }
  }
  assert.equal(run('web-access-status', file, 'npm:pi-web-access', file).out, 'missing');
  writeFileSync(file, '{bad');
  assert.equal(run('web-access-status', file, 'npm:pi-web-access', file).out, 'settings-invalid');
});

test('web-access status distinguishes ready, drifted and child-only registrations', t => {
  const { dir, file, run } = fixture(t);
  const pkg = join(dir, 'pkg');
  mkdirSync(pkg);
  const status = () => run('web-access-status', file, 'npm:pi-web-access', pkg).out;
  writeFileSync(file, JSON.stringify({ packages: ['npm:pi-web-access'] }));
  assert.equal(status(), 'drifted');
  writeFileSync(join(pkg, 'package.json'), '{"name":"pi-web-access","version":"2"}');
  assert.equal(status(), 'ready');
  assert.equal(run('package-version', pkg).out, '2');
  writeFileSync(file, JSON.stringify({ packages: [{ source: 'npm:pi-web-access', extensions: [] }] }));
  assert.equal(status(), 'drifted');
});

test('inventory and ownership records reject unsafe names', t => {
  const { file, run } = fixture(t);
  writeFileSync(file, JSON.stringify({ pi: { extensions: ['./extensions/b', './extensions/a'] } }));
  assert.deepEqual(run('inventory', file), { status: 0, out: 'a\nb' });
  for (const entry of ['./extensions/shared', '../x', './extensions/..']) {
    writeFileSync(file, JSON.stringify({ pi: { extensions: [entry] } }));
    assert.equal(run('inventory', file).status, 1, entry);
  }
  assert.equal(run('managed-write', file, 'b', 'a').status, 0);
  assert.deepEqual(run('managed-list', file), { status: 0, out: 'a\nb' });
  assert.equal(run('managed-write', file, '../x').status, 1);
  writeFileSync(file, JSON.stringify({ version: 1, extensions: ['..'] }));
  assert.equal(run('managed-list', file).status, 1);
  assert.equal(run('unknown').status, 1);
});
