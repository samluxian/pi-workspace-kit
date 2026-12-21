import { closeSync, constants, copyFileSync, fchmodSync, lstatSync, openSync, readFileSync,
  renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const start = '# >>> pi-workspace-kit bash cosmetics >>>';
const end = '# <<< pi-workspace-kit bash cosmetics <<<';

function update(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (info && !info.isFile()) throw new Error();
  const text = info ? new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(path)) : '';
  const template = readFileSync(new URL('../config/bashrc-cosmetics.sh', import.meta.url), 'utf8');
  const block = [start, template.replace(/\n+$/, ''), end].join('\n');
  const first = text.indexOf(start);
  const last = text.indexOf(end);
  let updated: string;
  if (first !== -1 || last !== -1) {
    if (first < 0 || last < first || first !== text.lastIndexOf(start) || last !== text.lastIndexOf(end)) throw new Error();
    updated = text.slice(0, first) + block + text.slice(last + end.length);
  } else updated = text + (text && !text.endsWith('\n') ? '\n' : '') + block + '\n';
  if (updated === text) return console.log('Bash cosmetics already current.');

  const backup = path + '.pi-workspace-kit.bak';
  if (info && !lstatSync(backup, { throwIfNoEntry: false })) copyFileSync(path, backup, constants.COPYFILE_EXCL);
  const tmp = join(dirname(path), '.pi-bashrc-' + randomUUID());
  const fd = openSync(tmp, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, updated);
      if (info) fchmodSync(fd, info.mode & 0o777);
    } finally { closeSync(fd); }
    renameSync(tmp, path);
  } finally { rmSync(tmp, { force: true }); }
  console.log('Updated Bash cosmetics. Open a new terminal to activate.');
}

try {
  if (!process.argv[2]) throw new Error();
  update(process.argv[2]);
} catch {
  console.error('Cannot update bashrc. Check permissions, symlinks and managed markers.');
  process.exitCode = 1;
}
