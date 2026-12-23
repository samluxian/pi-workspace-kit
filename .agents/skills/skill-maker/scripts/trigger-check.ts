// Checks whether Pi loads a skill for each query. Reads a JSON array of
// {"query": string, "trigger": boolean} from stdin, runs every query through
// `pi -p` in the current directory with only the read tool, and reports
// whether the model read <skill>/SKILL.md. Prints no model output.
//
// Usage: node trigger-check.ts --skill NAME [--model provider/id] [--runs N] < triggers.json

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

export interface Case { query: string; trigger: boolean }

/** Returns true when a JSON-lines Pi transcript shows a read of SKILL.md for the named skill. */
export function readsSkill(jsonl: string, skill: string): boolean {
  const suffix = '/' + skill + '/SKILL.md';
  for (const line of jsonl.split('\n')) {
    if (!line.trim()) continue;
    let event: { type?: string; toolName?: string; args?: { path?: unknown } };
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    const path = event.args?.path;
    if (event.type === 'tool_execution_start' && event.toolName === 'read' &&
        typeof path === 'string' && path.endsWith(suffix)) return true;
  }
  return false;
}

export function parseCases(text: string): Case[] {
  const data: unknown = JSON.parse(text);
  if (!Array.isArray(data) || !data.length) throw new Error('expected a non-empty JSON array');
  return data.map((item, i) => {
    const { query, trigger } = (item ?? {}) as Partial<Case>;
    if (typeof query !== 'string' || !query.trim() || typeof trigger !== 'boolean') {
      throw new Error(`case ${i}: needs {"query": string, "trigger": boolean}`);
    }
    return { query, trigger };
  });
}

function main() {
  const { values } = parseArgs({ options: {
    skill: { type: 'string' }, model: { type: 'string' }, runs: { type: 'string', default: '1' },
  } });
  const skill = values.skill ?? '';
  const runs = Number(values.runs);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(skill) || !Number.isInteger(runs) || runs < 1 || runs > 5) {
    console.error('usage: node trigger-check.ts --skill NAME [--model provider/id] [--runs 1-5] < triggers.json');
    process.exit(2);
  }
  const envModel = process.env.PI_PROVIDER && process.env.PI_MODEL ? `${process.env.PI_PROVIDER}/${process.env.PI_MODEL}` : undefined;
  const model = values.model ?? envModel;
  const cases = parseCases(readFileSync(0, 'utf8'));
  let failed = 0;
  for (const { query, trigger } of cases) {
    let hits = 0;
    for (let i = 0; i < runs; i++) {
      const args = ['-p', '--no-session', '--mode', 'json', '--tools', 'read', ...(model ? ['--model', model] : []), query];
      const result = spawnSync('pi', args, { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 300_000 });
      if (result.status !== 0) {
        console.error(`pi exited with ${result.status ?? result.signal} for: ${query.slice(0, 60)}`);
        process.exit(1);
      }
      if (readsSkill(result.stdout, skill)) hits++;
    }
    const pass = trigger ? hits * 2 > runs : hits * 2 < runs;
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${hits}/${runs}  ${trigger ? 'should' : 'should-not'}  ${query.replace(/\s+/g, ' ').slice(0, 80)}`);
  }
  console.log(`${cases.length - failed}/${cases.length} passed`);
  process.exitCode = failed ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
