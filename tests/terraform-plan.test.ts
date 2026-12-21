import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../.agents/skills/terraform-workflow-guidance/scripts/summarize_terraform_plan.ts', import.meta.url));
function run(input: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [script, ...args], { input, encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

function json(input: string, ...args: string[]) {
  const result = run(input, '--json', ...args);
  assert.equal(result.status, 0);
  return JSON.parse(result.stdout);
}

const header = '# demo.item must be replaced\n';
const summary = 'Plan: 1 to add, 0 to change, 1 to destroy.';
test('destroy-first replacements stop text review but JSON returns structured evidence', () => {
  const input = header + '-/+ resource demo {\n}\n' + summary;
  const text = run(input);
  assert.equal(text.status, 3);
  assert.match(text.stdout, /review=STOP .*\nunsafe_replacement=demo.item/);
  const plan = json(input);
  assert.equal(plan.result, 'stop');
  assert.deepEqual(plan.counts, { import: 0, add: 1, change: 0, destroy: 1, replace: 1 });
  assert.deepEqual(plan.unsafe_replacements, ['demo.item']);
  assert.equal(json(input.replace('-/+', '+/-')).result, 'changes');
});

test('missing order, inconsistent totals, contradictions and truncation cannot prove completion', () => {
  assert.deepEqual(json(header + summary).missing_replacement_order, ['demo.item']);
  for (const input of ['', summary, header + summary, 'No changes.\n' + summary,
    'Warning: example\n'.repeat(51) + 'No changes.',
    '# demo.a will be created\n'.repeat(2001) + 'Plan: 2001 to add, 0 to change, 0 to destroy.']) {
    assert.equal(json(input).result, 'incomplete');
  }
});

test('text file input supports ANSI and CRLF; suppress sensitive messages and query strings', t => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-summary-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'sample.txt');
  writeFileSync(path, ['\x1b[32mNo changes.\x1b[0m', 'Warning: https://example.invalid/?omit',
    'Error: private_key omit', ''].join('\r\n'));
  const plan = json('', '--plan', path);
  assert.equal(plan.result, 'noop');
  assert.equal(plan.input_line_count, 3);
  assert.equal(plan.redacted_line_count, 1);
  assert.deepEqual(plan.warnings, ['Warning: https://example.invalid/?[REDACTED QUERY]']);
  assert.doesNotMatch(JSON.stringify(plan), /omit/);
});
