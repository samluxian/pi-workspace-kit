import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const dir = new URL('.agents/skills/', root);
const names = readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
const rules = readFileSync(new URL('AGENTS.md', root), 'utf8');

test('workspace contract and advertised skill metadata stay bounded without a Pi dependency', () => {
  assert.ok(Buffer.byteLength(rules) <= 8000);
  let bytes = 0;
  for (const name of names) {
    const skill = readFileSync(new URL(name + '/SKILL.md', dir), 'utf8');
    const header = skill.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
    assert.ok(header?.split('\n').includes('name: ' + name), name);
    assert.ok(header);
    assert.match(header, /^description: \S/m);
    bytes += Buffer.byteLength(header);
  }
  assert.ok(bytes <= 6000, 'skill metadata bytes: ' + bytes);
});

// Exercise the installed runtime when supplied, without installing packages or starting a session.
const runtime = process.env.PI_TEST_CORE ?? fileURLToPath(new URL('node_modules/@earendil-works/pi-coding-agent/dist/core', root));
test('Pi discovers the complete inventory, renders a bounded index and loads all entry points',
  async () => {
    const { loadSkillsFromDir, formatSkillsForPrompt } = await import(runtime + '/skills.js');
    const { loadExtensions } = await import(runtime + '/extensions/loader.js');
    const { skills, diagnostics } = loadSkillsFromDir({ dir: fileURLToPath(dir), source: 'project' });
    assert.equal(diagnostics.length, 0);
    assert.deepEqual(skills.map((s: { name: string }) => s.name).sort(), [...names].sort());
    // Normalize checkout length so a long CI working directory cannot fail this check.
    const index = formatSkillsForPrompt(skills.map((s: { name: string }) => ({ ...s, filePath: '/workspace/.agents/skills/' + s.name + '/SKILL.md' })));
    assert.ok(Buffer.byteLength(index) <= 11000);
    const { pi } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
    const paths = pi.extensions.map((p: string) => fileURLToPath(new URL(p + '/index.ts', root)));
    const { extensions, errors } = await loadExtensions(paths, fileURLToPath(root));
    assert.equal(errors.length, 0);
    assert.equal(extensions.length, paths.length);
  });
