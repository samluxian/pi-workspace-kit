import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { root } from '../shared/client.ts';
import { isRepo } from '../shared/repository.ts';

import type { Hint } from '../shared/contracts.ts';

// Fixed metadata probes only. No directory traversal, script bodies or inferred permissions.
const markers = {
  'package.json': 'Node', 'tsconfig.json': 'TypeScript', 'pnpm-lock.yaml': 'pnpm',
  'package-lock.json': 'npm', 'yarn.lock': 'Yarn', 'bun.lock': 'Bun',
  'vitest.config.ts': 'Vitest', 'vitest.config.js': 'Vitest', 'jest.config.js': 'Jest',
  'jest.config.ts': 'Jest', 'pyproject.toml': 'Python', 'requirements.txt': 'Python',
  'pytest.ini': 'pytest', 'uv.lock': 'uv', 'go.mod': 'Go', 'Cargo.toml': 'Rust',
  'pom.xml': 'Maven', 'build.gradle': 'Gradle', 'build.gradle.kts': 'Gradle',
  'Makefile': 'Make', 'Chart.yaml': 'Helm',
};

export function projectContext(repo: string): Hint | undefined {
  if (!/^[\p{L}\p{N}_.-]+$/u.test(repo) || repo === '.' || repo === '..') return;
  const dir = join(root, repo);
  try {
    const stat = (path: string) => lstatSync(path, { throwIfNoEntry: false });
    if (!isRepo(root, repo)) return;
    const hints = new Set<string>();
    for (const [name, hint] of Object.entries(markers)) {
      if (stat(join(dir, name))?.isFile()) hints.add(hint);
    }
    if (!hints.size) return;
    const checks = [];
    if (hints.has('Node')) checks.push('inspect package scripts');
    if (hints.has('Make')) checks.push('inspect Make targets');
    if (hints.has('Python')) checks.push('check pytest/unittest configuration');
    if (hints.has('Go')) checks.push('go test');
    if (hints.has('Rust')) checks.push('cargo test');
    if (hints.has('Maven')) checks.push('mvn test');
    if (hints.has('Gradle')) checks.push('gradle test');
    if (hints.has('Helm')) checks.push('helm lint');
    return {
      role: 'custom', customType: 'project-hints', display: false, timestamp: Date.now(),
      content: 'Root metadata only; verify candidates and scope before use. No authorization.\n' +
        JSON.stringify({ repo, hints: [...hints], checks }),
    };
  } catch {
    // Unavailable metadata should not interrupt a turn.
  }
}
