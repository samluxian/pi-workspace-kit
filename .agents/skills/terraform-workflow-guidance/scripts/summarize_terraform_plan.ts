#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const actions = {
  replace: 'must be replaced',
  update: 'will be updated in-place',
  create: 'will be created',
  destroy: 'will be destroyed',
  import: 'will be imported',
} as const;
type Action = keyof typeof actions;
interface Resource {
  address: string;
  action: Action;
  replacement_order?: '+/-' | '-/+';
  decision_fields?: string[];
}

const resourceHeader = /^\s*#\s+(\S+)\s+(.+)$/;
const planTotals = /^Plan:\s+(?:(\d+) to import,\s+)?(\d+) to add,\s+(\d+) to change,\s+(\d+) to destroy\./;
const ansi = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\))/g;
const sensitive = /password|passwd|token|secret|credential|private[_ -]?key|authorization|client[_-]?secret/i;
const maxResources = 2000;
const maxMessages = 50;

function safeMessage(line: string) {
  if (sensitive.test(line)) return;
  const cleaned = line
    .replace(/\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}\b/g, '[REDACTED JWT]')
    .replace(/(https?:\/\/[^\s?]+)\?\S+/g, '$1?[REDACTED QUERY]');
  return Array.from(cleaned).slice(0, 500).join('');
}

function parsePlan(text: string) {
  const lines = text.replace(ansi, '').replace(/\r\n?/g, '\n').split(/[\n\v\f\x1c-\x1e\x85\u2028\u2029]/);
  if (lines.at(-1) === '') lines.pop();
  const resources: Resource[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];
  const totals = { import: 0, add: 0, change: 0, destroy: 0, replace: 0 };
  let summary: typeof totals | null = null;
  let current: Resource | undefined;
  let noChanges = false;
  let redacted = 0;

  for (const raw of lines) {
    const header = resourceHeader.exec(raw);
    if (header?.[1] && header[2]) {
      const description = header[2];
      const action = (Object.keys(actions) as Action[]).find(key => description.startsWith(actions[key]));
      if (action) {
        current = { address: header[1], action };
        resources.push(current);
        if (action === 'create' || action === 'replace') totals.add++;
        if (action === 'destroy' || action === 'replace') totals.destroy++;
        if (action === 'update') totals.change++;
        if (action === 'import') totals.import++;
        if (action === 'replace') totals.replace++;
        continue;
      }
    }
    const line = raw.trim();
    if (current?.action === 'replace' && /^(?:\+\/-|-\/\+) resource /.test(line)) {
      current.replacement_order = line.startsWith('+') ? '+/-' : '-/+';
      continue;
    }
    const match = planTotals.exec(line);
    if (match) {
      summary = { import: Number(match[1] ?? 0), add: Number(match[2]), change: Number(match[3]),
        destroy: Number(match[4]), replace: totals.replace };
      continue;
    }
    if (/^(?:No changes\.|Your infrastructure matches the configuration\.)/.test(line)) noChanges = true;
    const decision = current && /^[~+-]\s+(?:name|default_service|id)\s+=/.test(line);
    if (!decision && !/^(?:Warning|Error):/.test(line)) continue;
    const message = safeMessage(line);
    if (message === undefined) redacted++;
    else if (decision && current) (current.decision_fields ??= []).push(message);
    else (line.startsWith('Warning:') ? warnings : errors).push(message);
  }

  const missing = resources.filter(r => r.action === 'replace' && !r.replacement_order).map(r => r.address);
  const unsafe = resources.filter(r => r.replacement_order === '-/+').map(r => r.address);
  const resourcesTruncated = resources.length > maxResources;
  const messagesTruncated = warnings.length > maxMessages || errors.length > maxMessages;
  // Terraform counts each replacement once on both sides of the plan.
  const consistent = summary === null ? resources.length === 0 :
    summary.import === totals.import && summary.add === totals.add &&
    summary.change === totals.change && summary.destroy === totals.destroy;
  const complete = (noChanges ? !summary && !resources.length : !!summary) &&
    consistent && !missing.length && !resourcesTruncated && !messagesTruncated;
  return {
    schema_version: 'terraform-plan-summary/v1',
    type: 'terraform_text_plan_summary',
    complete,
    result: !complete ? 'incomplete' : noChanges ? 'noop' : unsafe.length ? 'stop' : 'changes',
    input_line_count: lines.length,
    counts: complete && noChanges ? totals : summary,
    summary_matches_resources: consistent,
    resources: resources.slice(0, maxResources),
    resources_truncated: resourcesTruncated,
    warnings: warnings.slice(0, maxMessages),
    errors: errors.slice(0, maxMessages),
    messages_truncated: messagesTruncated,
    redacted_line_count: redacted,
    missing_replacement_order: missing.slice(0, maxResources),
    unsafe_replacements: unsafe.slice(0, maxResources),
  };
}

function renderText(plan: ReturnType<typeof parsePlan>) {
  const lines: string[] = [];
  for (const resource of plan.resources) {
    lines.push('resource=' + resource.address + ' action=' + actions[resource.action]);
    if (resource.replacement_order) lines.push('replacement_order=' + resource.replacement_order);
    for (const field of resource.decision_fields ?? []) lines.push(field);
  }
  const c = plan.counts;
  if (c) lines.push(`summary=import:${c.import} add:${c.add} change:${c.change} destroy:${c.destroy}`);
  lines.push(...plan.warnings, ...plan.errors);
  if (plan.unsafe_replacements.length) {
    lines.push('review=STOP destroy-first active-reference risk');
    for (const address of plan.unsafe_replacements) lines.push('unsafe_replacement=' + address);
  } else if (!plan.complete) lines.push('review=INCOMPLETE plan completion or replacement order not proven');
  else lines.push('review=no destroy-first replacement detected');
  return lines.slice(-120).join('\n');
}

try {
  const { values } = parseArgs({ options: {
    plan: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) console.log('Summarize Terraform text plan output. [--plan PATH] [--json] (default: stdin)');
  else {
    const plan = parsePlan(readFileSync(values.plan ?? 0, 'utf8'));
    console.log(values.json ? JSON.stringify(plan, null, 2) : renderText(plan));
    if (!values.json && plan.unsafe_replacements.length) process.exitCode = 3;
  }
} catch {
  console.error('Cannot summarize plan. Check arguments and text input. See --help.');
  process.exitCode = 2;
}
