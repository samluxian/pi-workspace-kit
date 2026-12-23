// Pure helpers for the youtube_transcript tool. They never touch the network.

const hosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);
const idPattern = /^[A-Za-z0-9_-]{11}$/;

/** Returns the 11-character video ID, or undefined for anything that is not a single YouTube video. */
export function videoId(input: string): string | undefined {
  const text = input.trim();
  if (idPattern.test(text)) return text;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : 'https://' + text);
  } catch {
    return undefined;
  }
  if (!['http:', 'https:'].includes(url.protocol) || !hosts.has(url.hostname.toLowerCase())) return undefined;
  const parts = url.pathname.split('/').filter(Boolean);
  const id = url.hostname.toLowerCase() === 'youtu.be' ? parts[0]
    : parts[0] === 'watch' ? url.searchParams.get('v')
    : ['shorts', 'live', 'embed', 'v'].includes(parts[0] ?? '') ? parts[1] : undefined;
  return id && idPattern.test(id) ? id : undefined;
}

type Tracks = Record<string, unknown> | undefined | null;
export interface Track { lang: string; source: 'manual' | 'auto' }

function keys(tracks: Tracks) {
  return Object.keys(tracks ?? {}).filter(k => k !== 'live_chat');
}

function find(list: string[], lang: string) {
  const want = lang.toLowerCase();
  return list.find(k => k.toLowerCase() === want) ??
    list.find(k => k.toLowerCase().split('-')[0] === want.split('-')[0] && !k.endsWith('-orig'));
}

/**
 * Picks one subtitle track. Without a requested language, prefer the spoken
 * language: manual original, then auto-generated original, then any manual track.
 */
export function pickTrack(info: { language?: string | null; subtitles?: Tracks; automatic_captions?: Tracks },
  requested?: string): Track | undefined {
  const manual = keys(info.subtitles);
  const auto = keys(info.automatic_captions);
  const pick = (source: Track['source'], lang: string | undefined): Track | undefined =>
    lang ? { lang, source } : undefined;
  if (requested) return pick('manual', find(manual, requested)) ?? pick('auto', find(auto, requested));
  const spoken = info.language ?? undefined;
  return (spoken ? pick('manual', find(manual, spoken)) : undefined) ??
    (spoken ? pick('auto', auto.find(k => k === spoken + '-orig') ?? find(auto, spoken)) : undefined) ??
    pick('manual', manual[0]) ??
    pick('auto', auto.find(k => k.endsWith('-orig')));
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] !== '#') return entities[code.toLowerCase()] ?? all;
    const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return Number.isFinite(n) ? String.fromCodePoint(n) : all;
  });
}

function seconds(stamp: string) {
  const parts = stamp.split(':').map(Number);
  return parts.reduce((total, n) => total * 60 + n, 0);
}

export function clock(total: number) {
  const s = Math.floor(total);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':');
}

/**
 * Converts WebVTT into timestamped paragraphs. Auto-generated captions repeat
 * the previous line in every cue, so consecutive duplicate lines are dropped.
 */
export function vttToText(vtt: string, paragraphSeconds = 30): string {
  const lines: { at: number; text: string }[] = [];
  let last = '';
  let at: number | undefined;
  const rows = vtt.replace(/\r/g, '').split('\n');
  for (const [i, raw] of rows.entries()) {
    if (raw.includes('-->')) {
      at = seconds(raw.trim().split(/\s+/)[0] ?? '0');
      continue;
    }
    // Skip the header and cue identifiers, which sit directly above a timing line.
    if (at === undefined || rows[i + 1]?.includes('-->')) continue;
    const text = decode(raw.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
    if (!text || text === last) continue;
    last = text;
    lines.push({ at, text });
  }
  const out: string[] = [];
  let start = -Infinity;
  for (const { at, text } of lines) {
    if (at - start >= paragraphSeconds) {
      start = at;
      out.push(`[${clock(at)}] ${text}`);
    } else {
      out[out.length - 1] += ' ' + text;
    }
  }
  return out.join('\n');
}
