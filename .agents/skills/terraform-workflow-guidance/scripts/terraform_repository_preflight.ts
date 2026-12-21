#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { lstatSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

function preflight(root: string) {
  const cwd = realpathSync(root);
  const directory = (path: string) => lstatSync(join(cwd, path), { throwIfNoEntry: false })?.isDirectory();
  if (!directory('.git')) throw new Error();
  function run(command: string, ...args: string[]) {
    return spawnSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env,
      GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' } });
  }
  function helper(name: string) {
    return directory('scripts') && lstatSync(join(cwd, 'scripts', name), { throwIfNoEntry: false })?.isFile();
  }
  console.log('== repo ==\npath: ' + cwd);
  for (const [label, ...args] of [
    ['branch: ', 'branch', '--show-current'],
    ['status-short:\n', 'status', '--short', '--untracked-files=all'],
    ['diff-name-status:\n', 'diff', '--name-status', 'HEAD'],
    ['cached-diff-name-status:\n', 'diff', '--cached', '--name-status'],
  ] as const) {
    process.stdout.write(label);
    if (run('git', ...args).status !== 0) throw new Error();
  }
  if (helper('list-services.sh')) {
    console.log('\n== services ==');
    if (run('bash', 'scripts/list-services.sh').status !== 0) throw new Error();
  } else console.log('\nWARN: scripts/list-services.sh not found');
  if (spawnSync('bash', ['-c', 'command -v terraform'], { cwd, stdio: 'ignore' }).status === 0) {
    console.log('\n== terraform fmt check ==');
    console.log('terraform fmt check: ' + (run('terraform', 'fmt', '-check', '-recursive', '.').status === 0 ? 'OK' : 'FAILED'));
  } else console.log('\nWARN: terraform not found in PATH');
  if (helper('detect-changes.sh')) {
    console.log('\n== detected changes vs origin/main...HEAD ==');
    run('bash', 'scripts/detect-changes.sh');
  }
}

if (process.argv.length !== 3 || !process.argv[2]) {
  console.error('Usage: terraform_repository_preflight.ts <terraform-repository>');
  process.exitCode = 2;
} else {
  try { preflight(process.argv[2]); } catch {
    console.error('ERROR: invalid Git repository or preflight failed');
    process.exitCode = 1;
  }
}
