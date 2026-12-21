#!/usr/bin/env node
import { execFileSync } from 'node:child_process';

const kinds = ['Deployment', 'ServiceAccount', 'ConfigMap', 'ExternalSecret', 'ScaledObject'];
type ObjectMap = Record<string, unknown>;
function object(value: unknown): ObjectMap {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectMap : {};
}
function list(value: unknown): ObjectMap[] {
  return Array.isArray(value) ? value.map(object) : [];
}
function pick(source: ObjectMap, ...keys: string[]) {
  return Object.fromEntries(keys.map(key => [key, source[key] ?? null]));
}
function summarize(resource: ObjectMap) {
  const metadata = object(resource.metadata);
  const spec = object(resource.spec);
  const base = { kind: resource.kind, name: metadata.name ?? null };
  switch (resource.kind) {
    case 'Deployment': {
      const template = object(spec.template);
      const pod = object(template.spec);
      const container = list(pod.containers)[0] ?? {};
      return { ...base, image: container.image, selector: object(spec.selector).matchLabels,
        podLabels: object(template.metadata).labels, serviceAccountName: pod.serviceAccountName,
        volumeMounts: list(container.volumeMounts).map(m => pick(m, 'name', 'mountPath', 'subPath')),
        volumes: list(pod.volumes).map(v => ({ name: v.name, secretName: object(v.secret).secretName,
          configMapName: object(v.configMap).name })) };
    }
    case 'ServiceAccount': return { ...base, annotations: object(metadata.annotations) };
    case 'ConfigMap': {
      const data = object(resource.data);
      // Values only for keys the caller confirmed non-secret; otherwise key names only.
      return { ...base, dataKeys: Object.keys(data).sort(),
        ...(configKeys.length ? { selectedData: pick(data, ...configKeys) } : {}) };
    }
    case 'ExternalSecret': return { ...base, data: list(spec.data).map(d =>
      ({ secretKey: d.secretKey, remoteRefKey: object(d.remoteRef).key })) };
    case 'ScaledObject': return { ...base, ...pick(spec, 'minReplicaCount', 'maxReplicaCount'),
      triggers: list(spec.triggers).map(t => ({ type: t.type,
        ...pick(object(t.metadata), 'metricType', 'value', 'activationValue', 'subscriptionName'),
        authenticationRef: object(t.authenticationRef).name })) };
  }
}

const args = process.argv.slice(2);
const usage = 'Usage: render_summary.ts --release NAME --chart PATH [--config-keys KEY,...] [helm template args...] ' +
  '(helm, mikefarah yq v4)\n--config-keys: non-secret ConfigMap keys whose values to print; default prints key names only.';
let release = '', chart = '';
const configKeys: string[] = [];
const extra: string[] = [];
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--release') release = args[++i] ?? '';
  else if (arg === '--chart') chart = args[++i] ?? '';
  else if (arg === '--config-keys') configKeys.push(...(args[++i] ?? '').split(',').map(k => k.trim()).filter(Boolean));
  else if (arg === '-h' || arg === '--help') { console.log(usage); process.exit(0); }
  else if (arg !== undefined) extra.push(arg);
}
if (!release || !chart) { console.error(usage); process.exit(2); }
try {
  const options = { encoding: 'utf8', stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 } as const;
  if (!/mikefarah.*version v4\./.test(execFileSync('yq', ['--version'], options))) throw new Error();
  const input = execFileSync('helm', ['template', release, chart, ...extra], options);
  const output = execFileSync('yq', ['-o=json', '-I=0', 'select(.kind != "Secret")', '-'], { ...options, input });
  const resources = output.split('\n').filter(Boolean).map(line => object(JSON.parse(line)));
  for (const kind of kinds) {
    for (const resource of resources) {
      if (resource.kind === kind) console.log(JSON.stringify(summarize(resource), (_, value) => value ?? null));
    }
  }
} catch {
  console.error('Render failed. Check Helm inputs and mikefarah yq v4.');
  process.exitCode = 1;
}
