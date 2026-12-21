import { spawn } from 'node:child_process';

// Shared read-only CLI runner for cloud evidence tools. Callers classify failures
// from the kind and a bounded stderr; raw diagnostics never reach tool output.
export class CommandError extends Error {
  readonly kind: 'missing' | 'timeout' | 'failed';
  readonly stderr: string;
  readonly exitCode: number | null;
  constructor(kind: CommandError['kind'], stderr = '', exitCode: number | null = null) {
    super('command ' + kind);
    this.kind = kind;
    this.stderr = stderr;
    this.exitCode = exitCode;
  }
}

const limit = 64 * 1024 * 1024;

function run(command: string, args: string[], { timeout = 30000 } = {}) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], env: {
      ...process.env, CLOUDSDK_CORE_LOG_HTTP: 'false', CLOUDSDK_CORE_DISABLE_FILE_LOGGING: 'true',
    } });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeout);
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) child.kill('SIGKILL');
      else out.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => { if (err.length < 64) err.push(chunk); });
    child.on('error', error => {
      clearTimeout(timer);
      reject(new CommandError('code' in error && error.code === 'ENOENT' ? 'missing' : 'failed'));
    });
    child.on('close', code => {
      clearTimeout(timer);
      if (timedOut) reject(new CommandError('timeout'));
      else if (code !== 0 || size > limit) reject(new CommandError('failed', Buffer.concat(err).toString('utf8'), code));
      else resolve(Buffer.concat(out).toString('utf8'));
    });
  });
}

// Tests replace these boundaries; production code never reads credentials itself.
export const io = {
  run,
  fetch: (url: URL, init: RequestInit) => fetch(url, init),
};

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export class ShapeError extends Error {}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Python-style dict access over untrusted JSON: a missing key yields the
// fallback, a non-object container is an unexpected response.
export function get(value: unknown, key: string, fallback: unknown = null): unknown {
  if (!isObject(value)) throw new ShapeError();
  return Object.hasOwn(value, key) ? value[key] : fallback;
}

export function need(value: unknown, key: string): unknown {
  if (!isObject(value) || !Object.hasOwn(value, key)) throw new ShapeError();
  return value[key];
}

export class UsageError extends Error {}

interface Flag {
  required?: boolean;
  type?: (value: string) => unknown;
  choices?: readonly string[];
  default?: unknown;
}

// Minimal argparse equivalent: --name VALUE or --name=VALUE, last value wins.
export function parseFlags(argv: string[], spec: Record<string, Flag>, positionals = 0) {
  const values: Record<string, unknown> = {};
  const free: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] ?? '';
    if (!token.startsWith('--')) {
      free.push(token);
      continue;
    }
    const eq = token.indexOf('=');
    const name = token.slice(2, eq < 0 ? undefined : eq);
    const flag = spec[name];
    if (!flag) throw new UsageError('unrecognized argument: --' + name);
    const raw = eq < 0 ? argv[++i] : token.slice(eq + 1);
    if (raw === undefined || (eq < 0 && raw.startsWith('--'))) throw new UsageError('--' + name + ' expects a value');
    if (flag.choices && !flag.choices.includes(raw)) throw new UsageError('invalid choice for --' + name);
    try {
      values[name] = flag.type ? flag.type(raw) : raw;
    } catch (error) {
      throw new UsageError('--' + name + ': ' + (error instanceof Error ? error.message : 'invalid value'));
    }
  }
  if (free.length !== positionals) throw new UsageError('unexpected positional arguments');
  for (const [name, flag] of Object.entries(spec)) {
    if (values[name] !== undefined) continue;
    if (flag.required) throw new UsageError('the following argument is required: --' + name);
    if (flag.default !== undefined) values[name] = flag.default;
  }
  return { values, positionals: free };
}

export function pattern(regex: RegExp, message = 'invalid selector') {
  return (value: string) => {
    if (!regex.test(value)) throw new Error(message);
    return value;
  };
}

export function asciiJson(value: unknown) {
  return JSON.stringify(value).replace(/[\u0080-\uffff]/g,
    c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}
