import { constants, fstatSync, lstatSync, openSync, readFileSync, closeSync } from 'node:fs';
import { join } from 'node:path';

const aliasFile = '.pi-repo-aliases.json';

export function isName(name: unknown): name is string {
  return typeof name === 'string' && name.length > 0 && name !== '.' && name !== '..'
    && !/[/\\\x00-\x1f\x7f]/.test(name);
}

export function isRepo(root: string, name: string) {
  if (!isName(name)) return false;
  const dir = join(root, name);
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return false;
  const marker = lstatSync(join(dir, '.git'), { throwIfNoEntry: false });
  // Worktrees and submodules can use a gitfile. Do not read it or follow links.
  return marker?.isDirectory() || marker?.isFile();
}

function loadAliases(root: string): Record<string, unknown> {
  let fd;
  try {
    fd = openSync(join(root, aliasFile), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return {};
    throw new Error(`Cannot open ${aliasFile}; use a regular, non-symlink JSON file.`);
  }
  try {
    if (!fstatSync(fd).isFile()) throw new Error();
    const aliases = JSON.parse(readFileSync(fd, 'utf8'));
    if (!aliases || typeof aliases !== 'object' || Array.isArray(aliases)) throw new Error();
    return aliases;
  } catch {
    throw new Error(`Invalid ${aliasFile}; expected a JSON object mapping aliases to directory names.`);
  } finally {
    closeSync(fd);
  }
}

// Runtime lookups never enumerate siblings. Only the explicit CLI offers suggestions.
export function resolveExact(root: string, query: string) {
  if (!isName(query)) return;
  const resolved = (name: string, matchedBy: 'alias' | 'exact') => ({ status: 'resolved' as const, matchedBy, path: join(root, name) });
  if (isRepo(root, query)) return resolved(query, 'exact');

  const aliases = loadAliases(root);
  if (Object.hasOwn(aliases, query)) {
    const name = aliases[query];
    if (!isName(name)) throw new Error(`Invalid alias target in ${aliasFile}; use a first-level directory name.`);
    if (isRepo(root, name)) return resolved(name, 'alias');
    return { status: 'stale-alias' as const, candidates: [] };
  }
}
