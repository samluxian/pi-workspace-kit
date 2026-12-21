import { command, pending, tasks, work } from '../shared/client.ts';

import type { Counts } from '../shared/contracts.ts';
import type { ExtensionContext } from '@earendil-works/pi-coding-agent';

export function footer({ active, blocked, done, stale }: Counts) {
  return [
    active && '◉ ' + active + ' active',
    blocked && '⚠ ' + blocked + ' blocked',
    done && '✓ ' + done + ' done',
    stale && '⚠ ' + stale + ' stale',
  ].filter(Boolean).join(' · ') || undefined;
}

export function untilMidnight(now = new Date()) {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return next.getTime() - now.getTime();
}

import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function dashboard(pi: ExtensionAPI) {
  let ui: ExtensionContext['ui'] | undefined;
  let midnight: NodeJS.Timeout | undefined;
  function scheduleRefresh() {
    clearTimeout(midnight);
    midnight = setTimeout(() => {
      if (!ui) return;
      scheduleRefresh();
      void refresh();
    }, untilMidnight());
    midnight.unref();
  }
  async function refresh() {
    const target = ui;
    if (!target) return;
    try {
      const counts = await work('dashboard');
      if (target === ui) target.setStatus('local-work', footer(counts));
    } catch {
      if (target === ui) target.setStatus('local-work', '工作記憶不可用');
    }
  }
  const off = pi.events.on('work:changed', refresh);
  pi.on('session_start', async (event, ctx) => {
    if (ctx.mode !== 'tui' || !ctx.hasUI) return;
    ui = ctx.ui;
    scheduleRefresh();
    await refresh();
    if (event.reason !== 'startup' || process.env.PI_WORK_BRIEFED === '1') return;
    try {
      ui.notify(await work('briefing'), 'info');
    } catch {
      ui.notify('無法載入工作摘要，請執行 make workspace-check。', 'warning');
    }
  });
  pi.on('agent_settled', refresh);
  pi.on('session_shutdown', () => {
    clearTimeout(midnight);
    off();
    ui?.setStatus('local-work', undefined);
    ui = undefined;
  });

  command(pi, 'today', '顯示今日摘要與指定的 Git 狀態', () => work('briefing'));
  command(pi, 'tasks', '未完成工作 [REPO]', async repo => tasks(await work('resume-work', repo), pending));
  command(pi, 'blocked', '受阻事項 [REPO]', async repo =>
    tasks(await work('resume-work', repo), { blocked: '受阻' }));
  command(pi, 'wrap-up', '收工摘要 [REPO]', async repo => tasks(await work('wrap-up', repo), {
    done: '今日完成', inProgressToday: '今日未結', carriedOver: '先前未結',
  }));
}
