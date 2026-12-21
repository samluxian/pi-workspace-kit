#!/usr/bin/env node
// Collect bounded, read-only evidence about one Google Cloud project's security posture.
import { CommandError, UsageError, asciiJson, io, isObject, parseFlags } from '../../../../scripts/command.ts';

export const RUN = 'run.googleapis.com/Service';
export const BUCKET = 'storage.googleapis.com/Bucket';
export const ACCOUNT = 'iam.googleapis.com/ServiceAccount';
const ASSET_TYPES = [RUN, BUCKET, ACCOUNT];
const SCC_LIMIT = 50;
const PRINCIPAL_LIMIT = 20;
const PUBLIC_MEMBERS = new Set(['allUsers', 'allAuthenticatedUsers']);
const RUN_ROLES = new Set(['roles/run.invoker', 'roles/run.servicesInvoker']);
const BUCKET_ROLES = new Set([
  'roles/storage.objectViewer', 'roles/storage.objectUser', 'roles/storage.objectAdmin',
  'roles/storage.admin', 'roles/storage.legacyObjectReader', 'roles/storage.legacyBucketReader',
  'roles/storage.legacyObjectOwner', 'roles/storage.legacyBucketWriter', 'roles/storage.legacyBucketOwner',
  'roles/storage.objectCreator',
]);
const ACCOUNT_ROLES: Record<string, string> = {
  'roles/iam.serviceAccountTokenCreator': 'short_lived_credentials_and_signing',
  'roles/iam.workloadIdentityUser': 'workload_credentials',
  'roles/iam.serviceAccountUser': 'act_as_not_token_creation',
  'roles/iam.serviceAccountOpenIdTokenCreator': 'oidc_token_creation',
};
const PROJECT_ROLES: Record<string, string> = {
  ...ACCOUNT_ROLES, 'roles/owner': 'project_owner', 'roles/editor': 'project_editor',
  'roles/resourcemanager.projectIamAdmin': 'project_iam_administration',
  'roles/iam.securityAdmin': 'iam_administration',
};
const METADATA_FIELDS = 'metadata.annotations."run.googleapis.com/ingress",' +
  'metadata.annotations."run.googleapis.com/ingress-status",' +
  'metadata.annotations."run.googleapis.com/invoker-iam-disabled",' +
  'metadata.annotations."run.googleapis.com/default-url-disabled",status.url';
const full = (source: string) => new RegExp('^(?:' + source + ')$');
export const PROJECT_ID = full('[a-z][a-z0-9-]{4,28}[a-z0-9]');
const PROJECT_NUMBER = full('[0-9]{1,20}');
const SIMPLE_ID = full('[a-z0-9][a-z0-9-]{0,62}');
const BUCKET_ID = full('[a-z0-9](?:[a-z0-9._-]{1,220})[a-z0-9]');
const ACCOUNT_ID = full('[a-z0-9][a-z0-9.-]{0,127}@[a-z0-9][a-z0-9.-]{0,127}\\.gserviceaccount\\.com|[0-9]{1,32}');
const IDENTITY = full('[A-Za-z0-9_:@./%+*=-]{1,512}');
const RESOURCE_NAME = full('//[a-z0-9.-]+/[A-Za-z0-9_./@:%+-]{1,512}');

export interface Read { status: string; data?: any }
const read = (status: string, data?: unknown): Read => data === undefined ? { status } : { status, data };

export function failure(stderr: string) {
  const text = stderr.toLowerCase();
  if (text.includes('service_disabled') || text.includes('api has not been used') || text.includes('not enabled')) return 'api_unavailable';
  if (text.includes('permission_denied') || text.includes('permission') || text.includes('forbidden')) return 'permission_denied';
  if (text.includes('unauthenticated') || text.includes('credential') || text.includes('no active account')) return 'authentication_unavailable';
  if (text.includes('not_found') || text.includes('not found') || text.includes('does not exist')) return 'not_found';
  return 'query_failed';
}

function dictField(data: unknown, key: string): Record<string, unknown> {
  const value = isObject(data) ? data[key] : undefined;
  return isObject(value) ? value : {};
}

function stringField(data: unknown, key: string) {
  const value = isObject(data) ? data[key] : undefined;
  return typeof value === 'string' ? value : null;
}

// Python dict.get semantics for an object known to be a dict: missing -> fallback.
const field = (data: Record<string, unknown>, key: string, fallback: unknown = null) =>
  Object.hasOwn(data, key) ? data[key] : fallback;

export class Gcloud {
  readonly project: string;
  private active = 0;
  private queue: (() => void)[] = [];
  readonly concurrency: number;
  constructor(project: string, concurrency = 6) {
    this.project = project;
    this.concurrency = concurrency;
  }

  private async slot<T>(task: () => Promise<T>) {
    if (this.active >= this.concurrency) await new Promise<void>(resolve => this.queue.push(resolve));
    this.active++;
    try { return await task(); } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }

  async read(args: string[], fields: string, expected: 'dict' | 'list' = 'dict'): Promise<Read> {
    const command = [...args, '--project=' + this.project, '--quiet', '--verbosity=error', '--format=json(' + fields + ')'];
    let data: unknown;
    try {
      data = JSON.parse(await this.slot(() => io.run('gcloud', command, { timeout: 25000 })));
    } catch (error) {
      if (!(error instanceof CommandError)) return read('invalid_response');
      if (error.kind === 'missing') return read('gcloud_unavailable');
      if (error.kind === 'timeout') return read('timeout');
      return read(failure(error.stderr));
    }
    if (expected === 'list' ? !Array.isArray(data) : !isObject(data)) return read('invalid_response');
    return read('ok', data);
  }
}

function page(result: Read, limit: number): [unknown[], Record<string, unknown>] {
  if (result.status !== 'ok') return [[], { status: result.status, returned: 0 }];
  const rows = (result.data as unknown[]).slice(0, limit);
  const status = result.data.length > limit ? 'truncated' : rows.length ? 'ok' : 'no_data';
  return [rows, { status, returned: rows.length }];
}

async function inventory(cloud: Gcloud, assetType: string, limit: number) {
  return page(await cloud.read(['asset', 'search-all-resources', '--scope=projects/' + cloud.project,
    '--asset-types=' + assetType, '--order-by=name', '--limit=' + (limit + 1)], 'name,assetType', 'list'), limit);
}

export async function projectIdentity(cloud: Gcloud): Promise<Read> {
  const result = await cloud.read(['projects', 'describe', cloud.project], 'projectId,projectNumber');
  if (result.status !== 'ok') return result;
  let number = field(result.data, 'projectNumber');
  if (typeof number === 'number' && Number.isInteger(number)) number = String(number);
  if (field(result.data, 'projectId') !== cloud.project || typeof number !== 'string' || !PROJECT_NUMBER.test(number)) {
    return read('invalid_response');
  }
  return read('ok', number);
}

export async function sccSignals(cloud: Gcloud, location: string) {
  const result = await cloud.read(['scc', 'findings', 'list', '--location=' + location, '--filter=state="ACTIVE"',
    '--limit=' + (SCC_LIMIT + 1),
    '--field-mask=finding.category,finding.severity,finding.state,finding.event_time,finding.resource_name'],
  'finding.category,finding.severity,finding.state,finding.eventTime,finding.resourceName', 'list');
  const [rows, coverage] = page(result, SCC_LIMIT);
  const signals = [];
  for (const row of rows) {
    const finding = dictField(row, 'finding');
    const category = stringField(finding, 'category');
    const name = stringField(finding, 'resourceName');
    const severity = stringField(finding, 'severity');
    const timestamp = stringField(finding, 'eventTime');
    if (field(finding, 'state') !== 'ACTIVE' || !category || !/^[A-Za-z0-9 _.-]{1,100}$/.test(category)) {
      coverage.skipped_rows = Number(coverage.skipped_rows ?? 0) + 1;
      continue;
    }
    signals.push({ category,
      severity: severity && ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(severity) ? severity : null,
      target: name && RESOURCE_NAME.test(name) ? name : null,
      event_time: timestamp && /^[0-9TZ:.+-]{1,40}$/.test(timestamp) ? timestamp : null });
  }
  return [signals, { ...coverage, location, interpretation: 'reported_not_verified' } as Record<string, unknown>] as const;
}

export async function publicAccessPrevention(cloud: Gcloud): Promise<Read> {
  const result = await cloud.read(['org-policies', 'describe', 'constraints/storage.publicAccessPrevention', '--effective'],
    'spec.rules');
  if (result.status !== 'ok') return result;
  const rules = field(dictField(result.data, 'spec'), 'rules');
  if (Array.isArray(rules) && rules.length === 1 && isObject(rules[0])) {
    const rule = rules[0];
    const condition = field(rule, 'condition');
    const empty = !condition || (isObject(condition) && !Object.keys(condition).length) || (Array.isArray(condition) && !condition.length);
    if (empty && typeof rule.enforce === 'boolean') return read('ok', rule.enforce);
  }
  return read('policy_not_resolved');
}

interface Grant { role: string; principal: string; conditional: boolean; capability?: string }

export function identityBindings(result: Read, roles: Set<string>, members?: Set<string>): [string, Grant[], boolean] {
  if (result.status !== 'ok') return [result.status, [], false];
  const bindings = field(result.data, 'bindings', []);
  if (!Array.isArray(bindings)) return ['invalid_response', [], false];
  const matched = new Map<string, [boolean, string, string]>();
  let malformed = false;
  for (const binding of bindings) {
    if (!isObject(binding) || typeof binding.role !== 'string') { malformed = true; continue; }
    const role = binding.role;
    if (role.includes('_withcond_') && roles.has(role.split('_withcond_')[0]!)) {
      // A v1 IAM response can obscure conditions in the legacy role suffix.
      malformed = true;
      continue;
    }
    if (!roles.has(role)) continue;
    const principals = field(binding, 'members');
    if (!Array.isArray(principals)) { malformed = true; continue; }
    const condition = field(binding, 'condition');
    if (condition !== null && !isObject(condition)) { malformed = true; continue; }
    for (const principal of principals) {
      if (typeof principal !== 'string' || !IDENTITY.test(principal)) { malformed = true; continue; }
      if (!members || members.has(principal)) {
        matched.set(JSON.stringify([condition !== null, role, principal]), [condition !== null, role, principal]);
      }
    }
  }
  const cmp = (x: string, y: string) => x < y ? -1 : x > y ? 1 : 0;
  const sorted = [...matched.values()].sort((x, y) => Number(x[0]) - Number(y[0]) || cmp(x[1], y[1]) || cmp(x[2], y[2]));
  const selected = sorted.slice(0, PRINCIPAL_LIMIT).map(([conditional, role, principal]) => ({ role, principal, conditional }));
  return [malformed ? 'partial_response' : 'ok', selected, matched.size > PRINCIPAL_LIMIT];
}

function check(id: string, target: string, status: string, evidence: Record<string, unknown>) {
  return { check: id, target, status, evidence };
}

export function matchingAsset(row: unknown, kind: string, project: string, projectNumber: unknown): string[] | null {
  const name = stringField(row, 'name');
  if (!name || stringField(row, 'assetType') !== kind) return null;
  const owned = (value: string) => value === project || value === projectNumber;
  if (kind === BUCKET) {
    const m = /^\/\/storage\.googleapis\.com\/([^/]+)$/.exec(name);
    return m?.[1] && BUCKET_ID.test(m[1]) ? [m[1]] : null;
  }
  if (kind === RUN) {
    const m = /^\/\/run\.googleapis\.com\/projects\/([^/]+)\/locations\/([^/]+)\/services\/([^/]+)$/.exec(name);
    if (m && owned(m[1]!) && SIMPLE_ID.test(m[2]!) && SIMPLE_ID.test(m[3]!)) return [m[2]!, m[3]!];
  }
  if (kind === ACCOUNT) {
    const m = /^\/\/iam\.googleapis\.com\/projects\/([^/]+)\/serviceAccounts\/([^/]+)$/.exec(name);
    if (m && owned(m[1]!) && ACCOUNT_ID.test(m[2]!)) return [m[2]!];
  }
  return null;
}

export async function reviewRun(cloud: Gcloud, target: string, region: string, service: string) {
  const args = [service, '--region=' + region];
  const [config, policy] = await Promise.all([cloud.read(['run', 'services', 'describe', ...args], METADATA_FIELDS),
    cloud.read(['run', 'services', 'get-iam-policy', ...args], 'bindings')]);
  const [iamStatus, grants, capped] = identityBindings(policy, RUN_ROLES, PUBLIC_MEMBERS);
  const evidence: Record<string, unknown> = { config: config.status, direct_iam: iamStatus, public_grants: grants, grants_truncated: capped };
  const unconditional = new Set(grants.filter(g => !g.conditional).map(g => g.principal));
  if (config.status !== 'ok') return check('cloud_run_public_access', target, grants.length ? 'review_required' : 'unknown', evidence);
  const annotations = dictField(dictField(config.data, 'metadata'), 'annotations');
  const configured = field(annotations, 'run.googleapis.com/ingress');
  const observed = field(annotations, 'run.googleapis.com/ingress-status');
  let ingress = observed !== null ? observed : configured;
  if (typeof ingress !== 'string' || !['all', 'internal', 'internal-and-cloud-load-balancing'].includes(ingress)) ingress = null;
  const conflict = configured !== null && observed !== null && configured !== observed;
  const auth = field(annotations, 'run.googleapis.com/invoker-iam-disabled', 'false');
  const disabled = auth === 'true' || auth === true;
  const authKnown = typeof auth === 'boolean' || auth === 'true' || auth === 'false';
  const defaultDisabled = field(annotations, 'run.googleapis.com/default-url-disabled', 'false');
  const url = stringField(dictField(config.data, 'status'), 'url');
  const defaultEndpoint = Boolean((defaultDisabled === 'false' || defaultDisabled === false) && url &&
    /^https:\/\/[a-z0-9.-]+\.run\.app\/?$/.test(url));
  Object.assign(evidence, { ingress, ingress_conflict: conflict, invoker_iam_disabled: authKnown ? disabled : null,
    direct_run_app_configured: defaultEndpoint });
  let state;
  if (!conflict && ingress === 'all' && defaultEndpoint && (disabled || (authKnown && unconditional.has('allUsers')))) {
    state = 'confirmed_config_risk';
  } else if (disabled || grants.length) state = 'review_required';
  else if (ingress === null || conflict || !authKnown || iamStatus !== 'ok') state = 'unknown';
  else state = 'not_observed';
  return check('cloud_run_public_access', target, state, evidence);
}

export async function reviewBucket(cloud: Gcloud, target: string, bucket: string, projectNumber: unknown, effectivePap: Read) {
  if (!projectNumber) return check('storage_public_access', target, 'unknown', { config: 'project_ownership_unverified' });
  const uri = 'gs://' + bucket;
  const config = await cloud.read(['storage', 'buckets', 'describe', uri, '--raw'],
    'name,projectNumber,iamConfiguration.publicAccessPrevention,iamConfiguration.uniformBucketLevelAccess.enabled');
  if (config.status !== 'ok') return check('storage_public_access', target, 'unknown', { config: config.status });
  if (field(config.data, 'name') !== bucket || pyStr(field(config.data, 'projectNumber')) !== projectNumber) {
    return check('storage_public_access', target, 'unknown', { config: 'project_ownership_unverified' });
  }
  const policy = await cloud.read(['storage', 'buckets', 'get-iam-policy', uri], 'bindings');
  const [iamStatus, grants, capped] = identityBindings(policy, BUCKET_ROLES, PUBLIC_MEMBERS);
  const settings = dictField(config.data, 'iamConfiguration');
  const rawPap = stringField(settings, 'publicAccessPrevention');
  const uniform = field(dictField(settings, 'uniformBucketLevelAccess'), 'enabled') === true;
  const pap = rawPap === 'enforced' ? true
    : rawPap === 'inherited' && effectivePap.status === 'ok' ? effectivePap.data as boolean : null;
  let state;
  if (pap === true) state = 'control_present';
  else if (pap === false && grants.some(g => !g.conditional)) state = 'confirmed_config_risk';
  else if (grants.length) state = 'review_required';
  else if (pap === null || iamStatus !== 'ok' || !uniform) state = 'unknown';
  else state = 'not_observed';
  return check('storage_public_access', target, state, { config: 'ok', direct_iam: iamStatus,
    bucket_pap: rawPap === 'enforced' || rawPap === 'inherited' ? rawPap : null, effective_pap: pap,
    effective_project_policy: effectivePap.status, uniform_bucket_access: uniform,
    acl_coverage: uniform ? 'disabled_by_uniform_access' : 'not_inspected',
    public_grants: grants, grants_truncated: capped });
}

function pyStr(value: unknown) {
  return value === null ? 'None' : typeof value === 'boolean' ? (value ? 'True' : 'False') : String(value);
}

export async function reviewIam(cloud: Gcloud, target: string, account?: string) {
  const [args, roles, id] = account === undefined
    ? [['projects', 'get-iam-policy', cloud.project], PROJECT_ROLES, 'project_direct_privileged_iam']
    : [['iam', 'service-accounts', 'get-iam-policy', account], ACCOUNT_ROLES, 'service_account_direct_delegation'];
  const policy = await cloud.read(args, 'bindings');
  const [status, grants, capped] = identityBindings(policy, new Set(Object.keys(roles)));
  for (const grant of grants) grant.capability = roles[grant.role] ?? '';
  const state = grants.length ? 'review_required' : status === 'ok' ? 'not_observed' : 'unknown';
  return check(id, target, state, { direct_iam: status, grants, grants_truncated: capped });
}

export async function collect(cloud: Gcloud, limit: number, sccLocation: string) {
  const projectTask = projectIdentity(cloud);
  const sccTask = sccSignals(cloud, sccLocation);
  const papTask = publicAccessPrevention(cloud);
  const projectIam = reviewIam(cloud, 'projects/' + cloud.project);
  const scans = ASSET_TYPES.map(kind => [kind, inventory(cloud, kind, limit)] as const);
  const project = await projectTask;
  const effectivePap = await papTask;
  const coverage: Record<string, Record<string, unknown>> = {};
  const reviews: Promise<ReturnType<typeof check>>[] = [];
  for (const [kind, scan] of scans) {
    const [rows, source] = await scan;
    coverage[kind] = source;
    let skipped = 0;
    const seen = new Set<string>();
    for (const row of rows) {
      const target = stringField(row, 'name');
      const match = matchingAsset(row, kind, cloud.project, project.data ?? null);
      if (match === null || target === null || seen.has(target)) { skipped++; continue; }
      seen.add(target);
      if (kind === RUN) reviews.push(reviewRun(cloud, target, match[0]!, match[1]!));
      else if (kind === BUCKET) reviews.push(reviewBucket(cloud, target, match[0]!, project.data ?? null, effectivePap));
      else reviews.push(reviewIam(cloud, target, match[0]!));
    }
    Object.assign(source, { evaluated: seen.size, skipped_rows: skipped });
  }
  const [signals, sccCoverage] = await sccTask;
  const checks = [await projectIam, ...await Promise.all(reviews)];
  return {
    schema_version: 1, project: cloud.project, collected_at: new Date().toISOString().replace('Z', '+00:00'),
    coverage: { project_identity: project.status, inventory: coverage, scc: sccCoverage,
      effective_project_pap: effectivePap.status,
      not_evaluated: ['inherited_iam', 'iam_deny_and_conditions', 'custom_roles',
        'group_membership', 'network_reachability', 'storage_acls', 'signed_urls'] },
    checks, scc_signals: signals,
  };
}

export function parseArgs(argv: string[]) {
  const integer = (value: string) => {
    if (!/^\s*[+-]?\d+\s*$/.test(value)) throw new Error('invalid int value');
    return Number(value);
  };
  const { values } = parseFlags(argv, { project: { required: true },
    'max-assets-per-type': { type: integer, default: 10 }, 'scc-location': { default: 'global' } });
  const project = values.project as string;
  const max = values['max-assets-per-type'] as number;
  const location = values['scc-location'] as string;
  if (!PROJECT_ID.test(project)) throw new UsageError('expected an exact project ID, not a number, alias or resource path');
  if (!(max >= 1 && max <= 50) || !SIMPLE_ID.test(location)) throw new UsageError('expected a cap of 1–50 and a valid SCC location');
  return { project, max, location };
}

export async function main(argv: string[]) {
  const args = parseArgs(argv);
  return asciiJson(await collect(new Gcloud(args.project), args.max, args.location));
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log('Usage: project_security_review.ts --project PROJECT_ID [--max-assets-per-type 1-50] [--scc-location global]\n' +
      'Exact project ID (not the active gcloud default). Read-only gcloud queries only.');
  } else {
    try {
      console.log(await main(argv));
    } catch (error) {
      console.error('error: ' + (error instanceof UsageError ? error.message : 'collection failed'));
      process.exitCode = 2;
    }
  }
}
