import { basename } from 'node:path';
import { budget, keywords, pack } from './budget.ts';
import { projectContext } from './project.ts';
import { resolveExact } from '../shared/repository.ts';
import { routeSkill } from './skills.ts';
import { command, pending, root, tasks, work } from '../shared/client.ts';

import type { Hint, Selection } from '../shared/contracts.ts';

function canonical(query: string) {
  const target = resolveExact(root, query);
  if (target?.status === 'resolved') return basename(target.path);
}

const continuation = /^(?:continue|resume(?: work)?|繼續(?:剛才的工作|上次的工作|吧)?|接續剛才的工作)[。！!]?$/i;

import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function context(pi: ExtensionAPI) {
  pi.on('input', (event, ctx) => routeSkill(pi, event, ctx));
  let selected: string | undefined;
  let note: (Selection & { timestamp: number }) | undefined;
  let project: Hint | undefined;
  let handoff: Hint | undefined;
  const off = pi.events.on('work:handoff', hint => {
    if (typeof hint !== 'string') return;
    handoff = {
      role: 'custom', customType: 'local-work-state', display: false, timestamp: Date.now(),
      content: 'Skill name: work-state. ' + hint,
    };
  });
  pi.on('session_shutdown', () => {
    selected = note = project = handoff = undefined;
    off();
  });
  command(pi, 'resume-work', '列出未結工作；指定 REPO 後用「繼續」載入背景', async repo => {
    selected = undefined;
    if (repo) {
      repo = canonical(repo) ?? '';
      if (!repo) return '無法確認專案，請指定完整名稱或有效別名。';
    }
    const state = await work('resume-work', repo);
    if (repo && state.enabled) selected = repo;
    return tasks(state, pending) + (selected ? '\n下一輪輸入「繼續」可載入 ' + repo + ' 的工作背景。' : '');
  });
  command(pi, 'catalog', '查詢服務關聯 [NAME]', async name => {
    const { services } = await work('catalog', name);
    return services?.map(s => s.name + ' [' + s.lifecycle + '] · ' +
      Object.entries(s.repos).map(([k, v]) => k + '=' + v).join(' ') +
      ' · 依賴：' + (s.dependencies.join(', ') || '未記錄')).join('\n') || '尚無服務資料。';
  });
  command(pi, 'history', '歷史事件與工程知識 [REPO [KIND [ID]]]', async args => {
    const parts = args ? args.split(/\s+/) : [];
    // Historical records can outlive a local checkout.
    if (parts[0]) parts[0] = canonical(parts[0]) ?? parts[0];
    const { history } = await work('history', parts);
    return history?.map(h => h.updated.slice(0, 10) + ' ' + h.kind + ' [' + h.lifecycle + '] · ' +
      h.repo + '/' + h.id + '：' + h.summary + ' → ' + h.lesson +
      (h.basis ? '（' + h.source + '：' + h.basis + '）' : '')).join('\n') || '尚無歷史資料。';
  });

  // Keep saved text out of the privileged prompt and persistent session transcript.
  pi.on('before_agent_start', async (event, ctx) => {
    project = note = undefined;
    if (ctx.mode !== 'tui' || (event.messageType !== undefined && event.messageType !== 'user') ||
        typeof event.prompt !== 'string') return;
    const explicit = /^([\p{L}\p{N}_.-]+)\/(?:\s|$)/u.exec(event.prompt)?.[1];
    const resume = selected;
    selected = undefined;
    if (budget(ctx) < 200) return;
    try {
      const repo = explicit ? canonical(explicit)
        : resume && continuation.test(event.prompt.trim()) ? resume : undefined;
      if (!repo) return;
      if (explicit) project = projectContext(repo);
      const state = await work('select', repo, keywords(explicit ? event.prompt.slice(explicit.length + 1) : event.prompt));
      if (state.enabled) note = { ...state, timestamp: Date.now() };
    } catch {
      ctx.ui.notify('工作背景不可用，將略過。', 'warning');
    }
  });
  pi.on('context', (event, ctx) => {
    if (!note && !handoff && !project) return;
    const memory = pack(note, handoff, budget(ctx), project);
    if (memory.length) return { messages: [...memory, ...event.messages] };
  });
  pi.on('agent_settled', () => { project = note = handoff = undefined; });
}
