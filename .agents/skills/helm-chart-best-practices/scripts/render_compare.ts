#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, globSync, lstatSync, mkdirSync, mkdtempSync,
  realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const usage = `Usage:
  render_compare.ts --repo DIR --base REF --render 'CMD {target} {env}' --targets 'GLOB...' [options]

Renders every target/environment pair in a base snapshot and in the head snapshot,
normalizes the output, and reports which pairs changed.

Required:
  --repo DIR            Consumer repository root.
  --base REF            Base Git ref, for example origin/main or HEAD.
  --render CMD          Render command run from the snapshot root. {target} and {env}
                        are replaced; stdout must be the rendered manifests.
  --targets GLOBS       Space-separated directory globs relative to --repo.

Options:
  --head REF            Head Git ref. Default: the working tree, including uncommitted changes.
  --envs LIST           Space-separated environments. Default: dev.
  --env-marker GLOB     Skip a pair unless GLOB matches inside the target directory.
                        {env} is replaced, for example 'values.*.{env}.yaml'.
  --package SRC         Package a chart from source as GITDIR:REF:CHARTPATH. Repeatable.
  --package-file TGZ    Use an existing chart package. Repeatable.
                        Packages replace matching name/version dependencies in each
                        target's charts/ directory, so private registries are not needed.
  --allow REGEX         Diff lines matching REGEX are expected. Repeatable.
  --keep-volatile       Keep helm.sh/chart labels and checksum/* annotations.
  --diff                Print normalized diffs for changed pairs.

Output: one line per pair: unchanged, changed (N lines, U unexpected), skipped or FAILED.
Secret data and stringData values are redacted before comparison, so Secret value
changes are not detected. Snapshots stay in a private temporary directory that is
removed on exit. Exit status: 0 when all renders succeed, 1 on a render failure,
2 on usage errors.
Requires: git, helm (for --package), Mike Farah yq v4, tar, diff and grep.`;
const string = { type: 'string' } as const;
const multiple = { ...string, multiple: true, default: [] as string[] } as const;
function argumentsForCompare() {
  const { values: v } = parseArgs({ options: {
    repo: string, base: string, head: string, render: string, targets: string,
    envs: { ...string, default: 'dev' }, 'env-marker': string,
    package: multiple, 'package-file': multiple, allow: multiple,
    'keep-volatile': { type: 'boolean' }, diff: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (v.help) { console.log(usage); process.exit(0); }
  if (!v.repo || !v.base || !v.render || !v.targets?.trim() || !v.envs.trim()) throw new Error();
  const patterns = v.targets.trim().split(/\s+/);
  const envs = v.envs.trim().split(/\s+/);
  if (envs.some(e => !/^[\w.-]+$/.test(e) || e === '..') ||
      [...patterns, v['env-marker'] ?? ''].some(p => p.startsWith('/') || p.includes('..') || p.includes('\\'))) throw new Error();
  const packages = v.package.map(spec => {
    const [dir, ref, chart, ...rest] = spec.split(':');
    if (!dir || !ref || !chart || rest.length || chart.startsWith('/') || chart.includes('..')) throw new Error();
    return { dir, ref, chart };
  });
  return { ...v, repo: realpathSync(v.repo), base: v.base, render: v.render, patterns, envs, packages };
}

function run(command: string, args: string[], cwd: string, input?: string, diff = false) {
  const result = spawnSync(command, args, { cwd, input, encoding: 'utf8', timeout: 120000,
    maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } });
  if (result.status !== 0 && !(diff && result.status === 1)) throw new Error();
  return result.stdout;
}

function archive(repo: string, ref: string, dest: string, chart?: string) {
  const revision = run('git', ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'], repo).trim();
  const output = join(dest, '..', basename(dest) + '.tar');
  run('git', ['archive', '--output=' + output, revision, '--', ...(chart ? [chart] : [])], repo);
  run('tar', ['-xf', output], dest);
  rmSync(output);
}

function inject(target: string, packages: string) {
  if (!lstatSync(join(target, 'Chart.yaml'), { throwIfNoEntry: false })?.isFile()) return;
  const rows = run('yq', ['-r', '.dependencies[]? | [.name, .version] | @tsv', 'Chart.yaml'], target);
  for (const row of rows.split('\n')) {
    const [name, version] = row.split('\t');
    if (!name || !version || !/^[\w.-]+$/.test(name) || !/^[\w.+-]+$/.test(version)) continue;
    const file = name + '-' + version + '.tgz';
    if (!existsSync(join(packages, file))) continue;
    const charts = join(target, 'charts');
    mkdirSync(charts, { recursive: true });
    if (realpathSync(charts) !== charts) throw new Error();
    for (const old of globSync(name + '-*.tgz', { cwd: charts })) rmSync(join(charts, old));
    copyFileSync(join(packages, file), join(charts, file));
  }
}

function compare(work: string, options: ReturnType<typeof argumentsForCompare>) {
  const pkg = join(work, 'pkg');
  mkdirSync(pkg);
  for (const { dir, ref, chart } of options.packages) {
    const src = mkdtempSync(join(work, 'src-'));
    archive(dir, ref, src, chart);
    const path = resolve(src, chart);
    if (realpathSync(path) !== path) throw new Error();
    run('helm', ['package', path, '-d', pkg], src);
  }
  for (const file of options['package-file']) copyFileSync(file, join(pkg, basename(file)));
  const targets = new Set<string>();
  const snapshots = [join(work, 'base'), join(work, 'head')];
  for (const [i, cwd] of snapshots.entries()) {
    const ref = i === 0 ? options.base : options.head;
    mkdirSync(cwd);
    if (ref) archive(options.repo, ref, cwd);
    else cpSync(options.repo, cwd, { recursive: true, verbatimSymlinks: true,
      filter: path => path !== join(options.repo, '.git') });
    run('git', ['init', '-q'], cwd);
    for (const target of globSync(options.patterns, { cwd })) {
      const dir = resolve(cwd, target);
      if (!lstatSync(dir).isDirectory()) continue;
      if (realpathSync(dir) !== dir || !/^[\w./-]+$/.test(target) || target.startsWith('-')) throw new Error();
      targets.add(target);
      if (options.packages.length || options['package-file'].length) inject(dir, pkg);
    }
  }

  const remove = 'del(.. | select((key | type) == "!!str" and (key == "helm.sh/chart" or (key | test("^checksum/"))))) | ';
  const redact = 'with(.. | select(.kind == "Secret"); .data[]? = "<redacted>" | .stringData[]? = "<redacted>")';
  const expr = (options['keep-volatile'] ? '' : remove) + redact + ' | sort_keys(..)';
  let failed = false;
  for (const target of [...targets].sort()) for (const env of options.envs) {
    const label = target + ' ' + env;
    const marker = options['env-marker']?.replaceAll('{env}', env);
    if (marker && !snapshots.some(cwd => globSync(marker, { cwd: join(cwd, target) }).length)) {
      console.log('skipped   ' + label);
      continue;
    }
    const command = options.render.replaceAll('{target}', target).replaceAll('{env}', env);
    try {
      for (const [i, cwd] of snapshots.entries()) {
        const dir = join(cwd, target);
        let yaml = '';
        if (existsSync(dir)) {
          if (realpathSync(dir) !== dir) throw new Error();
          const raw = run('bash', ['-c', command], cwd);
          yaml = run('yq', ['-P', expr, '-'], cwd, raw).replace(/^# Source:.*\n/gm, '');
        }
        writeFileSync(join(work, String(i)), yaml, { mode: 0o600 });
      }
      const diff = run('diff', ['0', '1'], work, undefined, true).trimEnd();
      const lines = diff.split('\n').filter(line => /^[<>]/.test(line));
      if (!lines.length) { console.log('unchanged ' + label); continue; }
      let extra = lines;
      for (const pattern of options.allow) {
        extra = run('grep', ['-Ev', '--', pattern], work, extra.join('\n'), true).split('\n').filter(Boolean);
      }
      console.log('changed   ' + label + ' (' + lines.length + ' lines, ' + extra.length + ' unexpected)');
      if (options.diff) console.log(diff.replace(/^/gm, '    '));
      else if (options.allow.length) for (const line of extra) console.log('    ' + line);
    } catch {
      console.log('FAILED    ' + label);
      failed = true;
    }
  }
  if (failed) process.exitCode = 1;
}

try {
  const options = argumentsForCompare();
  if (!/mikefarah.*version v4\./.test(run('yq', ['--version'], process.cwd()))) throw new Error();
  const temp = realpathSync(tmpdir());
  if (temp === options.repo || temp.startsWith(options.repo + '/')) throw new Error();
  const work = realpathSync(mkdtempSync(join(temp, 'render-compare-')));
  try { compare(work, options); }
  catch { console.error('Snapshot or chart preparation failed.'); process.exitCode = 1; }
  finally { rmSync(work, { recursive: true, force: true }); }
} catch {
  console.error(usage);
  process.exitCode = 2;
}
