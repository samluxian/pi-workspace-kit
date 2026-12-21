import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { ExtensionAPI, ExtensionCommandContext } from '@earendil-works/pi-coding-agent';
import type { TaskReport, WorkResults } from './contracts.ts';

// The installer copies this module into <workspace>/.pi/extensions/shared.
// Anchor the backend to this installation, never to a child repo's AGENTS.md.
export const root = fileURLToPath(new URL('../../../', import.meta.url));

export const configDir = () => dirname(realpathSync(join(root, 'AGENTS.md')));

export async function work<K extends keyof WorkResults>(command: K, arg: string | string[] = '', input?: unknown): Promise<WorkResults[K]> {
  const args = [join(configDir(), 'scripts/work.ts'), '--workspace-root', root, '--local-view', '--', command];
  if (Array.isArray(arg)) args.push(...arg);
  else if (arg) args.push(arg);
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(process.execPath, args, { timeout: 20000 }, (err, stdout) => {
      if (err) reject(new Error('工作資料無法讀取或更新，請檢查參數、權限與 workspace-check。'));
      else resolve(stdout.trim());
    });
    child.stdin?.on('error', reject);
    child.stdin?.end(input === undefined ? '' : JSON.stringify(input));
  });
  if (command === 'briefing' || command === 'status') return output as WorkResults[K];
  const result: unknown = JSON.parse(output);
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error('Unexpected work CLI response');
  }
  return result as WorkResults[K];
}

export function command(pi: ExtensionAPI, name: string, description: string,
  run: (args: string, ctx: ExtensionCommandContext) => Promise<string | undefined>) {
  pi.registerCommand(name, {
    description,
    async handler(args, ctx) {
      if (!ctx.hasUI) return;
      try {
        const result = await run(args.trim(), ctx);
        if (result) ctx.ui.notify(result, 'info');
      } catch {
        ctx.ui.notify('操作失敗。請檢查輸入和 make workspace-check。' + description, 'warning');
      }
    },
  });
}

export function tasks(data: TaskReport, groups: Partial<Record<Exclude<keyof TaskReport, 'enabled'>, string>>) {
  if (!data.enabled) return '工作記憶未啟用。';
  const lines = [];
  for (const key of Object.keys(groups) as Array<keyof typeof groups>) {
    const title = groups[key] ?? '';
    for (const t of data[key] ?? []) {
      lines.push(title + (t.lifecycle === 'stale' ? '（待確認）' : '') + ' · ' + t.repo + '/' + t.id + '：' + t.summary + (t.next ? ' → ' + t.next : ''));
    }
  }
  return lines.join('\n') || '目前沒有符合的工作。';
}

export const pending = { active: '進行中', blocked: '受阻' };
