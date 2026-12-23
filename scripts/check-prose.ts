import { readFileSync } from 'node:fs';

const rules: [string, RegExp][] = [
  ['刪除套語，直接寫重點', /^(?:總而言之|綜上所述|總的來說|在當今快速變化的時代|in conclusion\b|to sum up\b|in today['’]s (?:fast[- ]paced|rapidly changing)\b|it(?:'s| is) worth noting\b)/i],
  ['用具體動作或可核對的差異取代評價', /賦能|深度解析|無與倫比|至關重要|全面優化|\b(?:game[- ]changing|seamlessly|unparalleled|revolutionary|empower(?:s|ing)?|deep dive)\b/i],
  ['檢查對仗是否多餘', /不僅[^。！？]*更|\bnot only\b[^.!?]*\bbut also\b/i],
  ['指出判斷依據或改選條件', /取決於(?:個人|你的)?需求|各有優缺點|\bit depends on (?:your|individual) needs\b|\bboth have (?:their )?pros and cons\b/i],
];
const emoji = /\p{Extended_Pictographic}/gu;
const labels = /^\s*(?:[-+*]|\d+[.)])\s+(?:\*\*)?[^:：。.!?]{1,36}[:：]/;
const lines = readFileSync(0, 'utf8').split(/\r?\n/);
let fence: RegExp | undefined;
let repeated = 0;
let decorated = 0;
for (const [i, raw] of lines.entries()) {
  // Skip examples and quoted material. MR bodies are often wrapped in a
  // markdown fence for copying; pass the body itself, not the wrapper.
  if (fence) {
    if (fence.test(raw)) fence = undefined;
    continue;
  }
  const start = raw.match(/^ {0,3}(`{3,}|~{3,})/);
  if (start?.[1]) fence = new RegExp('^ {0,3}' + start[1][0] + '{' + start[1].length + ',}\\s*$');
  if (start || /^\s*>/.test(raw)) {
    repeated = decorated = 0;
    continue;
  }
  const line = raw.replace(/(`+)[^`]*?\1|https?:\/\/\S+|「[^」]*」|“[^”]*”|"[^"]*"/g, ' ');
  const prose = line.replace(/^\s*(?:#+|[-+*]|\d+[.)])?\s*/, '');
  const hint = (message: string) => console.log((i + 1) + ': ' + message);
  for (const [message, pattern] of rules) if (pattern.test(prose)) hint(message);
  if (!prose.trim()) continue;
  repeated = labels.test(line) ? repeated + 1 : 0;
  if (repeated === 3) hint('連續標籤式列點，考慮直接寫動作');
  const count = line.match(emoji)?.length ?? 0;
  decorated = count ? decorated + 1 : 0;
  if (count > 1 || decorated === 3) hint('減少裝飾性 emoji');
}
