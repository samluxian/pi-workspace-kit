import { projectSkill } from '../shared/skills.ts';

import type { ExtensionAPI, ExtensionContext, InputEvent, InputEventResult } from '@earendil-works/pi-coding-agent';

// Only override short, unambiguous interactive requests. Compound requests,
// code and other languages still use Pi's normal description-based routing.
const intents: [string, RegExp][] = [
  ['memory-review', /^(?:檢查記憶品質|清理過期記憶|記憶健康|memory health)$/i],
  ['memory-curation', /^(?:整理記憶|記憶去重|更新已驗證知識|壓縮記憶|合併重複記憶|memory compaction)$/i],
  ['daily-briefing', /^(?:早安|晨報|每日工作摘要|今天(?:有什麼(?:事|工作|任務)(?:要處理|要做)?|(?:要|該|可以)?先?做什麼|從哪開始)|daily briefing|what should i do today)$/i],
  ['work-planning', /^(?:(?:安排|規劃)(?:一下)?(?:今天|本週|這週|明天)(?:的)?(?:工作|任務|行程)|排(?:一下)?優先順序|plan my (?:day|week))$/i],
  ['work-handoff', /^(?:收工(?:了|吧)?|下班了|(?:繼續|接續)(?:昨天|上次|之前)(?:的)?(?:工作|任務|進度)?|(?:整理|產生|寫)(?:一下)?(?:今天的?)?(?:工作日報|日報|交接|工作摘要)|工作交接|standup|wrap[ -]?up|resume (?:work|yesterday's work))$/i],
  ['incident-retrospective', /^(?:(?:整理|做)?(?:這次|昨天的)?(?:事故|事件)(?:的)?(?:復盤|回顧|事後檢討)|incident retrospective|postmortem)$/i],
  ['workflow-improvement', /^(?:(?:最近)?(?:有)?(?:哪些|什麼)(?:重複)?工作(?:值得|可以)自動化|找出重複工作|自動化機會|automation opportunities)$/i],
  ['work-state', /^(?:(?:列出|看看|查看)?(?:我|目前|今天)?的?(?:待辦(?:事項)?|未完成(?:工作|任務)|受阻事項)|(?:目前|我)?(?:有哪些|有什麼)(?:工作|任務)?卡住(?:了)?|記住我的偏好[：:].+|my tasks|what's blocked)$/i],
  ['work-knowledge', /^(?:服務清單|服務關聯|(?:查詢|查看)?[\p{L}\p{N}_.-]+\s*(?:的服務依賴關係|的歷史事件|的歷史決策|對應哪個\s*repo)|service catalog)$/iu],
];

export function routeSkill(pi: ExtensionAPI, event: InputEvent, ctx: ExtensionContext): InputEventResult | undefined {
  if (ctx.mode !== 'tui' || event.source !== 'interactive' || event.streamingBehavior ||
      event.images?.length || event.text.length > 140 || /[\r\n]/.test(event.text)) return;
  const text = event.text.trim().replace(/^(?:請)?(?:幫我|麻煩你)?\s*/, '').replace(/[。？！!?]+$/, '');
  const match = intents.find(([, pattern]) => pattern.test(text));
  if (!match) return;
  const name = 'skill:' + match[0];
  if (!projectSkill(pi, name)) return;
  return { action: 'transform', text: '/' + name + ' ' + event.text };
}
