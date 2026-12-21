import { readdirSync, realpathSync } from 'node:fs';
import { isName, isRepo, resolveExact } from '../extensions/shared/repository.ts';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const defaultRoot = fileURLToPath(new URL('../../', import.meta.url));

function resolveRepo(root: string, query: string) {
  const result = resolveExact(root, query);
  if (result) return result;
  const needle = query.toLowerCase();
  const candidates = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.toLowerCase().includes(needle) && isRepo(root, entry.name))
    .map((entry) => entry.name)
    .sort();
  return { status: candidates.length > 1 ? 'ambiguous' : 'not-found', candidates };
}

function cli() {
  const { values, positionals } = parseArgs({
    options: { 'workspace-root': { type: 'string' }, help: { type: 'boolean', short: 'h' } },
    allowPositionals: true,
  });
  if (values.help) {
    console.log('Usage: node scripts/resolve-repo.ts [--workspace-root PATH] -- REPO_OR_ALIAS');
    return;
  }
  if (positionals.length !== 1 || !isName(positionals[0])) {
    throw new Error('Expected one repository name or alias, not a path. See --help.');
  }
  const root = realpathSync(values['workspace-root'] ?? defaultRoot);
  const result = resolveRepo(root, positionals[0]);
  console.log(JSON.stringify(result));
  if (result.status !== 'resolved') process.exitCode = 1;
}

try {
  cli();
} catch (error) {
  console.error(!(error instanceof Error) || 'code' in error ? 'Cannot resolve repository; check the arguments and workspace access. See --help.' : error.message);
  process.exitCode = 2;
}
