import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DEFAULT_MAX_BYTES, DEFAULT_MAX_LINES, formatSize, truncateHead } from '@earendil-works/pi-coding-agent';
import { Type } from 'typebox';

import { clock, pickTrack, videoId, vttToText } from './transcript.ts';

import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

interface Info {
  id: string; title?: string; channel?: string; uploader?: string; upload_date?: string;
  duration?: number; language?: string | null; description?: string; webpage_url?: string;
  chapters?: { start_time: number; title: string }[] | null;
  subtitles?: Record<string, unknown>; automatic_captions?: Record<string, unknown>;
}

const params = Type.Object({
  url: Type.String({ description: 'YouTube video URL or 11-character video ID' }),
  lang: Type.Optional(Type.String({ description: 'Subtitle language such as en or zh-TW. Omit to use the spoken language.' })),
});

export default function youtubeTranscript(pi: ExtensionAPI) {
  let runner: string[] | undefined;

  // Prefer an installed yt-dlp; otherwise run the latest release through uvx without installing it.
  async function ytDlp(args: string[], signal: AbortSignal | undefined, timeout = 120_000) {
    if (!runner) {
      const local = await pi.exec('yt-dlp', ['--version'], { timeout: 10_000 }).catch(() => undefined);
      runner = local?.code === 0 ? ['yt-dlp'] : ['uvx', 'yt-dlp'];
    }
    const [cmd, ...pre] = runner as [string, ...string[]];
    const result = await pi.exec(cmd, [...pre, '--ignore-config', '--no-playlist', '--js-runtimes', 'node', ...args],
      signal ? { signal, timeout } : { timeout });
    if (result.code !== 0) {
      const reason = result.stderr.split('\n').filter(l => l.startsWith('ERROR')).slice(-2).join('\n');
      throw new Error((reason || `yt-dlp exited with code ${result.code}`) +
        (runner[0] === 'uvx' ? '\n(yt-dlp not on PATH; tried uvx yt-dlp)' : ''));
    }
    return result.stdout;
  }

  pi.registerTool({
    name: 'youtube_transcript',
    label: 'YouTube transcript',
    description: 'Fetch metadata, chapters and the subtitle transcript of one YouTube video with yt-dlp. ' +
      'Does not download video or audio. Transcript is grouped into timestamped paragraphs and truncated to ' +
      `${DEFAULT_MAX_LINES} lines or ${formatSize(DEFAULT_MAX_BYTES)}; the full text is saved to a temp file.`,
    promptSnippet: 'Fetch a YouTube video transcript and metadata',
    promptGuidelines: ['Use youtube_transcript to read a YouTube video instead of running yt-dlp through bash.'],
    parameters: params,
    async execute(_id, { url, lang }, signal, onUpdate) {
      const id = videoId(url);
      if (!id) throw new Error('Not a single YouTube video URL or ID: ' + url);
      onUpdate?.({ content: [{ type: 'text', text: 'Fetching metadata…' }], details: undefined });
      const dir = await mkdtemp(join(tmpdir(), 'pi-youtube-'));
      try {
        const raw = await ytDlp(['-J', '--skip-download', 'https://www.youtube.com/watch?v=' + id], signal);
        const info = JSON.parse(raw) as Info;
        const track = pickTrack(info, lang);
        const head = [
          `Title: ${info.title ?? '(unknown)'}`,
          `Channel: ${info.channel ?? info.uploader ?? '(unknown)'}`,
          info.upload_date && `Uploaded: ${info.upload_date.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')}`,
          info.duration && `Duration: ${clock(info.duration)}`,
          `URL: https://www.youtube.com/watch?v=${id}`,
          `Transcript: ${track ? `${track.lang} (${track.source === 'auto' ? 'auto-generated' : 'uploaded'})` : 'none'}`,
          info.chapters?.length && 'Chapters:\n' + info.chapters.map(c => `[${clock(c.start_time)}] ${c.title}`).join('\n'),
          info.description && 'Description:\n' + info.description.slice(0, 2000) +
            (info.description.length > 2000 ? '\n[description truncated]' : ''),
        ].filter(Boolean).join('\n');
        if (!track) {
          const available = Object.keys(info.subtitles ?? {}).join(', ') || 'none';
          return {
            content: [{ type: 'text', text: head + `\n\nNo matching subtitles${lang ? ' for ' + lang : ''}. Uploaded tracks: ${available}.` }],
            details: undefined, isError: true,
          };
        }
        onUpdate?.({ content: [{ type: 'text', text: `Fetching ${track.lang} subtitles…` }], details: undefined });
        const infoPath = join(dir, 'info.json');
        await writeFile(infoPath, raw);
        await ytDlp(['--load-info-json', infoPath, '--skip-download', '--sub-format', 'vtt', '--sub-langs', track.lang,
          track.source === 'auto' ? '--write-auto-subs' : '--write-subs', '-o', join(dir, 'sub.%(ext)s')], signal);
        const file = (await readdir(dir)).find(f => f.endsWith('.vtt'));
        if (!file) throw new Error('yt-dlp did not write a VTT subtitle file');
        const text = vttToText(await readFile(join(dir, file), 'utf8'));
        const cut = truncateHead(text, { maxLines: DEFAULT_MAX_LINES, maxBytes: DEFAULT_MAX_BYTES - 4096 });
        let body = cut.content;
        if (cut.truncated) {
          const keep = join(tmpdir(), 'pi-youtube');
          await mkdir(keep, { recursive: true, mode: 0o700 });
          const full = join(keep, `${id}.${track.lang}.txt`);
          await writeFile(full, text);
          body += `\n\n[Transcript truncated: ${cut.outputLines} of ${cut.totalLines} lines ` +
            `(${formatSize(cut.outputBytes)} of ${formatSize(cut.totalBytes)}). Full transcript: ${full}]`;
        }
        return { content: [{ type: 'text', text: head + '\n\n--- Transcript ---\n' + body }], details: undefined };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  });
}
