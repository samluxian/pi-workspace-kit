// JSON helpers for init-workspace.sh. Each command keeps the former inline
// script's output, messages and exit status; the Bash flow owns file layout.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const fail = (message: string): never => {
  console.error('error: ' + message);
  process.exit(1);
};

function readJson(path: string, message: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fail(message + ': ' + path);
  }
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
const safeName = (name: unknown): name is string =>
  typeof name === 'string' && /^[A-Za-z0-9._-]+$/.test(name) && name !== '.' && name !== '..';

// Settings must already be a JSON object; never replace another shape.
function settingsObject(path: string, message: string) {
  const value = readJson(path, message);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(message + ': ' + path);
  return value as Record<string, unknown>;
}

function writeJson(path: string, value: unknown) {
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

const commands: Record<string, (...args: string[]) => void> = {
  // Declared Pi entry points, one per line, sorted.
  inventory(packagePath = '') {
    const extensions = record(record(readJson(packagePath, 'invalid package manifest')).pi).extensions;
    if (!Array.isArray(extensions)) fail('package manifest must declare pi.extensions: ' + packagePath);
    const names = new Set<string>();
    for (const extension of extensions as unknown[]) {
      const name = typeof extension === 'string' ? /^\.\/extensions\/([A-Za-z0-9._-]+)$/.exec(extension)?.[1] : undefined;
      if (!safeName(name) || name === 'shared' || names.has(name)) fail('invalid or duplicate pi.extensions entry: ' + packagePath);
      else names.add(name);
    }
    console.log([...names].sort().join('\n'));
  },

  'has-dependencies'(packagePath = '') {
    const dependencies = record(readJson(packagePath, 'invalid package manifest')).dependencies;
    process.exitCode = Object.keys(record(dependencies)).length ? 0 : 1;
  },

  'managed-list'(manifestPath = '') {
    const manifest = record(readJson(manifestPath, 'invalid managed manifest'));
    if (manifest.version !== 1 || !Array.isArray(manifest.extensions)) fail('unsupported managed manifest: ' + manifestPath);
    for (const name of manifest.extensions as unknown[]) {
      if (!safeName(name)) fail('unsafe extension name in managed manifest: ' + manifestPath);
      console.log(name);
    }
  },

  // Write a sibling temporary file, then rename, so an interrupted run keeps the old record.
  'managed-write'(manifestPath = '', ...names) {
    if (!names.every(safeName)) fail('unsafe extension name: ' + manifestPath);
    const temporary = manifestPath + '.tmp';
    writeJson(temporary, { version: 1, extensions: [...names].sort() });
    renameSync(temporary, manifestPath);
  },

  'package-version'(packageDir = '') {
    try {
      const version = record(JSON.parse(readFileSync(packageDir + '/package.json', 'utf8'))).version;
      console.log(version === undefined ? 'undefined' : String(version));
    } catch {
      console.log('not installed');
    }
  },

  'web-access-status'(settingsPath = '', source = '', packageDir = '') {
    let enabled = false;
    if (existsSync(settingsPath)) {
      try {
        const packages = record(JSON.parse(readFileSync(settingsPath, 'utf8'))).packages;
        enabled = Array.isArray(packages) && packages.some(entry => entry === source ||
          (record(entry).source === source && record(entry).extensions === undefined));
      } catch {
        console.log('settings-invalid');
        return;
      }
    }
    let installed = false;
    try {
      installed = record(JSON.parse(readFileSync(packageDir + '/package.json', 'utf8'))).name === 'pi-web-access';
    } catch { /* Missing or invalid package: not installed. */ }
    console.log(enabled && installed ? 'ready' : enabled || installed ? 'drifted' : 'missing');
  },

  // Migrate the former package-registration flow; never overwrite invalid settings.
  'unregister-package'(settingsPath = '', packagePath = '') {
    const settings = settingsObject(settingsPath, 'refusing to replace invalid Pi settings');
    if (Array.isArray(settings.packages)) {
      settings.packages = settings.packages.filter(entry => entry !== packagePath);
      if (!(settings.packages as unknown[]).length) delete settings.packages;
    }
    writeJson(settingsPath, settings);
  },

  // Keep one parent-session entry; drop the former child-only extensions filter.
  'register-web-access'(settingsPath = '', source = '') {
    const settings = settingsObject(settingsPath, 'refusing to replace invalid Pi settings');
    const filtered: unknown[] = [];
    let found = false;
    for (const entry of Array.isArray(settings.packages) ? settings.packages : []) {
      const name = typeof entry === 'string' ? entry : record(entry).source;
      if (typeof name !== 'string' || (name !== 'npm:pi-web-access' && !name.startsWith('npm:pi-web-access@'))) {
        filtered.push(entry);
        continue;
      }
      if (found) continue;
      if (typeof entry === 'object' && entry !== null) {
        const { extensions: _, ...parent } = record(entry);
        filtered.push({ ...parent, source });
      } else filtered.push(source);
      found = true;
    }
    if (!found) filtered.push(source);
    settings.packages = filtered;
    writeJson(settingsPath, settings);
  },
};

const [command = '', ...args] = process.argv.slice(2);
const run = commands[command];
if (!run) fail('unknown workspace helper command: ' + command);
else run(...args);
