import { readFile } from 'node:fs/promises';
import { projectSkill } from '../shared/skills.ts';
import { command, work } from '../shared/client.ts';

import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function memory(pi: ExtensionAPI) {
  // Activate the checkpoint skill on the next model step after a successful
  // edit, not at shutdown. Never synthesize a user request or save raw output.
  let handoff = false;
  pi.on('tool_result', async (event, ctx) => {
    if (ctx.mode !== 'tui' || handoff || event.isError || !['edit', 'write'].includes(event.toolName)) return;
    const path = projectSkill(pi, 'skill:work-state');
    if (!path) return;
    try {
      if (await work('status') !== 'ready') return;
      const skill = await readFile(path, 'utf8');
      const hint = skill.match(/^Post-edit: (.+)$/m)?.[1];
      if (!hint) return;
      handoff = true;
      pi.events.emit('work:handoff', hint);
    } catch {
      ctx.ui.notify('無法載入工作進度流程，略過自動交接。', 'warning');
    }
  });
  pi.on('session_start', async (event, ctx) => {
    if (event.reason !== 'startup' || ctx.mode !== 'tui' || !ctx.hasUI) return;
    try {
      const status = await work('health');
      if (status.enabled && status.due) {
        await work('maintain');
        const { stale, unverified, quarantined } = status.counts;
        if (stale + unverified + quarantined) {
          ctx.ui.notify('記憶待複查：過期 ' + stale + '、未驗證 ' + unverified + '、已隔離 ' + quarantined, 'info');
        }
      }
    } catch {
      ctx.ui.notify('記憶維護未完成，請檢查工作區。', 'warning');
    }
  });
  pi.on('agent_settled', () => { handoff = false; });

  command(pi, 'memory', 'status | health | checkpoint | forget | profile（取代偏好）', async (action, ctx) => {
    if (!action || action === 'status') return '本機工作記憶：' + await work('status');
    if (action === 'health') return JSON.stringify(await work('health'));
    const examples = new Map([
      ['checkpoint', '{"repo":"api","id":"review","status":"active","summary":"已檢查 schema","next":"驗證相容性"}'],
      ['forget', '{"repo":"api","id":"review"}'],
      ['profile', '{"preferences":["繁體中文"]}'],
    ]);
    if (action !== 'checkpoint' && action !== 'forget' && action !== 'profile') return '用法：/memory status | health | checkpoint | forget | profile';
    const raw = await ctx.ui.input('只輸入去敏 JSON：' + action, examples.get(action));
    if (!raw || !await ctx.ui.confirm('更新本機記憶？', action)) return;
    await work(action, '', JSON.parse(raw));
    pi.events.emit('work:changed', {});
    return '已更新本機工作記憶。';
  });

  command(pi, 'done', '用法：/done REPO ID', async (args, ctx) => {
    const parts = args.split(/\s+/);
    if (parts.length !== 2) return '用法：/done REPO ID';
    const [repo, id] = parts;
    const data = await work('resume-work', repo);
    const task = [...(data.active ?? []), ...(data.blocked ?? [])].find(t => t.id === id);
    if (!task) return '找不到這筆未完成工作。';
    const summary = await ctx.ui.input('完成摘要（去敏，取消則不變更）', task.summary);
    if (!summary) return;
    await work('complete', '', { repo, id, summary, updated: task.updated });
    pi.events.emit('work:changed', {});
    return '已完成 ' + repo + '/' + id;
  });
}
