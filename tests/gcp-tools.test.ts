import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { CommandError, io } from '../scripts/command.ts';
import * as tools from '../.agents/skills/gcp-incident-diagnosis/scripts/alert_tools.ts';
import * as incident from '../.agents/skills/gcp-incident-diagnosis/scripts/incident_evidence.ts';
import * as review from '../.agents/skills/gcp-project-security-review/scripts/project_security_review.ts';

// All cloud, cluster and forge access goes through io; tests never start a real client.
type Call = [string, string[]];
let calls: Call[] = [];
const original = { ...io };
function stubRun(reply: (command: string, args: string[]) => string | Error) {
  io.run = async (command, args) => {
    calls.push([command, args]);
    const value = reply(command, args);
    if (value instanceof Error) throw value;
    return value;
  };
}
beforeEach(() => { calls = []; incident.clearTokens(); });
afterEach(() => Object.assign(io, original));

const WINDOW = ['--project', 'demo', '--start', '2026-01-01T01:00:00Z', '--end', '2026-01-01T02:00:00Z'];
const SERVICE = ['--location', 'us-central1', '--service', 'api'];
const CTX = ['--context', 'demo-cluster', '--name', 'api'];
const call = (...argv: string[]) => tools.execute(tools.parse(argv));

test('alert tools: registry matches the skill and unsafe selectors fail before any client runs', () => {
  assert.equal(tools.TOOLS.size, 23);
  const skill = readFileSync(new URL('../.agents/skills/sre-investigation/SKILL.md', import.meta.url), 'utf8');
  for (const name of tools.TOOLS.keys()) assert.ok(skill.includes('`' + name + '`'), name);
  for (const argv of [
    ['get_pod_status', '--context', '-n', '--namespace', 'app', '--name', 'pod'],
    ['get_kubernetes_events', ...CTX, '--namespace', 'app', '--kind', 'Secret'],
    ['get_recent_commits', '--forge', 'gitlab', '--repo', '../admin'],
    ['get_recent_commits', '--forge', 'github', '--repo', 'a/b/c'],
    ['get_recent_commits', '--forge', 'bitbucket', '--repo', 'a/b'],
    ['query_cloud_logs', '--platform', 'gke', ...WINDOW, ...SERVICE],
    ['query_cloud_logs', '--platform', 'cloud-run', ...WINDOW, ...SERVICE, '--service', 'a" OR severity>=DEFAULT'],
    ['get_load_balancer_errors', '--rule', 'a', ...WINDOW.slice(0, 4), '--end', '2026-01-01T12:00:00Z'],
    ['search_similar_incidents', '--repo', 'api', '--query', ' '],
  ]) assert.throws(() => tools.parse(argv), argv.join(' '));
});

test('optional PI_KUBE_CONTEXT_PREFIX restricts contexts', t => {
  const argv = (context: string) => ['get_pod_status', '--context', context, '--namespace', 'app', '--name', 'pod'];
  t.after(() => { delete process.env.PI_KUBE_CONTEXT_PREFIX; });
  process.env.PI_KUBE_CONTEXT_PREFIX = 'connectgateway_';
  assert.throws(() => tools.parse(argv('gke_demo_zone_cluster')));
  assert.equal(tools.parse(argv('connectgateway_demo_global_cluster')).context, 'connectgateway_demo_global_cluster');
});

test('kubectl uses only fixed get projections on the explicit context', async () => {
  for (const [tool, [resource, fields]] of Object.entries(tools.KUBE)) {
    calls = [];
    const row = (suffix: string) => [...fields.split(' ').slice(1).map(() => 'field'), suffix].join('\t') + '\n';
    stubRun((_, args) => args.at(-1) === 'jsonpath={.metadata.uid}' ? 'id' : row('id') + row('other'));
    const argv = [tool, ...CTX, ...(resource === 'nodes' ? [] : ['--namespace', 'app']),
      ...(resource === 'events' ? ['--kind', 'Pod'] : [])];
    const data = await call(...argv);
    assert.equal((data.entries as unknown[]).length, resource === 'replicasets.apps' ? 1 : 2, tool);
    for (const [command, args] of calls) {
      assert.equal(command, 'kubectl');
      assert.deepEqual(args.slice(0, 2), ['--context', 'demo-cluster']);
      assert.ok(args.includes('get'));
      assert.equal(args.includes('--namespace'), resource !== 'nodes');
      assert.ok(args.at(-1)?.startsWith('jsonpath='));
      assert.ok(!args.at(-1)?.includes('message'));
    }
  }
  stubRun(() => new CommandError('failed', 'Error from server (Forbidden): PRIVATE', 1));
  assert.deepEqual(await call('get_pod_status', ...CTX, '--namespace', 'app'), { status: 'permission-denied' });
});

const nested = (paths: string[]) => {
  const row: Record<string, unknown> = { description: 'hidden' };
  for (const path of paths) {
    const keys = path.split('.');
    let node = row;
    for (const key of keys.slice(0, -1)) node = (node[key] ??= { body: 'hidden' }) as Record<string, unknown>;
    node[keys.at(-1)!] = 'field';
  }
  return row;
};

for (const [forge, cli, repoPath] of [['gitlab', 'glab', 'projects/team%2Fapi/'], ['github', 'gh', 'repos/team/api/']] as const) {
  test(forge + ' returns metadata and diff statistics only', async () => {
    for (const tool of Object.keys(tools.GIT)) {
      const pipeline = tool === 'get_pipeline_status';
      stubRun(() => {
        const row = nested(Object.values(tools.GIT[tool]![forge][1]));
        return JSON.stringify(pipeline ? row : [row]);
      });
      const data = await call(tool, '--forge', forge, '--repo', 'team/api', ...(pipeline ? ['--pipeline', '1'] : []));
      assert.equal(data.status, 'ok');
      assert.deepEqual(Object.keys((data.entries as object[])[0]!), Object.keys(tools.GIT[tool]![forge][1]));
      assert.doesNotMatch(JSON.stringify(data), /hidden/);
      const [command, args] = calls.at(-1)!;
      assert.equal(command, cli);
      assert.deepEqual(args.slice(0, 3), ['api', '--method', 'GET']);
      assert.ok(args.at(-1)!.startsWith(repoPath));
    }
    const files = ['app/values-prod.yaml', 'src/a.py'];
    stubRun(() => forge === 'github'
      ? JSON.stringify(files.map(filename => ({ filename, additions: 1, deletions: 0, patch: 'hidden' })))
      : JSON.stringify({ data: { project: { mergeRequest: { diffStats: files.map(path => ({ path, additions: 1, deletions: 0, diff: 'hidden' })) } } } }));
    for (const [tool, count] of [['get_merge_request_diff', 2], ['get_helm_values_diff', 1]] as const) {
      const data = await call(tool, '--forge', forge, '--repo', 'team/api', '--mr', '5');
      assert.equal((data.entries as unknown[]).length, count);
      assert.doesNotMatch(JSON.stringify(data), /hidden/);
      const [command, args] = calls.at(-1)!;
      assert.equal(command, cli);
      assert.ok(forge === 'github' ? args.at(-1)!.startsWith('repos/team/api/pulls/5/files') : args[3]!.includes('diffStats'));
    }
  });
}

test('gitlab GraphQL errors are not surfaced', async () => {
  stubRun(() => JSON.stringify({ errors: [{ message: 'PRIVATE' }] }));
  assert.deepEqual(await call('get_merge_request_diff', '--forge', 'gitlab', '--repo', 'team/api', '--mr', '5'), { status: 'graphql-error' });
});

test('local knowledge reads bounded memory and a dedicated non-symlink catalog', async t => {
  stubRun((command, args) => {
    assert.equal(command, process.execPath);
    assert.ok(args[0]!.endsWith('scripts/work.ts'));
    return args.includes('catalog')
      ? JSON.stringify({ enabled: true, services: [{ name: 'api' }, { name: 'other' }] })
      : JSON.stringify({ enabled: true, history: ['decision', 'incident'].map(kind => ({ repo: 'api', kind, summary: 'timeout' })) });
  });
  assert.deepEqual((await call('get_service_dependencies', '--service', 'api')).entries, [{ name: 'api' }]);
  assert.deepEqual((await call('search_similar_incidents', '--repo', 'api', '--query', 'TIMEOUT')).entries,
    [{ repo: 'api', kind: 'incident', summary: 'timeout' }]);
  stubRun(() => JSON.stringify({ enabled: false }));
  assert.deepEqual(await call('get_service_dependencies', '--service', 'api'), { status: 'memory-disabled' });
  const root = mkdtempSync(join(tmpdir(), 'alert catalog '));
  const saved = tools.paths.root;
  t.after(() => { tools.paths.root = saved; rmSync(root, { recursive: true, force: true }); });
  tools.paths.root = root;
  assert.equal((await call('get_runbook', '--service', 'api')).status, 'catalog-unconfigured');
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, 'config/alert-services.json'), '{"api":{"owner":"team","runbook":["review"]},"bad":{"owner":"a b"}}');
  assert.deepEqual((await call('get_service_owner', '--service', 'api')).entries, [{ owner: 'team' }]);
  assert.deepEqual((await call('get_runbook', '--service', 'api')).entries, [{ step: 'review' }]);
  assert.equal((await call('get_service_owner', '--service', 'bad')).status, 'invalid-catalog-entry');
});

test('logging is project, resource, time and field scoped; failures never surface raw diagnostics', async () => {
  const log = { timestamp: '2026-01-01T01:15:00Z', severity: 'INFO', textPayload: 'do-not-return',
    httpRequest: { status: 503, requestUrl: 'do-not-return' }, resource: { labels: { revision_name: 'rev' } } };
  stubRun(() => JSON.stringify([log]));
  const args = incident.parseArgs(['cloud-run', '--project', 'example-project', '--location', 'us-central1',
    '--start', '2026-01-01T09:00:00+08:00', '--end', '2026-01-01T01:30:00Z', '--service', 'example-service']);
  const evidence = await incident.readLogs(args);
  const [command, argv] = calls[0]!;
  assert.equal(command, 'gcloud');
  assert.deepEqual(argv.slice(0, 2), ['logging', 'read']);
  for (const part of ['resource.labels.service_name="example-service"', 'timestamp>="2026-01-01T01:00:00Z"',
    'timestamp<="2026-01-01T01:30:00Z"', '(severity>=WARNING OR httpRequest.status>=400)']) assert.ok(argv[2]!.includes(part), part);
  assert.ok(argv.includes('--project=example-project') && argv.includes('--limit=50'));
  assert.ok(argv.includes('--format=json(' + incident.LOG_FIELDS + ')'));
  assert.equal((evidence as { entries: { http_status: number }[] }).entries[0]!.http_status, 503);
  assert.doesNotMatch(JSON.stringify(evidence), /do-not-return/);
  for (const [stderr, status] of [['PERMISSION_DENIED x', 'permission-denied'], ['SERVICE_DISABLED x', 'api-unavailable'],
    ['ERROR: no active account', 'authentication-unavailable'], ['boom', 'query-failed']]) {
    stubRun(() => new CommandError('failed', stderr + ' do-not-return', 1));
    assert.deepEqual(await incident.readLogs(args), { status, exit_code: 1 });
  }
  stubRun(() => new CommandError('missing'));
  assert.deepEqual(await incident.readLogs(args), { status: 'gcloud-unavailable' });
});

function monitoring(page: unknown, status = 200) {
  const requests: [URL, RequestInit][] = [];
  stubRun((command, args) => {
    assert.equal(command, 'gcloud');
    return args[1] === 'application-default' ? 'adc-token\n' : 'cli-token\n';
  });
  io.fetch = async (url, init) => {
    requests.push([url, init]);
    return new Response(JSON.stringify(page), { status });
  };
  return requests;
}
const point = (value: unknown) => ({ interval: { endTime: '2026-01-01T01:30:00Z' }, value });

test('Monitoring uses one bounded REST page with the CLI identity for tools and decodes point types', async () => {
  for (const [argv, value, expected] of [
    [['get_cloud_sql_metrics', '--instance', 'sql', '--metric', 'cpu'], { doubleValue: 0.42 }, 0.42],
    [['query_cloud_metrics', '--platform', 'cloud-run', '--metric', 'latency', ...SERVICE], { distributionValue: { count: '2', mean: 17.5 } }, 17.5],
    [['query_cloud_metrics', '--platform', 'cloud-run', '--metric', 'memory', ...SERVICE], { distributionValue: {} }, null],
    [['query_cloud_metrics', '--platform', 'cloud-run', '--metric', 'requests', ...SERVICE], { int64Value: '17' }, 17],
    [['get_cloud_sql_metrics', '--instance', 'sql', '--metric', 'connections'], { int64Value: '9007199254740993' }, '9007199254740993'],
  ] as const) {
    calls = [];
    incident.clearTokens();
    const requests = monitoring({ timeSeries: [{ resource: { labels: { pod_name: 'p' } }, points: [point(value)] }],
      nextPageToken: 'do-not-return', unreachable: ['x'] });
    const data = await call(...argv, ...WINDOW) as unknown as { series: { points: { value: unknown }[] }[] } & Record<string, unknown>;
    assert.equal(data.series[0]!.points[0]!.value, expected, argv.join(' '));
    assert.equal(data.possibly_truncated, true);
    assert.equal(data.partial_errors, true);
    assert.deepEqual(calls[0], ['gcloud', ['auth', 'print-access-token', '--quiet', '--verbosity=error']]);
    const [url, init] = requests[0]!;
    assert.equal(requests.length, 1);
    assert.equal(url.origin + url.pathname, 'https://monitoring.googleapis.com/v3/projects/demo/timeSeries');
    assert.equal(url.searchParams.get('view'), 'FULL');
    assert.equal(url.searchParams.get('pageSize'), '120');
    assert.equal(url.searchParams.get('interval.startTime'), '2026-01-01T01:00:00Z');
    assert.match(url.searchParams.get('filter')!, /^project="demo" AND metric\.type="/);
    assert.equal(init.redirect, 'error');
    assert.deepEqual(init.headers, { Authorization: 'Bearer cli-token' });
    assert.doesNotMatch(JSON.stringify(data), /token|do-not-return/);
  }
  const sql = tools.parse(['get_cloud_sql_metrics', '--instance', 'sql', '--metric', 'cpu', ...WINDOW]);
  assert.match(incident.metricQuery(sql, 'm').get('filter')!, /resource\.label\.database_id="demo:sql"/);
});

test('Monitoring failures are distinct from no data and never echo bodies or tokens', async () => {
  const args = incident.parseArgs(['gke', '--project', 'p', '--location', 'l', '--cluster', 'c', '--namespace', 'n',
    '--pod', 'p', '--container', 'k', '--start', '2026-01-01T01:00:00Z', '--end', '2026-01-01T01:30:00Z']);
  const base = { metric: 'kubernetes.io/container/restart_count', meaning: 'cumulative_restart_counter' };
  monitoring({});
  assert.deepEqual(await incident.readMetrics(args), { ...base, status: 'no-data', series: [], possibly_truncated: false, partial_errors: false });
  assert.deepEqual(calls[0]![1].slice(0, 3), ['auth', 'application-default', 'print-access-token']);
  for (const [code, status] of [[401, 'authentication-unavailable'], [403, 'permission-denied'], [500, 'query-failed']] as const) {
    monitoring({ error: { message: 'do-not-return' } }, code);
    assert.deepEqual(await incident.readMetrics(args), { ...base, status });
  }
  monitoring({ timeSeries: 'bad' });
  assert.deepEqual(await incident.readMetrics(args), { ...base, status: 'query-failed' });
  incident.clearTokens();
  stubRun(() => new CommandError('failed', 'PRIVATE', 1));
  assert.deepEqual(await incident.readMetrics(args), { ...base, status: 'authentication-unavailable' });
  incident.clearTokens();
  stubRun(() => new CommandError('missing'));
  assert.deepEqual(await incident.readMetrics(args), { ...base, status: 'monitoring-client-unavailable' });
  incident.clearTokens();
  stubRun(() => 'token');
  io.fetch = async () => { throw Object.assign(new Error('do-not-return'), { name: 'TimeoutError' }); };
  assert.deepEqual(await incident.readMetrics(args), { ...base, status: 'timeout' });
});

test('standalone collector keeps independent evidence and rejects unbounded or injected scopes', async () => {
  io.run = async () => { throw new CommandError('missing'); };
  const output = JSON.parse(await incident.main(['cloud-run', '--project', 'p', '--location', 'l', '--service', 's',
    '--start', '2026-01-01T09:00:00+08:00', '--end', '2026-01-01T01:30:00Z']));
  assert.equal(output.logging.status, 'gcloud-unavailable');
  assert.equal(output.monitoring.status, 'monitoring-client-unavailable');
  assert.equal(output.scope.start, '2026-01-01T01:00:00Z');
  for (const argv of [['gke', '--project', 'p', '--location', 'l', '--start', '2026-01-01T01:00:00Z', '--end', '2026-01-01T01:30:00Z'],
    ['cloud-run', '--project', 'p', '--location', 'l', '--service', 's', '--start', '2026-01-01T01:00:00Z', '--end', '2026-01-03T00:00:00Z'],
    ['cloud-run', '--project', 'p', '--location', 'l', '--service', 's"', '--start', '2026-01-01T01:00:00Z', '--end', '2026-01-01T01:30:00Z'],
    ['cloud-run', '--project', 'p', '--location', 'l', '--service', 's', '--start', '2026-02-30T01:00:00Z', '--end', '2026-03-01T01:30:00Z']]) {
    assert.throws(() => incident.parseArgs(argv));
  }
});

// Security review: state matrices are the oracle for future changes.
const PROJECT = 'example-project';
const NUMBER = '123456789012';
const RUN_TARGET = `//run.googleapis.com/projects/${PROJECT}/locations/us-central1/services/example-web`;
const BUCKET_TARGET = '//storage.googleapis.com/example.bucket';
const ACCOUNT = `example-account@${PROJECT}.iam.gserviceaccount.com`;
const binding = (role: string, member = 'allUsers', condition?: unknown) =>
  ({ role: 'roles/' + role, members: [member], ...(condition === undefined ? {} : { condition }) });
function runConfig(ingress = 'all', disabled?: string, urlDisabled?: string) {
  const annotations: Record<string, string> = { 'run.googleapis.com/ingress': ingress, 'unrelated.annotation': 'do-not-return' };
  if (disabled !== undefined) annotations['run.googleapis.com/invoker-iam-disabled'] = disabled;
  if (urlDisabled !== undefined) annotations['run.googleapis.com/default-url-disabled'] = urlDisabled;
  return { metadata: { annotations }, status: { url: 'https://example-web-123.a.run.app' } };
}
const bucketConfig = (pap = 'inherited', uniform = true, projectNumber = NUMBER) => ({ name: 'example.bucket', projectNumber,
  iamConfiguration: { publicAccessPrevention: pap, uniformBucketLevelAccess: { enabled: uniform } } });
function cloud(...replies: review.Read[]) {
  const c = new review.Gcloud(PROJECT);
  c.read = async () => replies.shift()!;
  return c;
}

test('Cloud Run separates confirmed anonymous configuration from review-required and unknown', async () => {
  for (const [config, bindings, iam] of [[runConfig('all', 'true'), [], 'permission_denied'],
    [runConfig(), [binding('run.invoker')], 'ok']] as const) {
    const result = await review.reviewRun(cloud({ status: 'ok', data: config }, { status: iam, data: { bindings } }), RUN_TARGET, 'us-central1', 'example-web');
    assert.equal(result.status, 'confirmed_config_risk');
    assert.doesNotMatch(JSON.stringify(result), /do-not-return|https:/);
  }
  const conflict = runConfig('all', 'true');
  conflict.metadata.annotations['run.googleapis.com/ingress-status'] = 'internal';
  for (const [config, bindings, wanted, iam = 'ok'] of [
    [runConfig('internal', 'true'), [], 'review_required'],
    [runConfig('all', undefined, 'true'), [binding('run.invoker')], 'review_required'],
    [runConfig(), [binding('run.servicesInvoker', 'allAuthenticatedUsers')], 'review_required'],
    [runConfig(), [binding('run.invoker', 'allUsers', { expression: 'do-not-return' })], 'review_required'],
    [runConfig(), [], 'not_observed'], [runConfig(), [], 'unknown', 'permission_denied'], [conflict, [], 'review_required'],
  ] as const) {
    const result = await review.reviewRun(cloud({ status: 'ok', data: config }, { status: iam, data: { bindings } }), RUN_TARGET, 'us-central1', 'example-web');
    assert.equal(result.status, wanted, JSON.stringify([config, bindings]));
    assert.doesNotMatch(JSON.stringify(result), /do-not-return/);
  }
});

test('Storage PAP and ownership distinguish control, confirmed risk and unknown', async () => {
  const denied = { status: 'permission_denied' };
  const notEnforced = { status: 'ok', data: false };
  const grant = [binding('storage.objectViewer')];
  for (const [config, pap, grants, expected] of [
    [bucketConfig('enforced'), denied, grant, 'control_present'], [bucketConfig(), { status: 'ok', data: true }, grant, 'control_present'],
    [bucketConfig(), notEnforced, grant, 'confirmed_config_risk'], [bucketConfig(), denied, grant, 'review_required'],
    [bucketConfig(), notEnforced, [binding('storage.objectViewer', 'allUsers', {})], 'review_required'],
    [bucketConfig('inherited', false), notEnforced, [], 'unknown'], [bucketConfig(), notEnforced, [], 'not_observed'],
  ] as const) {
    const result = await review.reviewBucket(cloud({ status: 'ok', data: config }, { status: 'ok', data: { bindings: grants } }),
      BUCKET_TARGET, 'example.bucket', NUMBER, pap);
    assert.equal(result.status, expected);
  }
  let reads = 0;
  const c = new review.Gcloud(PROJECT);
  c.read = async () => { reads++; return { status: 'ok', data: bucketConfig('inherited', true, '7') }; };
  const result = await review.reviewBucket(c, BUCKET_TARGET, 'example.bucket', NUMBER, notEnforced);
  assert.equal(reads, 1);
  assert.deepEqual([result.status, result.evidence.config], ['unknown', 'project_ownership_unverified']);
  const conditional = cloud({ status: 'ok', data: { spec: { rules: [{ enforce: false, condition: { expression: 'x' } }] } } });
  assert.equal((await review.publicAccessPrevention(conditional)).status, 'policy_not_resolved');
});

test('IAM capabilities, legacy condition suffix and gcloud failures stay sanitized', async () => {
  const result = await review.reviewIam(cloud({ status: 'ok', data: { bindings: [
    binding('iam.serviceAccountUser', 'user:example@example.com'), binding('iam.serviceAccountTokenCreator', 'user:example@example.com'),
    binding('iam.serviceAccountOpenIdTokenCreator_withcond_hash')] } }), 'target', ACCOUNT);
  assert.equal(result.status, 'review_required');
  assert.equal(result.evidence.direct_iam, 'partial_response');
  assert.deepEqual(new Set((result.evidence.grants as { capability: string }[]).map(g => g.capability)),
    new Set(['act_as_not_token_creation', 'short_lived_credentials_and_signing']));
  for (const [error, expected] of [[new CommandError('failed', 'SERVICE_DISABLED do-not-return', 1), 'api_unavailable'],
    [new CommandError('failed', 'PERMISSION_DENIED do-not-return', 1), 'permission_denied'],
    [new CommandError('timeout'), 'timeout'], [new CommandError('missing'), 'gcloud_unavailable']] as const) {
    stubRun(() => error);
    const output = await new review.Gcloud(PROJECT).read(['projects', 'describe', PROJECT], 'projectId');
    assert.deepEqual(output, { status: expected });
    assert.ok(calls.at(-1)![1].includes('--project=' + PROJECT));
  }
});

test('collector is read-only, bounded, concurrency-limited and keeps partial coverage', async () => {
  let active = 0;
  let peak = 0;
  const seen: string[][] = [];
  io.run = async (_, args) => {
    seen.push(args);
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 2));
    active--;
    const key = args.slice(0, 3).join(' ');
    if (args[0] === 'scc') throw new CommandError('failed', 'PERMISSION_DENIED do-not-return', 1);
    if (key.startsWith('asset')) {
      const kind = args.find(a => a.startsWith('--asset-types='))!.split('=')[1];
      const target = { [review.RUN]: RUN_TARGET, [review.BUCKET]: BUCKET_TARGET,
        [review.ACCOUNT]: `//iam.googleapis.com/projects/${NUMBER}/serviceAccounts/${ACCOUNT}` }[kind!];
      return JSON.stringify([{ assetType: kind, name: target }, { assetType: kind, name: RUN_TARGET.replace('example-web', 'other-web') }]);
    }
    return JSON.stringify(({
      'projects describe example-project': { projectId: PROJECT, projectNumber: NUMBER },
      'org-policies describe constraints/storage.publicAccessPrevention': { spec: { rules: [{ enforce: true }] } },
      'projects get-iam-policy example-project': { bindings: [binding('owner', 'group:example@example.com')] },
      'run services describe': runConfig('all', 'true'), 'storage buckets describe': bucketConfig(),
    } as Record<string, unknown>)[key] ?? { bindings: [] });
  };
  const report = await review.collect(new review.Gcloud(PROJECT, 3), 1, 'eu');
  assert.equal(seen.length, 12);
  assert.ok(peak <= 3);
  for (const args of seen) {
    assert.ok(args.includes('--project=' + PROJECT) && args.includes('--quiet'));
    assert.ok(['describe', 'get-iam-policy', 'list', 'search-all-resources'].some(verb => args.includes(verb)));
  }
  assert.equal(report.coverage.scc.status, 'permission_denied');
  assert.equal(report.coverage.inventory[review.RUN]!.status, 'truncated');
  assert.deepEqual(report.checks.map(c => c.status), ['review_required', 'confirmed_config_risk', 'control_present', 'not_observed']);
  assert.doesNotMatch(JSON.stringify(report), /do-not-return/);
  for (const argv of [[], ['--project', '../other'], ['--project', PROJECT, '--max-assets-per-type', '1000']]) {
    assert.throws(() => review.parseArgs(argv));
  }
  assert.equal(review.matchingAsset({ name: RUN_TARGET.replace(PROJECT, 'other-project'), assetType: review.RUN },
    review.RUN, PROJECT, NUMBER), null);
});
