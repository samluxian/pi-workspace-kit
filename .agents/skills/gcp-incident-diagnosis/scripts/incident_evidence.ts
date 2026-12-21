#!/usr/bin/env node
// Collect bounded, read-only GCP incident evidence for one GKE container or Cloud Run service.
import { CommandError, ShapeError, UsageError, get, io, isObject, need, parseFlags, pattern } from '../../../../scripts/command.ts';

export const LOG_FIELDS = 'timestamp,severity,httpRequest.status,resource.labels.pod_name,' +
  'resource.labels.container_name,resource.labels.revision_name';
export const METRICS = {
  gke: ['kubernetes.io/container/restart_count', 'cumulative_restart_counter'],
  'cloud-run': ['run.googleapis.com/request_count', 'delta_request_count'],
} as const;
export const LOG_LIMIT = 50;
export const POINT_LIMIT = 120;

export const identifier = pattern(/^[a-z0-9][a-z0-9-]{0,62}$/,
  'expected a resource identifier (lowercase letters, digits, hyphens)');

export function instant(value: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!m) throw new Error('expected RFC3339 with timezone and whole seconds');
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number) as number[] as [number, number, number, number, number, number];
  const offset = m[7] === 'Z' ? 0 : (m[8] === '-' ? -1 : 1) * (Number(m[9]) * 60 + Number(m[10]));
  const local = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(local);
  // Reject calendar overflow such as February 30 and out-of-range offsets.
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day ||
      check.getUTCHours() !== hour || check.getUTCMinutes() !== minute || check.getUTCSeconds() !== second ||
      Number(m[9] ?? 0) > 23 || Number(m[10] ?? 0) > 59 || year < 1) throw new Error('invalid incident timestamp');
  return new Date(local - offset * 60000);
}

export function stamp(value: Date) {
  return value.toISOString().replace('.000Z', 'Z');
}

export interface Scope {
  project: string;
  platform: 'gke' | 'cloud-run' | 'cloud-sql';
  location?: string;
  cluster?: string;
  namespace?: string;
  pod?: string;
  container?: string;
  service?: string;
  instance?: string;
  start: Date;
  end: Date;
  log_scope?: string;
}

export function checkWindow(start: Date, end: Date, message: string) {
  const span = end.getTime() - start.getTime();
  if (!(span > 0 && span <= 6 * 3600000)) throw new UsageError(message);
}

export function parseArgs(argv: string[]): Scope {
  const flags = Object.fromEntries(['project', 'location', 'cluster', 'namespace', 'pod', 'container', 'service']
    .map(name => [name, { type: identifier, required: name === 'project' || name === 'location' }]));
  const { values: v, positionals } = parseFlags(argv, { ...flags,
    start: { type: instant, required: true }, end: { type: instant, required: true },
    'log-scope': { choices: ['failures', 'all'], default: 'failures' } }, 1);
  const platform = positionals[0];
  if (platform !== 'gke' && platform !== 'cloud-run') throw new UsageError('invalid platform');
  const args = { ...v, platform, log_scope: v['log-scope'] } as Scope;
  checkWindow(args.start, args.end, 'incident window must be positive and at most six hours');
  const gke = [args.cluster, args.namespace, args.pod, args.container];
  if (platform === 'gke' && (!gke.every(Boolean) || args.service)) {
    throw new UsageError('gke requires --cluster, --namespace, --pod and --container, without --service');
  }
  if (platform === 'cloud-run' && (!args.service || gke.some(Boolean))) {
    throw new UsageError('cloud-run requires --service, without GKE selectors');
  }
  return args;
}

export function resource(args: Scope): [string, Record<string, string | undefined>] {
  if (args.platform === 'cloud-sql') return ['cloudsql_database', { database_id: args.project + ':' + args.instance }];
  if (args.platform === 'gke') return ['k8s_container', { location: args.location, cluster_name: args.cluster,
    namespace_name: args.namespace, pod_name: args.pod, container_name: args.container }];
  return ['cloud_run_revision', { location: args.location, service_name: args.service }];
}

export function scopeFilter(args: Scope, label: 'labels' | 'label') {
  const [kind, labels] = resource(args);
  return ['resource.type="' + kind + '"', ...Object.entries(labels)
    .map(([key, value]) => 'resource.' + label + '.' + key + '="' + value + '"')].join(' AND ');
}

export type Projection = (entry: unknown) => Record<string, unknown>;

export function readLogs(args: Scope) {
  let query = scopeFilter(args, 'labels') + ' AND timestamp>="' + stamp(args.start) + '"' +
    ' AND timestamp<="' + stamp(args.end) + '"';
  if (args.log_scope === 'failures') query += ' AND (severity>=WARNING OR httpRequest.status>=400)';
  return loggingQuery(args.project, query, LOG_FIELDS, logMetadata);
}

export async function loggingQuery(project: string, query: string, fields: string, projectEntry: Projection) {
  const command = ['logging', 'read', query, '--project=' + project, '--quiet', '--verbosity=error',
    '--limit=' + LOG_LIMIT, '--order=desc', '--format=json(' + fields + ')'];
  try {
    const entries: unknown = JSON.parse(await io.run('gcloud', command));
    if (!Array.isArray(entries)) return { status: 'unexpected-response' };
    return { status: entries.length ? 'ok' : 'no-data', possibly_truncated: entries.length >= LOG_LIMIT,
      entries: entries.map(projectEntry) };
  } catch (error) {
    if (!(error instanceof CommandError)) {
      if (error instanceof ShapeError || error instanceof SyntaxError) return { status: 'unexpected-response' };
      throw error;
    }
    if (error.kind === 'missing') return { status: 'gcloud-unavailable' };
    if (error.kind === 'timeout') return { status: 'timeout' };
    // Never surface raw CLI errors: they may include private identifiers or credentials.
    const text = error.stderr.toLowerCase();
    const status = text.includes('service_disabled') || text.includes('api has not been used') ? 'api-unavailable'
      : text.includes('permission') || text.includes('forbidden') ? 'permission-denied'
      : text.includes('credential') || text.includes('not authenticated') || text.includes('no active account')
        ? 'authentication-unavailable' : 'query-failed';
    return { status, exit_code: error.exitCode };
  }
}

function logMetadata(entry: unknown) {
  const labels = get(get(entry, 'resource', {}), 'labels', {});
  return {
    time: get(entry, 'timestamp'), severity: get(entry, 'severity'),
    http_status: get(get(entry, 'httpRequest', {}), 'status'),
    pod: get(labels, 'pod_name'), container: get(labels, 'container_name'), revision: get(labels, 'revision_name'),
  };
}

export function metricQuery(args: Scope, metric: string) {
  // A metrics scope can include many monitored projects; pin the originating project too.
  return new URLSearchParams({
    filter: 'project="' + args.project + '" AND metric.type="' + metric + '" AND ' + scopeFilter(args, 'label'),
    'interval.startTime': stamp(args.start), 'interval.endTime': stamp(args.end),
    view: 'FULL', pageSize: String(POINT_LIMIT),
  });
}

const tokens = new Map<string, Promise<string>>();
function accessToken(gcloudIdentity: boolean) {
  // Incident tools use the active CLI identity; the standalone collector keeps the
  // gcloud-managed ADC. The token stays in memory and is sent only to Monitoring.
  const args = gcloudIdentity ? ['auth', 'print-access-token'] : ['auth', 'application-default', 'print-access-token'];
  const key = args.join(' ');
  let token = tokens.get(key);
  if (!token) {
    token = io.run('gcloud', [...args, '--quiet', '--verbosity=error'], { timeout: 20000 }).then(out => out.trim());
    token.catch(() => tokens.delete(key));
    tokens.set(key, token);
  }
  return token;
}

export function clearTokens() {
  tokens.clear();
}

export type ValueType = 'int64Value' | 'doubleValue' | 'mean';

function pointValue(value: unknown, type: ValueType) {
  if (type === 'mean') {
    const distribution = get(value, 'distributionValue', {});
    return Number(get(distribution, 'count', 0)) ? get(distribution, 'mean', 0) : null;
  }
  const raw = get(value, type, 0);
  if (type === 'doubleValue') return typeof raw === 'number' ? raw : Number(raw);
  // Proto3 JSON encodes int64 as a string; keep exact values beyond 2^53 as strings.
  const number = Number(raw);
  return Number.isSafeInteger(number) ? number : raw;
}

export async function readMetrics(args: Scope, selection?: readonly [string, string], valueType: ValueType = 'int64Value',
  { useGcloud = false } = {}) {
  const [metric, meaning] = selection ?? METRICS[args.platform as 'gke' | 'cloud-run'];
  const base = { metric, meaning };
  let token: string;
  try {
    token = await accessToken(useGcloud);
    if (!token) return { ...base, status: 'authentication-unavailable' };
  } catch (error) {
    return { ...base, status: error instanceof CommandError && error.kind === 'missing'
      ? 'monitoring-client-unavailable' : error instanceof CommandError && error.kind === 'timeout'
        ? 'timeout' : 'authentication-unavailable' };
  }
  try {
    const url = new URL('https://monitoring.googleapis.com/v3/projects/' + args.project + '/timeSeries');
    url.search = metricQuery(args, metric).toString();
    const response = await io.fetch(url, { headers: { Authorization: 'Bearer ' + token },
      redirect: 'error', signal: AbortSignal.timeout(20000) });
    // Response bodies are never surfaced: they can echo request details.
    if (response.status === 401) return { ...base, status: 'authentication-unavailable' };
    if (response.status === 403) return { ...base, status: 'permission-denied' };
    if (response.status === 504 || response.status === 408) return { ...base, status: 'timeout' };
    if (!response.ok) return { ...base, status: 'query-failed' };
    const page: unknown = await response.json();
    const items = get(page, 'timeSeries', []);
    if (!Array.isArray(items)) throw new ShapeError();
    // One bounded page: a sample, not a full incident total.
    const series = items.map(item => {
      const dimensions = get(get(item, 'resource', {}), 'labels', {});
      const labels = get(get(item, 'metric', {}), 'labels', {});
      const points = get(item, 'points', []);
      if (!Array.isArray(points)) throw new ShapeError();
      return {
        pod: get(dimensions, 'pod_name'), revision: get(dimensions, 'revision_name'),
        response_code: get(labels, 'response_code'), response_code_class: get(labels, 'response_code_class'),
        points: points.map(p => ({ time: need(need(p, 'interval'), 'endTime'), value: pointValue(get(p, 'value', {}), valueType) })),
      };
    });
    const errors = get(page, 'executionErrors', []);
    const unreachable = get(page, 'unreachable', []);
    return { ...base, status: series.length ? 'ok' : 'no-data', series,
      possibly_truncated: Boolean(get(page, 'nextPageToken', '')),
      partial_errors: (Array.isArray(errors) && errors.length > 0) || (Array.isArray(unreachable) && unreachable.length > 0) };
  } catch (error) {
    const timeout = isObject(error) && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return { ...base, status: timeout ? 'timeout' : 'query-failed' };
  }
}

export async function main(argv: string[]) {
  const args = parseArgs(argv);
  const [kind, labels] = resource(args);
  const [logging, monitoring] = await Promise.all([readLogs(args), readMetrics(args)]);
  return JSON.stringify({
    scope: { project: args.project, resource_type: kind, ...labels, start: stamp(args.start), end: stamp(args.end),
      log_scope: args.log_scope }, logging, monitoring,
  });
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log('Usage: incident_evidence.ts {gke,cloud-run} --project P --location L --start T --end T ' +
      '[--cluster --namespace --pod --container | --service] [--log-scope failures|all]');
  } else {
    try {
      console.log(await main(argv));
    } catch (error) {
      console.error('error: ' + (error instanceof UsageError ? error.message : 'evidence collection failed'));
      process.exitCode = 2;
    }
  }
}
