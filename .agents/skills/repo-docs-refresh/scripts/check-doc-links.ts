#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { globSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const usage = 'Usage: check-doc-links.ts [--removed PATH]... [REPO_ROOT]';
function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    removed: { type: 'string', multiple: true }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return console.log(usage);
  if (positionals.length > 1 || values.removed?.includes('')) throw new Error();
  const root = realpathSync(positionals[0] ?? '.');
  const git = spawnSync('git', ['ls-files', '-zco', '--exclude-standard'], {
    cwd: root, env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  if (git.error && (!('code' in git.error) || git.error.code !== 'ENOENT')) throw git.error;
  if (git.status !== 0 && !git.error && !git.stderr.includes('not a git repository')) throw new Error();
  const files = git.status === 0 ? git.stdout.split('\0').filter(Boolean)
    : globSync('**/*', { cwd: root, exclude: ['**/.git/**', '**/node_modules/**'] });
  function inside(path: string) {
    try {
      const local = relative(root, realpathSync(path));
      return local !== '..' && !local.startsWith('../');
    } catch { return false; }
  }
  const cache = new Map<string, Set<string>>();
  function lines(path: string) {
    if (!inside(path) || !lstatSync(path).isFile()) return [];
    if (/(?:^|\/)(?:\.git|\.pi|\.ssh|\.kube|node_modules|\.venv[^/]*)(?:\/|$)/.test(relative(root, path))) return [];
    if (/(?:credentials?|secrets?|kubeconfig|\.tfstate|id_ed25519)/i.test(relative(root, path))) return [];
    if (/(?:^|\/)(?:\.env(?:\..*)?|.*\.tfstate(?:\..*)?|.*\.(?:pem|key)|kubeconfig|id_rsa)$/i.test(path)) return [];
    const source = readFileSync(path, 'utf8');
    return source.includes('\0') ? [] : source.split(/\r?\n/);
  }
  function* prose(input: string[]) {
    let fenced = false;
    for (const [i, line] of input.entries()) {
      if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
      else if (!fenced) yield { line, number: i + 1 };
    }
  }
  function anchors(path: string) {
    const known = cache.get(path);
    if (known) return known;
    const found = new Set<string>();
    const counts = new Map<string, number>();
    for (const { line } of prose(lines(path))) {
      for (const [, id] of line.matchAll(/<a\s+(?:name|id)="([^"]+)"/gi)) if (id) found.add(id);
      const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line)?.[1];
      if (!heading) continue;
      const slug = heading.replace(/`|\*\*|__|\[|\]\([^)]*\)/g, '').trim().toLowerCase()
        .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replaceAll(' ', '-');
      const n = counts.get(slug) ?? 0;
      counts.set(slug, n + 1);
      found.add(n ? slug + '-' + n : slug);
    }
    cache.set(path, found);
    return found;
  }

  for (const file of files) {
    if (!file.endsWith('.md') && !values.removed?.length) continue;
    const input = lines(resolve(root, file));
    for (const removed of values.removed ?? []) {
      if (file === removed || file.startsWith(removed.replace(/\/$/, '') + '/')) continue;
      for (const [i, line] of input.entries()) {
        if (!line.includes(removed)) continue;
        console.log('LEFTOVER REF (' + removed + ') ' + file + ':' + (i + 1));
        process.exitCode = 1;
      }
    }
    if (!file.endsWith('.md') || input.slice(0, 5).some(l => l.includes('<!-- doc-links: ignore -->'))) continue;
    for (const { line, number } of prose(input)) {
      for (const [, target] of line.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        if (!target || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue;
        const [path, ...parts] = target.split('#');
        const fragment = parts.join('#');
        const dest = resolve(root, path ? dirname(file) : '', path || file);
        if (!inside(dest)) console.log('BROKEN LINK  ' + file + ':' + number + ' -> ' + target);
        else if (fragment && dest.endsWith('.md') && !anchors(dest).has(fragment)) {
          console.log('BROKEN ANCHOR ' + file + ':' + number + ' -> ' + target);
        } else continue;
        process.exitCode = 1;
      }
    }
  }
  if (!process.exitCode) console.log('OK: no broken links, anchors, or leftover references found.');
}

try { main(); } catch {
  console.error('Cannot check repository. ' + usage);
  process.exitCode = 2;
}
