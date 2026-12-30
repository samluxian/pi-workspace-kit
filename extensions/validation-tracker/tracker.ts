import { createHash } from 'node:crypto';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

// Installed as <workspace>/.pi/extensions/validation-tracker/tracker.ts.
const root = fileURLToPath(new URL('../../../', import.meta.url));

// Recognize simple invocations only. Pipelines and shell wrappers can hide failures.
const runners = /^(?:node\s+--test|(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|lint|check|typecheck|build)|(?:python3?\s+-m\s+)?(?:pytest|unittest)|go\s+(?:test|vet|build)|cargo\s+(?:test|check|clippy|build)|make\s+(?:check|validate|test|lint|build)|(?:mvn|gradle|\.\/gradlew)\s+test|helm\s+lint|terraform\s+validate|bash\s+-n)(?=\s|$)/;

function check(command: unknown, cwd: string) {
  if (typeof command !== 'string' || /[\n\r;|`$<>#\\]/.test(command)) return;
  const [, dir, invocation] = /^(?:cd\s+([^\s&]+)\s*&&\s*)?([^&]+)$/.exec(command.trim()) ?? [];
  const kind = invocation?.match(runners)?.[0];
  if (!invocation || !kind ||
      /(?:^|\s)(?:--help|-h|--version|--dry-run|--collect-only|--list|--test-only|--if-present|--prefix|-C|--cwd|--workspace|--workspaces|-w|--filter|-F|--project|--manifest-path|--directory|--package|-p)(?:\s|=|$)/.test(invocation)) return;
  if (/(?:^|\s)(?:-C|-w|-F)\S|(?:^|\s)\.\.\//.test(invocation)) return;
  const directory = resolve(cwd, dir ?? '.');
  const id = createHash('sha256').update(directory).update('\0').update(invocation).digest('hex');
  return { dir: directory, kind, id };
}

function scope(path: string) {
  const parts = relative(root, path).split(sep);
  if (parts[0] === '..') return;
  if (/[\x00-\x1f\x7f]/.test(parts[0] ?? '')) return;
  return parts[0] || '.';
}

interface Entry {
  files: Set<string>;
  results: Map<string, { kind: string; status: 'ok' | 'failed' | 'unknown' }>;
  outstanding: Map<string, string>;
}

export function trackValidation(pi: ExtensionAPI) {
  // Keep per-turn path sets and runner names only; never inspect tool output.
  const changes = new Map<string, Entry>();
  const starts = new Map<string, { run: NonNullable<ReturnType<typeof check>>; entry: Entry; observed?: boolean }>();
  pi.on('tool_execution_start', (event, ctx) => {
    if (ctx.mode !== 'tui' || event.toolName !== 'bash') return;
    const args = event.args;
    if (!args || typeof args !== 'object' || !('command' in args)) return;
    const run = check(args.command, ctx.cwd ?? root);
    if (!run) return;
    const key = scope(run.dir);
    const entry = key && changes.get(key);
    // A later edit replaces the entry: an overlapping check cannot validate it.
    if (entry) starts.set(event.toolCallId, { run, entry });
  });
  pi.on('tool_execution_end', event => {
    const pending = starts.get(event.toolCallId);
    starts.delete(event.toolCallId);
    if (!pending) return;
    const { run, entry } = pending;
    // Blocked/aborted tools may end without a tool_result.
    const status = !pending.observed ? 'unknown' : event.isError ? 'failed' : 'ok';
    entry.results.set(run.id, { kind: run.kind, status });
    if (status === 'ok') entry.outstanding.delete(run.id);
    if (status === 'failed') entry.outstanding.set(run.id, run.kind);
  });
  pi.on('tool_result', (event, ctx) => {
    if (ctx.mode !== 'tui') return;
    const cwd = ctx.cwd ?? root;
    const path = typeof event.input?.path === 'string' ? event.input.path : undefined;
    if (event.toolName === 'edit' || event.toolName === 'write') {
      if (event.isError) return;
      const key = path ? scope(dirname(resolve(cwd, path))) : scope(cwd);
      if (key === undefined) return;
      const previous = changes.get(key);
      const files = previous?.files ?? new Set<string>();
      files.add(path ? resolve(cwd, path) : cwd);
      // Invalidate passes, not failures. Snapshot so a stale concurrent retry
      // cannot clear a failure after another edit.
      changes.set(key, { files, results: new Map(), outstanding: new Map(previous?.outstanding) });
    } else if (event.toolName === 'bash') {
      const pending = starts.get(event.toolCallId);
      if (pending) pending.observed = true;
    }
  });
  function reset() {
    changes.clear();
    starts.clear();
  }
  pi.on('session_shutdown', reset);
  pi.on('agent_settled', (_, ctx) => {
    const warnings = [];
    for (const [repo, { files, results, outstanding }] of changes) {
      const checks = [...results.values()];
      const failed = [...new Set(outstanding.values())];
      const issues = [];
      if (!results.size) issues.push('最後修改後未觀察到可辨識的驗證，請確認是否可執行');
      if (checks.some(c => c.status === 'unknown')) issues.push('無法確認驗證結果');
      if (failed.length) issues.push('驗證指令失敗，需重驗：' + failed.join(', '));
      if ([...files].some(file => /(?:^|[/\\])(?:openapi|schema)\.(?:ya?ml|json|graphql|proto)$|\.proto$/i.test(file))) {
        issues.push('請確認介面相容性');
      }
      if (issues.length) warnings.push((repo === '.' ? 'workspace' : repo) + '（' + files.size + '）：' + issues.join('；'));
    }
    reset();
    if (warnings.length && ctx.mode === 'tui' && ctx.hasUI) ctx.ui.notify(warnings.join('\n'), 'warning');
  });
}
