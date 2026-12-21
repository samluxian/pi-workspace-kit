#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const units = new Map<string, number>(Object.entries({
  '': 1, m: 1e-3, Ki: 2**10, Mi: 2**20, Gi: 2**30, Ti: 2**40, k: 1e3, M: 1e6, G: 1e9, T: 1e12,
}));
function quantity(text: string) {
  const match = /^\s*(\d+(?:\.\d*)?|\.\d+)\s*([A-Za-z]*)\s*$/.exec(text);
  const multiplier = units.get(match?.[2] ?? '');
  if (!match || !multiplier) throw new Error();
  return Number(match[1]) * multiplier;
}

interface Series {
  resource: { labels: { container_name: string } };
  points?: { interval: { endTime: string }; value: { doubleValue?: number; int64Value?: string } }[];
}
type Point = [string, number];
type Page = { timeSeries?: Series[]; nextPageToken?: string; error?: unknown };
type Get = (url: URL) => Promise<Page>;

function statistics(values: number[]) {
  values.sort((a, b) => a - b);
  const percentile = (p: number) => values[Math.round(p * (values.length - 1))] ?? 0;
  return { p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99), max: percentile(1) };
}

function summarize(series: Series[], pattern: RegExp, threshold: number | undefined, startup: number, alignment: number) {
  const containers = new Map<string, Point[][]>();
  for (const item of series) {
    const name = item.resource.labels.container_name;
    if (typeof name !== 'string') throw new Error();
    if (!pattern.test(name)) continue;
    const points: Point[] = [];
    for (const { interval, value } of item.points ?? []) {
      const sample = Number(value.doubleValue ?? value.int64Value ?? 0);
      if (!Number.isFinite(sample) || typeof interval.endTime !== 'string') throw new Error();
      points.push([interval.endTime, sample]);
    }
    if (!points.length) continue;
    points.sort(([a, x], [b, y]) => a === b ? x - y : a < b ? -1 : 1);
    const pods = containers.get(name) ?? [];
    pods.push(points);
    containers.set(name, pods);
  }
  return [...containers.keys()].sort().map(container => {
    const pods = containers.get(container) ?? [];
    const byTime = new Map<string, { total: number; count: number }>();
    const samples: number[] = [];
    const peaks: number[] = [];
    for (const pod of pods) {
      let peak = -Infinity;
      for (const [i, [time, value]] of pod.entries()) {
        if (i < startup) peak = Math.max(peak, value);
        samples.push(value);
        const bucket = byTime.get(time) ?? { total: 0, count: 0 };
        bucket.total += value;
        bucket.count++;
        byTime.set(time, bucket);
      }
      peaks.push(peak);
    }
    const counts = new Map<number, number>();
    for (const { count } of byTime.values()) counts.set(count, (counts.get(count) ?? 0) + 1);
    const typical = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    const averages = [...byTime.keys()].sort().map(time => {
      const bucket = byTime.get(time)!;
      return bucket.total / bucket.count;
    });
    // Count episodes in time order, before sorting the samples for percentiles.
    const above = threshold === undefined ? [] : averages.map(value => value > threshold);
    const avg = statistics(averages);
    return { container, pods: pods.length, typical_replicas: typical, ...statistics(samples),
      avg_p95: avg.p95, avg_max: avg.max, startup_median: statistics(peaks).p50,
      ...(threshold === undefined ? {} : { threshold,
        minutes_above: Math.floor(above.filter(Boolean).length * alignment / 60),
        episodes_above: above.filter((yes, i) => yes && !above[i - 1]).length }) };
  });
}

function table(rows: ReturnType<typeof summarize>, cpu: boolean) {
  const columns = ['pods', 'replicas', 'p50', 'p95', 'p99', 'max', 'avg_p95', 'avg_max', 'startup'];
  if (rows[0]?.threshold !== undefined) columns.push('min_above', 'episodes');
  const cells = (values: (string | number)[]) => values.map(v => String(v).padStart(10)).join('');
  const lines = ['values in ' + (cpu ? 'm' : 'Mi') + '; per-pod percentiles use every pod sample; avg_* is the per-timestamp average across pods (the HPA view)',
    'container'.padEnd(30) + cells(columns)];
  for (const r of rows) {
    const values = [r.p50, r.p95, r.p99, r.max, r.avg_p95, r.avg_max, r.startup_median].map(sample => {
      const value = sample * (cpu ? 1000 : 1 / 2**20);
      const lower = Math.floor(value);
      return value - lower === 0.5 && lower % 2 === 0 ? lower : Math.round(value);
    });
    const extra = r.minutes_above === undefined ? [] : [r.minutes_above, r.episodes_above ?? 0];
    lines.push(r.container.padEnd(30) + cells([r.pods, r.typical_replicas, ...values, ...extra]));
  }
  return lines.join('\n');
}

function monitoring(): Get {
  const token = execFileSync('gcloud', ['auth', 'print-access-token'], {
    stdio: 'pipe', encoding: 'utf8', timeout: 30000,
  }).trim();
  return async url => {
    const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token },
      redirect: 'error', signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error();
    return response.json();
  };
}

const usage = 'Usage: workload_usage_report.ts --project ID --namespace NS [--namespace NS ...] [--cluster NAME] [--container REGEX] [--metric cpu|memory] [--days 14] [--alignment-seconds 300] [--startup-points 2] [--request QUANTITY --target-percent N] [--json]';
function options(args: string[]) {
  const string = { type: 'string' } as const;
  const { values: v } = parseArgs({ args, options: {
    project: string, namespace: { ...string, multiple: true }, cluster: string, container: string,
    metric: { ...string, default: 'cpu' }, days: string, 'alignment-seconds': string,
    'startup-points': string, request: string, 'target-percent': string, json: { type: 'boolean' },
  } });
  const alignment = Number(v['alignment-seconds'] ?? 300);
  const startup = Number(v['startup-points'] ?? 2);
  const days = Number(v.days ?? 14);
  const threshold = v.request === undefined ? undefined : quantity(v.request) * Number(v['target-percent']) / 100;
  if (!v.project || !/^[\w-]+$/.test(v.project) || !v.namespace?.length ||
      [...v.namespace, ...(v.cluster === undefined ? [] : [v.cluster])].some(s => !/^[\w.-]+$/.test(s)) ||
      !['cpu', 'memory'].includes(v.metric) || !Number.isSafeInteger(alignment) || alignment <= 0 ||
      !Number.isSafeInteger(startup) || startup <= 0 || !Number.isFinite(days) || days <= 0 ||
      (threshold === undefined ? v['target-percent'] !== undefined : !Number.isFinite(threshold) || threshold <= 0)) throw new Error();
  return { ...v, namespace: v.namespace, pattern: new RegExp(v.container ?? ''), days, threshold, startup, alignment };
}

export async function report(args: string[], get?: Get, now = Date.now()) {
  const v = options(args);
  const cpu = v.metric === 'cpu';
  const end = Math.floor(now / 1000) * 1000;
  const start = new Date(end - v.days * 86400000).toISOString().replace('.000Z', 'Z');
  const finish = new Date(end).toISOString().replace('.000Z', 'Z');
  const metric = cpu ? 'cpu/core_usage_time' : 'memory/used_bytes';
  const ns = v.namespace.map(n => 'resource.label.namespace_name="' + n + '"').join(' OR ');
  const filter = ['metric.type="kubernetes.io/container/' + metric + '"', 'resource.type="k8s_container"', '(' + ns + ')'];
  if (v.cluster) filter.push('resource.label.cluster_name="' + v.cluster + '"');
  if (!cpu) filter.push('metric.label.memory_type="non-evictable"');
  const url = new URL('https://monitoring.googleapis.com/v3/projects/' + v.project + '/timeSeries');
  url.search = new URLSearchParams({ filter: filter.join(' AND '), 'interval.startTime': start, 'interval.endTime': finish,
    'aggregation.alignmentPeriod': v.alignment + 's', 'aggregation.perSeriesAligner': cpu ? 'ALIGN_RATE' : 'ALIGN_MEAN',
    pageSize: '100000' }).toString();
  const series: Series[] = [];
  try {
    const read = get ?? monitoring();
    const seen = new Set<string>();
    for (;;) {
      const page = await read(new URL(url));
      if (!page || typeof page !== 'object' || Array.isArray(page) || 'error' in page ||
          (page.timeSeries !== undefined && !Array.isArray(page.timeSeries))) throw new Error();
      for (const item of page.timeSeries ?? []) series.push(item);
      if (!page.nextPageToken) break;
      if (typeof page.nextPageToken !== 'string' || seen.has(page.nextPageToken)) throw new Error();
      seen.add(page.nextPageToken);
      url.searchParams.set('pageToken', page.nextPageToken);
    }
    const rows = summarize(series, v.pattern, v.threshold, v.startup, v.alignment);
    return v.json ? JSON.stringify({ metric: v.metric, start, end: finish, rows }, null, 2)
      : v.metric + ' usage ' + start + ' to ' + finish + '\n' + table(rows, cpu);
  } catch { throw new MonitoringError(); }
}
class MonitoringError extends Error {}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) console.log(usage);
  else try { console.log(await report(args)); } catch (error) {
    console.error(error instanceof MonitoringError ? 'Monitoring query failed. Check scope and gcloud authentication.' : usage);
    process.exitCode = error instanceof MonitoringError ? 1 : 2;
  }
}
