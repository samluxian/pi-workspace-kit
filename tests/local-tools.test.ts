import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { report } from '../.agents/skills/kubernetes-platform-guidance/scripts/workload_usage_report.ts';

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'local tools '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const stub = (name: string, script: string) => writeFileSync(join(bin, name), '#!/bin/bash\nset -eu\n' + script, { mode: 0o700 });
  function run(path: string, args: string[], status = 0) {
    const result = spawnSync(path.endsWith('.sh') ? 'bash' : process.execPath, [path, ...args],
      { encoding: 'utf8', env: { ...process.env, HOME: root, PATH: bin + ':' + process.env.PATH } });
    assert.equal(result.status, status, result.stderr);
    return result.stdout + result.stderr;
  }
  return { root, stub, run };
}

test('Markdown: duplicate Unicode anchors, code fences, ignored templates and removed paths', t => {
  const { root, run } = fixture(t);
  const script = '.agents/skills/repo-docs-refresh/scripts/check-doc-links.ts';
  writeFileSync(join(root, 'guide.md'), '# 安裝 API\n# 安裝 API\n<a id="other">\n~~~\n[ignored](missing)\n~~~');
  writeFileSync(join(root, 'template.md'), '<!-- doc-links: ignore -->\n[ignored](missing)');
  const file = join(root, 'README.md');
  writeFileSync(file, '[link](guide.md#安裝-api-1) [ok](guide.md#other)');
  assert.match(run(script, [root]), /^OK:/);
  writeFileSync(file, '[bad](guide.md#gone)\n[missing](removed.md)\nold/path PRIVATE_MARKER');
  const output = run(script, ['--removed', 'old/path', root], 1);
  assert.match(output, /BROKEN ANCHOR README.md:1/);
  assert.match(output, /BROKEN LINK  README.md:2/);
  assert.match(output, /LEFTOVER REF .*README.md:3/);
  assert.doesNotMatch(output, /PRIVATE_MARKER/);
  run(script, ['--removed'], 2);
});

test('bash cosmetics preserve permissions and backup; reject duplicate markers and symlinks', t => {
  const { root, run } = fixture(t);
  const file = join(root, 'rc');
  const setup = (status = 0) => run('scripts/setup-ubuntu-shell.sh', ['--bashrc', file], status);
  writeFileSync(file, 'alias ll=ls', { mode: 0o640 });
  setup();
  const first = readFileSync(file, 'utf8');
  assert.ok(first.startsWith('alias ll=ls\n# >>>'));
  assert.equal(statSync(file).mode & 0o777, 0o640);
  assert.match(setup(), /already current/);
  assert.equal(readFileSync(file + '.pi-workspace-kit.bak', 'utf8'), 'alias ll=ls');
  writeFileSync(file, first + first);
  setup(1);
  assert.equal(readFileSync(file, 'utf8'), first + first);
  rmSync(file);
  symlinkSync(file + '.pi-workspace-kit.bak', file);
  setup(1);
  assert.equal(readFileSync(file, 'utf8'), 'alias ll=ls');
});

test('Terraform preflight restricts Terraform invocation to fmt check', t => {
  const { root, run, stub } = fixture(t);
  const tool = '.agents/skills/terraform-workflow-guidance/scripts/terraform_repository_preflight.ts';
  run(tool, [], 2);
  run(tool, [root], 1);
  mkdirSync(join(root, '.git'));
  stub('git', 'echo "$*"');
  stub('terraform', '[[ "$*" == "fmt -check -recursive ." ]]');
  const output = run(tool, [root]);
  assert.match(output, /diff --cached --name-status/);
  assert.match(output, /terraform fmt check: OK/);
});

const args = ['--project', 'sample', '--namespace', 'api', '--namespace', 'jobs'];
function series(samples: number[]) {
  return { resource: { labels: { container_name: 'web' } },
    points: samples.map((doubleValue, i) => ({ interval: { endTime: String(i) }, value: { doubleValue } })).reverse() };
}

test('Monitoring pagination preserves filters; HPA episodes use chronological replica means', async () => {
  const urls: URL[] = [];
  const result = await report([...args, '--request', '500m', '--target-percent', '80', '--json'], async url => {
    urls.push(url);
    return urls.length === 1 ? { timeSeries: [series([0.8, 0.1, 0.8])], nextPageToken: 'next' }
      : { timeSeries: [series([0.4, 0.3, 0.6])] };
  }, 1700000000000);
  assert.equal(urls.length, 2);
  assert.equal(urls[1]?.searchParams.get('pageToken'), 'next');
  urls[1]?.searchParams.delete('pageToken');
  assert.equal(urls[1]?.href, urls[0]?.href);
  assert.match(urls[0]?.searchParams.get('filter') ?? '', /"api" OR .*"jobs"/);
  const [row] = JSON.parse(result).rows;
  assert.equal(row.typical_replicas, 2);
  assert.equal(row.minutes_above, 10);
  assert.equal(row.episodes_above, 2);
  assert.equal(row.startup_median, 0.8);
  assert.equal(row.p50, 0.6);
});

test('Monitoring validates inputs, rejects looping pages and suppresses API errors', async () => {
  const read = async () => ({ nextPageToken: 'same' });
  await assert.rejects(report(args, read));
  await assert.rejects(report([...args, '--request', '1Gi'], read));
  await assert.rejects(report(args, async () => ({ error: 'PRIVATE_MARKER' })), e => !String(e).includes('PRIVATE_MARKER'));
  const result = await report([...args, '--metric', 'memory'], async url => {
    assert.equal(url.searchParams.get('aggregation.perSeriesAligner'), 'ALIGN_MEAN');
    assert.match(url.searchParams.get('filter') ?? '', /non-evictable/);
    return { timeSeries: [series([2**30])] };
  });
  assert.match(result, /values in Mi/);
  assert.match(result, /1024/);
});

const yq = spawnSync('yq', ['--version'], { encoding: 'utf8' });
const helm = '.agents/skills/helm-chart-best-practices/scripts/';
test('Helm summaries omit unrelated data and compare normalizes volatile labels', {
  skip: !/mikefarah.*version v4\./.test(yq.stdout ?? '') && 'requires mikefarah yq v4',
}, t => {
  const { root, run, stub } = fixture(t);
  const repo = join(root, 'repo');
  const target = join(repo, 'apps/demo');
  mkdirSync(target, { recursive: true });
  const doc = 'kind: ConfigMap\nmetadata:\n  name: demo\n  labels:\n    helm.sh/chart: v1\ndata:\n  APP_ENV: dev\n  OTHER: PRIVATE_MARKER\n';
  writeFileSync(join(target, 'manifest.yaml'), doc);
  stub('helm', '[[ "$1" == template ]]\ncat "$3/manifest.yaml"');
  const keysOnly = JSON.parse(run(helm + 'render_summary.ts', ['--release', 'app', '--chart', target]));
  assert.deepEqual(keysOnly.dataKeys, ['APP_ENV', 'OTHER']);
  assert.equal(keysOnly.selectedData, undefined);
  const output = run(helm + 'render_summary.ts', ['--release', 'app', '--chart', target, '--config-keys', 'APP_ENV']);
  assert.equal(JSON.parse(output).selectedData.APP_ENV, 'dev');
  assert.doesNotMatch(output, /PRIVATE_MARKER/);
  stub('git', `case "$1" in
    rev-parse) echo base ;;
    archive) tar -cf "\${2#--output=}" apps ;;
    init) if [[ "$PWD" == */head ]]; then sed -i 's/v1/v2/' apps/demo/manifest.yaml; fi ;;
    *) exit 1 ;;
  esac`);
  const flags = ['--repo', repo, '--base', 'HEAD', '--targets', 'apps/*', '--render', 'cat {target}/manifest.yaml'];
  const compare = helm + 'render_compare.ts';
  assert.match(run(compare, flags), /unchanged apps\/demo dev/);
  assert.match(run(compare, [...flags, '--keep-volatile', '--allow', 'helm.sh/chart']), /2 lines, 0 unexpected/);
  assert.match(run(compare, [...flags, '--env-marker', 'values.{env}.yaml']), /skipped/);
  // Synthetic markers only: changes in either Secret payload field must disappear before diff.
  writeFileSync(join(target, 'manifest.yaml'),
    'kind: Secret\ndata:\n  example: v1\nstringData:\n  example: v1\n');
  const redacted = run(compare, [...flags, '--diff']);
  assert.match(redacted, /unchanged/);
  assert.doesNotMatch(redacted, /example: v[12]/);
  writeFileSync(join(target, 'manifest.yaml'), 'invalid: [');
  assert.match(run(compare, flags, 1), /FAILED/);
});
