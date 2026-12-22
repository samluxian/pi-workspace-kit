import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const skills = new URL('../.agents/skills/', import.meta.url);
const script = fileURLToPath(new URL('plain-writing/scripts/check-prose.ts', skills));
const check = (input: string) => execFileSync(process.execPath, [script], { input, encoding: 'utf8' });

test('writing hints catch bilingual filler and formatting without echoing input', () => {
  const result = check([
    '綜上所述，這不僅賦能團隊，更有助於 PRIVATE_MARKER。',
    'In conclusion, both have pros and cons.',
    '- **目標：** 🎯 第一段', '- **功能：** 🎯 第二段', '- **影響：** 🎯 第三段',
    'This game-changing feature seamlessly integrates retries.',
  ].join('\n'));
  for (const pattern of [/1: 刪除/, /1: 檢查/, /2: 指出/, /5: 連續/, /5: 減少/, /6: 用具體/]) {
    assert.match(result, pattern);
  }
  assert.doesNotMatch(result, /PRIVATE_MARKER/);
});

test('quoted wording, fenced code, identifiers and literal changes need no edits', () => {
  assert.equal(check(['> In conclusion, it depends on your needs.',
    '刪除「綜上所述」和 “seamlessly”。', 'Rename `empower` to `grantAccess`.',
    '~~~js', 'const message = "賦能";', '~~~',
    'Retry once on HTTP 429. Keep the 5 s timeout.'].join('\n')), '');
});

test('both MR examples are short, copyable and pass the prose check', () => {
  const source = readFileSync(new URL('mr-summary/assets/mr-summary-template.md', skills), 'utf8');
  const pairs = [...source.matchAll(/```text\n([^\n]+)\n```\s+```markdown\n([\s\S]*?)\n```/g)];
  assert.equal(pairs.length, 2);
  for (const [, title, body] of pairs) {
    assert.ok(title && body);
    assert.match(title, /^(?:feat|fix|perf|refactor|chore|docs): /);
    const lines = body.split('\n');
    assert.ok(lines.length <= 6);
    for (const line of lines) {
      assert.match(line, /^- (?:新增|刪除|修改|Add|Remove|Change)\S*/);
    }
    assert.equal(check(title + '\n' + body), '');
  }
});
