import { spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';

// Only explicit, exact first-level names. Neither saved notes nor the catalog
// can cause a Git invocation. Do not fetch, refresh the index or list filenames.
import type { Report, Task } from './types.ts';

interface GitCounts {
  repo: string;
  branch?: string;
  ahead?: number;
  behind?: number;
  staged: number;
  modified: number;
  untracked: number;
  conflicts: number;
}

export function gitSummary(root: string, repo: string) {
  const path = join(root, repo);
  const unavailable = { repo, unavailable: true };
  try {
    if (!lstatSync(path).isDirectory() || !lstatSync(join(path, '.git')).isDirectory()) return unavailable;
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
    const git = spawnSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false',
      '-c', 'core.hooksPath=/dev/null', 'status', '--porcelain=v2', '--branch', '-z',
      '--no-renames', '--ignore-submodules=all'], {
      cwd: path, env: { ...env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
      encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (git.status !== 0) return unavailable;
    const item: GitCounts = { repo, staged: 0, modified: 0, untracked: 0, conflicts: 0 };
    for (const line of git.stdout.split('\0')) {
      if (line.startsWith('# branch.head ')) item.branch = line.slice(14);
      const counts = /^# branch.ab \+(\d+) -(\d+)$/.exec(line);
      if (counts) {
        item.ahead = Number(counts[1]);
        item.behind = Number(counts[2]);
      }
      if (line.startsWith('u ')) item.conflicts++;
      if (line.startsWith('? ')) item.untracked++;
      if (line.startsWith('1 ')) {
        if (line[2] !== '.') item.staged++;
        if (line[3] !== '.') item.modified++;
      }
    }
    return item;
  } catch {
    return unavailable;
  }
}

export function repeatedWork(tasks: Task[], now = Date.now()) {
  const counts = new Map<string, number>();
  for (const t of tasks) {
    const age = now - Date.parse(t.updated);
    if (!t.workflow || t.status !== 'done' || age < 0 || age > 14 * 86400000) continue;
    counts.set(t.workflow, (counts.get(t.workflow) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1])
    .map(([workflow, count]) => ({ workflow, count }));
}

export function briefing(state: Report, git: ReturnType<typeof gitSummary>[]) {
  const lines = [`今日工作 · ${new Date().toLocaleDateString('zh-TW')}`];
  if (!state.enabled) lines.push('本機工作記憶未啟用。');
  if (!git.length) lines.push('Git 未指定範圍（PI_WORK_REPOS）。');
  for (const g of git) {
    if ('unavailable' in g) {
      lines.push(`${g.repo}：無法取得 Git 狀態`);
      continue;
    }
    const tracking = g.ahead === undefined ? '' : ` · 本機追蹤分支 +${g.ahead}/-${g.behind}`;
    lines.push(`${g.repo} [${g.branch}] 已暫存 ${g.staged} · 修改 ${g.modified} · 未追蹤 ${g.untracked} · 衝突 ${g.conflicts}${tracking}`);
  }
  for (const [key, title] of [['blocked', '受阻'], ['active', '進行中'], ['done', '今日完成']] as const) {
    for (const task of state[key] ?? []) {
      lines.push(`${title} · ${task.repo}/${task.id}：${task.summary}${task.next ? ` → ${task.next}` : ''}`);
    }
  }
  for (const item of state.repeated ?? []) {
    lines.push(`建議自動化 · ${item.workflow}：14 天內完成 ${item.count} 件`);
  }
  const conflict = git.find(g => 'conflicts' in g && g.conflicts);
  const next = state.active?.[0];
  if (conflict) lines.push(`優先確認 ${conflict.repo} 的合併衝突。`);
  else if (next) lines.push(`建議先做 ${next.repo}：${next.next}`);
  return lines.join('\n');
}
