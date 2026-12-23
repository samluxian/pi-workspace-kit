import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const skills = join(root, '.agents/skills');

function markdown(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? markdown(join(dir, e.name)) : e.name.endsWith('.md') ? [join(dir, e.name)] : []);
}

// Disabling or renaming one skill must not silently break another, so every
// bundled path a skill names has to exist where the reader will resolve it.
test('skill links and bundled paths resolve, and only shared kit scripts cross skills', () => {
  const missing: string[] = [];
  for (const file of markdown(skills)) {
    const text = readFileSync(file, 'utf8');
    const skill = join(skills, relative(skills, file).split('/')[0]!);
    const from = relative(root, file);
    // Asset templates link to documents they generate in the target repository.
    const links = from.includes('/assets/') ? [] : text.matchAll(/\]\(([^)\s]+)\)/g);
    for (const [, target] of links) {
      if (/^(?:[a-z]+:|#)/i.test(target!)) continue;
      const path = resolve(dirname(file), target!.split('#')[0]!);
      if (!existsSync(path)) missing.push(`${from}: ${target}`);
    }
    // References also cite example paths from target repositories; only SKILL.md names bundled files.
    const bundled = file.endsWith('/SKILL.md') ? text : '';
    for (const [, kit, target] of bundled.matchAll(/`(?:node "?)?(\$config_dir\/)?((?:references|scripts|assets)\/[^`\s"]+)"?`/g)) {
      const path = join(kit ? root : skill, target!);
      if (!existsSync(path)) missing.push(`${from}: ${kit ?? ''}${target}`);
    }
    for (const [, target] of text.matchAll(/(?:\$config_dir|config_dir)\/(\.agents\/skills\/[^\s"`]+)/g)) {
      missing.push(`${from}: run shared code from kit scripts/, not ${target}`);
    }
  }
  assert.deepEqual(missing, []);
});
