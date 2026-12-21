import { command, work } from '../shared/client.ts';
import { trackValidation } from './tracker.ts';

import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export default function proactive(pi: ExtensionAPI) {
  command(pi, 'automation', '最近 14 天重複完成的流程 [REPO]', async repo => {
    const state = await work('today', repo);
    if (!state.enabled) return '工作記憶未啟用。';
    return state.repeated.map(item => item.workflow + ' · ' + item.count +
      ' 次：比較共用步驟，優先封裝可重複的唯讀檢查。').join('\n') || '最近 14 天沒有達到 3 次的流程。';
  });

  trackValidation(pi);
}
