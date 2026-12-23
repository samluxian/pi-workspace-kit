import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseCases, readsSkill } from '../.agents/skills/skill-maker/scripts/trigger-check.ts';

test('readsSkill matches only a read of the named SKILL.md', () => {
  const read = (path: string, toolName = 'read', type = 'tool_execution_start') =>
    JSON.stringify({ type, toolName, args: { path } });
  const transcript = (...lines: string[]) => ['not json', '', ...lines].join('\n');
  assert.ok(readsSkill(transcript(read('/w/.agents/skills/youtube-summary/SKILL.md')), 'youtube-summary'));
  assert.ok(!readsSkill(transcript(read('/w/.agents/skills/youtube-summary/SKILL.md')), 'summary'));
  assert.ok(!readsSkill(transcript(read('/w/.agents/skills/youtube-summary/README.md')), 'youtube-summary'));
  assert.ok(!readsSkill(transcript(read('/w/.agents/skills/youtube-summary/SKILL.md', 'bash')), 'youtube-summary'));
  assert.ok(!readsSkill(transcript(read('/w/.agents/skills/youtube-summary/SKILL.md', 'read', 'message_end')), 'youtube-summary'));
});

test('parseCases requires a non-empty list of query and boolean trigger', () => {
  assert.deepEqual(parseCases('[{"query":"a","trigger":true,"note":1}]'), [{ query: 'a', trigger: true }]);
  for (const bad of ['[]', '{}', '[{"query":"a","trigger":"yes"}]', '[{"query":" ","trigger":false}]', '[null]']) {
    assert.throws(() => parseCases(bad), bad);
  }
});
