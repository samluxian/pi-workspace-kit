#!/usr/bin/env node
// Read-only evidence tools. Run TOOL --help for required selectors; results are JSON.
import { lstatSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CommandError, ShapeError, UsageError, get, io, need, parseFlags, pattern } from '../../../../scripts/command.ts';
import * as evidence from './incident_evidence.ts';

export const paths = { root: fileURLToPath(new URL('../../../../', import.meta.url)).replace(/\/$/, '') };
type Args = evidence.Scope & Record<string, any> & { tool: string };
type Output = Record<string, unknown> & { status: string };
type Handler = (a: Args) => Promise<Output>;
export const TOOLS = new Map<string, [string[], Handler]>();

function register(name: string, fields: string, handler: Handler) {
  TOOLS.set(name, [fields.split(' '), handler]);
}

function result(rows: unknown[], limit = 50) {
  return { status: rows.length ? 'ok' : 'no-data', entries: rows.slice(0, limit), possibly_truncated: rows.length >= limit };
}

const run = (command: string, ...args: string[]) => io.run(command, args);

// Metric names, units and representations are fixed, never supplied as filter fragments.
export const METRICS: Record<string, Record<string, [string, string, evidence.ValueType]>> = {
  'cloud-run': {
    cpu: ['run.googleapis.com/container/cpu/utilizations', 'mean_cpu_fraction', 'mean'],
    memory: ['run.googleapis.com/container/memory/utilizations', 'mean_memory_fraction', 'mean'],
    latency: ['run.googleapis.com/request_latencies', 'mean_latency_ms', 'mean'],
    requests: [...evidence.METRICS['cloud-run'], 'int64Value'],
  },
  gke: {
    cpu: ['kubernetes.io/container/cpu/core_usage_time', 'cumulative_core_seconds', 'doubleValue'],
    memory: ['kubernetes.io/container/memory/used_bytes', 'bytes', 'int64Value'],
    restarts: [...evidence.METRICS.gke, 'int64Value'],
  },
  'cloud-sql': {
    cpu: ['cloudsql.googleapis.com/database/cpu/utilization', 'cpu_fraction', 'doubleValue'],
    connections: ['cloudsql.googleapis.com/database/network/connections', 'connections', 'int64Value'],
  },
};

async function cloud(a: Args): Promise<Output> {
  if (a.tool === 'query_cloud_logs') return evidence.readLogs(a);
  if (a.tool === 'query_cloud_metrics' || a.tool === 'get_cloud_sql_metrics') {
    const [name, meaning, kind] = METRICS[a.platform]![a.metric]!;
    return evidence.readMetrics(a, [name, meaning], kind, { useGcloud: true });
  }
  if (a.tool === 'get_cloud_run_revisions') {
    const fields = 'metadata.name,metadata.creationTimestamp';
    const items: unknown = JSON.parse(await run('gcloud', 'run', 'revisions', 'list', '--quiet', '--verbosity=error',
      '--project=' + a.project, '--region=' + a.location, '--service=' + a.service,
      '--sort-by=~metadata.creationTimestamp', '--limit=20', '--format=json(' + fields + ')'));
    if (!Array.isArray(items)) throw new ShapeError();
    return result(items.map(x => ({ revision: need(need(x, 'metadata'), 'name'),
      created: need(need(x, 'metadata'), 'creationTimestamp') })), 20);
  }
  const window = 'timestamp>="' + evidence.stamp(a.start) + '" AND timestamp<="' + evidence.stamp(a.end) + '"';
  if (a.tool === 'get_load_balancer_errors') {
    const query = window + ' AND resource.type="http_load_balancer" AND ' +
      'resource.labels.forwarding_rule_name="' + a.rule + '" AND httpRequest.status>=400';
    return evidence.loggingQuery(a.project, query, 'timestamp,httpRequest.status,jsonPayload.statusDetails',
      x => ({ time: need(x, 'timestamp'), status: need(need(x, 'httpRequest'), 'status'),
        detail: get(get(x, 'jsonPayload', {}), 'statusDetails') }));
  }
  const target = 'projects/' + a.project + '/locations/' + a.location + '/services/' + a.service;
  const query = window + ' AND log_id("cloudaudit.googleapis.com/activity") AND ' +
    'protoPayload.serviceName="run.googleapis.com" AND ' +
    '(protoPayload.resourceName="' + target + '" OR ' +
    'protoPayload.resourceName="namespaces/' + a.project + '/services/' + a.service + '")';
  return evidence.loggingQuery(a.project, query + ' AND resource.labels.location="' + a.location + '"',
    'timestamp,protoPayload.methodName,protoPayload.status.code',
    x => ({ time: need(x, 'timestamp'), method: need(need(x, 'protoPayload'), 'methodName'),
      code: get(get(need(x, 'protoPayload'), 'status', {}), 'code') }));
}

register('query_cloud_logs', 'project location platform start end', cloud);
register('query_cloud_metrics', 'project location platform start end metric', cloud);
register('get_cloud_sql_metrics', 'project instance start end metric', cloud);
register('get_cloud_run_revisions', 'project location service', cloud);
register('get_load_balancer_errors', 'project rule start end', cloud);
register('get_deployment_audit_logs', 'project location service start end', cloud);

// Fixed kubectl projections exclude manifests, messages, command lines and environment variables.
export const KUBE: Record<string, [string, string]> = {
  get_pod_status: ['pods', 'status.phase status.conditions[?(@.type=="Ready")].status status.containerStatuses[*].state.waiting.reason'],
  get_pod_restarts: ['pods', 'name restartCount lastState.terminated.reason lastState.terminated.finishedAt'],
  get_kubernetes_events: ['events', 'type reason count lastTimestamp eventTime metadata.creationTimestamp'],
  get_deployment_status: ['deployments.apps', 'spec.replicas status.readyReplicas status.updatedReplicas status.availableReplicas metadata.generation status.observedGeneration'],
  get_rollout_history: ['replicasets.apps', 'metadata.name metadata.creationTimestamp metadata.annotations.deployment\\.kubernetes\\.io/revision metadata.ownerReferences[?(@.controller==true)].uid'],
  get_hpa_status: ['horizontalpodautoscalers.autoscaling', 'spec.minReplicas spec.maxReplicas status.currentReplicas status.desiredReplicas status.lastScaleTime'],
  get_node_conditions: ['nodes', 'type status reason lastTransitionTime'],
  get_resource_usage: ['pods.metrics.k8s.io', 'name usage.cpu usage.memory'],
};

const lines = (text: string) => {
  const rows = text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
  if (rows.at(-1) === '') rows.pop();
  return rows;
};

async function kube(a: Args): Promise<Output> {
  const [resource, fields] = KUBE[a.tool]!;
  const cmd = ['kubectl', '--context', a.context, '--request-timeout=15s'];
  if (resource !== 'nodes') cmd.push('--namespace', a.namespace!);
  let collection = ({ get_pod_restarts: '.status.containerStatuses[*]', get_node_conditions: '.status.conditions[*]',
    get_resource_usage: '.containers[*]' } as Record<string, string>)[a.tool];
  let owner: string | undefined;
  if (resource === 'events') {
    cmd.push('get', resource, '--field-selector=involvedObject.kind=' + a.kind + ',involvedObject.name=' + a.name);
    collection = '.items[*]';
  } else if (resource === 'replicasets.apps') {
    owner = (await run(...cmd as [string, ...string[]], 'get', 'deployments.apps', a.name, '-o', 'jsonpath={.metadata.uid}')).trim();
    if (!owner) return { status: 'missing-owner' };
    cmd.push('get', resource);
    collection = '.items[*]';
  } else cmd.push('get', resource, a.name);
  const keys = fields.split(' ');
  let template = keys.map(key => '{.' + key + '}').join('{"\\t"}') + '{"\\n"}';
  if (collection) template = '{range ' + collection + '}' + template + '{end}';
  const rows: Record<string, string>[] = [];
  for (const line of lines(await run(...cmd as [string, ...string[]], '-o', 'jsonpath=' + template))) {
    const values = line.split('\t');
    if (values.length !== keys.length) return { status: 'unexpected-response' };
    if (owner === undefined || values.at(-1) === owner) rows.push(Object.fromEntries(keys.map((k, i) => [k, values[i]!])));
  }
  if (owner) {
    // Stable descending sort, like Python's sorted(reverse=True).
    rows.sort((x, y) => {
      const a1 = x['metadata.creationTimestamp']!, b1 = y['metadata.creationTimestamp']!;
      return a1 < b1 ? 1 : a1 > b1 ? -1 : 0;
    });
  }
  const output: Output = result(rows);
  if (resource === 'pods.metrics.k8s.io') output.scope = 'current snapshot only';
  return output;
}

for (const [tool, [resource]] of Object.entries(KUBE)) {
  const fields = resource === 'nodes' ? 'context name' : 'context namespace name';
  register(tool, fields + (resource === 'events' ? ' kind' : ''), kube);
}

export const FORGES = ['gitlab', 'github'] as const;
type Forge = typeof FORGES[number];
const CLI: Record<Forge, string> = { gitlab: 'glab', github: 'gh' };

// Endpoint suffix and output key -> dotted response path. Never bodies, logs or patches.
export const GIT: Record<string, Record<Forge, [string, Record<string, string>]>> = {
  get_recent_deployments: {
    gitlab: ['deployments?order_by=created_at&sort=desc&per_page=20', { id: 'id', sha: 'sha', status: 'status', created_at: 'created_at' }],
    github: ['deployments?per_page=20', { id: 'id', sha: 'sha', environment: 'environment', created_at: 'created_at' }],
  },
  get_recent_commits: {
    gitlab: ['repository/commits?per_page=20', { id: 'id', committed_date: 'committed_date' }],
    github: ['commits?per_page=20', { id: 'sha', committed_date: 'commit.committer.date' }],
  },
  get_pipeline_status: {
    gitlab: ['pipelines/{pipeline}', { id: 'id', sha: 'sha', status: 'status', created_at: 'created_at', updated_at: 'updated_at' }],
    github: ['actions/runs/{pipeline}', { id: 'id', sha: 'head_sha', status: 'status', conclusion: 'conclusion',
      created_at: 'created_at', updated_at: 'updated_at' }],
  },
};

const at = (row: unknown, path: string) => path.split('.').reduce(need, row);

async function changedFiles(a: Args): Promise<unknown[] | Output> {
  if (a.forge === 'github') {
    // The REST files list includes `patch`; only the selected statistics are returned.
    const files: unknown = JSON.parse(await run('gh', 'api', '--method', 'GET',
      'repos/' + a.repo + '/pulls/' + a.mr + '/files?per_page=100'));
    if (!Array.isArray(files)) throw new ShapeError();
    return files.map(s => ({ path: need(s, 'filename'), additions: need(s, 'additions'), deletions: need(s, 'deletions') }));
  }
  // GraphQL returns statistics only, never patch bodies (including deleted secrets).
  const query = 'query($repo: ID!, $iid: String!) { project(fullPath: $repo) { ' +
    'mergeRequest(iid: $iid) { diffStats { path additions deletions } } } }';
  const response: unknown = JSON.parse(await run('glab', 'api', 'graphql', '-f', 'query=' + query,
    '-f', 'repo=' + a.repo, '-f', 'iid=' + a.mr));
  const errors = get(response, 'errors');
  if (Array.isArray(errors) ? errors.length : errors) return { status: 'graphql-error' };
  const stats = need(need(need(need(response, 'data'), 'project'), 'mergeRequest'), 'diffStats');
  if (!Array.isArray(stats)) throw new ShapeError();
  return stats.map(s => ({ path: need(s, 'path'), additions: need(s, 'additions'), deletions: need(s, 'deletions') }));
}

async function forge(a: Args): Promise<Output> {
  // Run from the target checkout so glab/gh resolve their own host and login.
  const git = GIT[a.tool];
  if (git) {
    const [endpoint, keys] = git[a.forge as Forge];
    const base = a.forge === 'github' ? 'repos/' + a.repo : 'projects/' + encodeURIComponent(a.repo);
    const path = base + '/' + endpoint.replace('{pipeline}', a.pipeline ?? '');
    const data: unknown = JSON.parse(await run(CLI[a.forge as Forge], 'api', '--method', 'GET', path));
    const rows = a.tool === 'get_pipeline_status' ? [data] : data;
    if (!Array.isArray(rows)) throw new ShapeError();
    return result(rows.map(row => Object.fromEntries(Object.entries(keys).map(([key, p]) => [key, at(row, p)]))), 20);
  }
  let stats = await changedFiles(a);
  if (!Array.isArray(stats)) return stats;
  if (a.tool === 'get_helm_values_diff') {
    stats = stats.filter(s => /(^|\/)values(?:[._-][^/]*)?\.ya?ml$/.test(String(need(s, 'path'))));
  }
  return result(stats);
}

for (const tool of Object.keys(GIT)) register(tool, tool === 'get_pipeline_status' ? 'forge repo pipeline' : 'forge repo', forge);
register('get_merge_request_diff', 'forge repo mr', forge);
register('get_helm_values_diff', 'forge repo mr', forge);

async function knowledge(a: Args): Promise<Output> {
  if (a.tool === 'get_service_owner' || a.tool === 'get_runbook') {
    // Dedicated, sanitized team aliases and runbook steps only; no arbitrary file paths.
    const path = join(paths.root, 'config', 'alert-services.json');
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return { status: 'catalog-unconfigured' };
    const key = a.tool === 'get_service_owner' ? 'owner' : 'runbook';
    const value = get(get(JSON.parse(readFileSync(path, 'utf8')), a.service!, {}), key);
    if (value === null) return result([]);
    if (key === 'owner' && typeof value === 'string' && /^[\p{L}\p{N}_.-]{1,64}$/u.test(value)) return result([{ owner: value }]);
    if (key === 'runbook' && Array.isArray(value) && value.every(step => typeof step === 'string' &&
        step.length > 0 && [...step].length <= 300)) return result(value.map(step => ({ step })));
    return { status: 'invalid-catalog-entry' };
  }
  const history = a.tool === 'search_similar_incidents';
  const data: unknown = JSON.parse(await run(process.execPath, join(paths.root, 'scripts/work.ts'),
    '--workspace-root', dirname(paths.root), ...(history ? ['history', a.repo, 'incident'] : ['catalog', a.service!])));
  if (!need(data, 'enabled')) return { status: 'memory-disabled' };
  if (!history) {
    const services = need(data, 'services');
    if (!Array.isArray(services)) throw new ShapeError();
    return result(services.filter(s => need(s, 'name') === a.service));
  }
  const terms = new Set<string>(a.query.toLowerCase().split(/\s+/).filter(Boolean));
  const ranked: [number, unknown][] = [];
  const items = need(data, 'history');
  if (!Array.isArray(items)) throw new ShapeError();
  for (const item of items) {
    if (need(item, 'repo') !== a.repo || need(item, 'kind') !== 'incident') continue;
    const body = ['service', 'summary', 'lesson'].map(k => String(get(item, k, ''))).join(' ').toLowerCase();
    const score = [...terms].filter(term => body.includes(term)).length;
    if (score) ranked.push([score, item]);
  }
  return result(ranked.sort((x, y) => y[0] - x[0]).map(([, item]) => item), 5);
}

register('get_service_dependencies', 'service', knowledge);
register('search_similar_incidents', 'repo query', knowledge);
register('get_service_owner', 'service', knowledge);
register('get_runbook', 'service', knowledge);

// Optional local policy, e.g. PI_KUBE_CONTEXT_PREFIX=connectgateway_ to allow only gateway contexts.
const kubeContext = (value: string) => {
  const prefix = process.env.PI_KUBE_CONTEXT_PREFIX ?? '';
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:@\/-]{0,252}$/.test(value) || !value.startsWith(prefix)) throw new Error('invalid selector');
  return value;
};

const types: Record<string, (value: string) => unknown> = {
  start: evidence.instant, end: evidence.instant,
  context: kubeContext,
  name: pattern(/^[a-z0-9][a-z0-9.-]{0,252}$/), query: pattern(/^[^\n]{1,120}$/u),
  mr: pattern(/^[1-9][0-9]*$/), pipeline: pattern(/^[1-9][0-9]*$/),
  repo: pattern(/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*(?:\/[\p{L}\p{N}_-][\p{L}\p{N}_.-]*)*$/u),
};

export const HINTS: Record<string, string> = {
  get_runbook: 'config/alert-services.json: {"api":{"owner":"team","runbook":["step"]}}',
  get_service_owner: 'config/alert-services.json: {"api":{"owner":"team"}}',
  get_deployment_audit_logs: 'Cloud Run service Admin Activity only.',
  get_load_balancer_errors: 'External HTTP(S) load balancer forwarding rule.',
  get_rollout_history: 'Retained ReplicaSets of the named Deployment.',
  get_resource_usage: 'Current Pod snapshot via metrics.k8s.io; not historical usage.',
  query_cloud_metrics: 'Cloud Run: cpu, memory, requests, latency (mean). GKE: cpu, memory, restarts.',
  get_cloud_sql_metrics: 'Cloud SQL: cpu, connections.',
};

function spec(tool: string) {
  const [fields, handler] = TOOLS.get(tool)!;
  const flags: Parameters<typeof parseFlags>[1] = {};
  for (const field of fields) {
    flags[field] = { required: true, type: types[field] ?? evidence.identifier };
    if (field === 'kind') flags[field] = { required: true, choices: ['Pod', 'Deployment', 'ReplicaSet', 'HorizontalPodAutoscaler'] };
    if (field === 'platform') flags[field] = { required: true, choices: ['cloud-run', 'gke'] };
    if (field === 'forge') flags[field] = { required: true, choices: [...FORGES] };
    if (field === 'metric') flags[field] = { required: true,
      choices: [...new Set(Object.values(METRICS).flatMap(Object.keys))].sort() };
  }
  if (fields.includes('platform')) {
    for (const field of ['cluster', 'namespace', 'pod', 'container', 'service']) flags[field] = { type: evidence.identifier };
  }
  if (tool === 'query_cloud_logs') flags['log-scope'] = { choices: ['failures', 'all'], default: 'failures' };
  const hint = handler === forge
    ? 'Run in the target checkout using its existing glab (gitlab) or gh (github) login. --repo is group/project ' +
      'or owner/repo; on GitHub --mr is a pull request and --pipeline an Actions run ID. Diffs are file statistics only.'
    : HINTS[tool];
  return { flags, hint };
}

export function usage(tool?: string) {
  if (!tool || !TOOLS.has(tool)) return 'Usage: alert_tools.ts TOOL [--FIELD VALUE ...]\nTools: ' + [...TOOLS.keys()].join(', ');
  const { flags, hint } = spec(tool);
  return 'Usage: alert_tools.ts ' + tool + ' ' + Object.entries(flags).map(([name, flag]) =>
    (flag.required ? '' : '[') + '--' + name + ' ' + (flag.choices ? '{' + flag.choices.join(',') + '}' : name.toUpperCase()) +
    (flag.required ? '' : ']')).join(' ') + (hint ? '\n' + hint : '');
}

export function parse(argv: string[]): Args {
  const [tool, ...rest] = argv;
  if (!tool || !TOOLS.has(tool)) throw new UsageError('expected one of: ' + [...TOOLS.keys()].join(', '));
  const { flags } = spec(tool);
  const { values } = parseFlags(rest, flags);
  // Keep declaration order so the selector echo is stable across invocations.
  const a = { tool } as Args;
  for (const name of Object.keys(flags)) a[name.replace('-', '_')] = values[name];
  if (a.start) evidence.checkWindow(a.start, a.end, 'expected a positive window of at most six hours');
  if (a.platform) {
    const gke = [a.cluster, a.namespace, a.pod, a.container];
    if (a.platform === 'gke' && (!gke.every(Boolean) || a.service)) throw new UsageError('GKE requires cluster, namespace, pod and container only');
    if (a.platform === 'cloud-run' && (!a.service || gke.some(Boolean))) throw new UsageError('Cloud Run requires service only');
  }
  if (a.forge === 'github' && !/^[^/]+\/[^/]+$/.test(a.repo)) throw new UsageError('GitHub requires owner/repo');
  if (tool === 'get_cloud_sql_metrics') a.platform = 'cloud-sql';
  if (a.metric !== undefined && !(a.metric in METRICS[a.platform]!)) throw new UsageError('unsupported metric for platform');
  if (tool === 'search_similar_incidents' && (a.repo.includes('/') || !a.query.trim())) {
    throw new UsageError('expected workspace repo name and nonempty search terms');
  }
  return a;
}

export async function execute(a: Args): Promise<Output> {
  try {
    return await TOOLS.get(a.tool)![1](a);
  } catch (error) {
    if (error instanceof CommandError) {
      if (error.kind === 'missing') return { status: 'client-unavailable' };
      if (error.kind === 'timeout') return { status: 'timeout' };
      return { status: /forbidden|permission denied|403/i.test(error.stderr) ? 'permission-denied' : 'query-failed' };
    }
    return { status: 'unexpected-response' };
  }
}

export function selectors(a: Args) {
  return Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== undefined && v !== null && k !== 'tool' && k !== 'query')
    .map(([k, v]) => [k, v instanceof Date ? evidence.stamp(v) : v]));
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  if (!argv.length || argv[0] === '-h' || argv[0] === '--help' || argv.includes('--help') || argv.includes('-h')) {
    console.log(usage(argv[0]?.startsWith('-') ? undefined : argv[0]));
  } else {
    try {
      const args = parse(argv);
      const output = await execute(args);
      console.log(JSON.stringify({ tool: args.tool, selectors: selectors(args), ...output }));
      process.exitCode = output.status === 'ok' || output.status === 'no-data' ? 0 : 1;
    } catch (error) {
      console.error(usage(argv[0]) + '\nerror: ' + (error instanceof UsageError ? error.message : 'invalid arguments'));
      process.exitCode = 2;
    }
  }
}
