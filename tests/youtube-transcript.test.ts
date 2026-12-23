import assert from 'node:assert/strict';
import { test } from 'node:test';

import { clock, pickTrack, videoId, vttToText } from '../extensions/youtube-transcript/transcript.ts';

test('videoId accepts single-video URLs and rejects other hosts and shapes', () => {
  const id = 'dQw4w9WgXcQ';
  for (const url of [id, `https://www.youtube.com/watch?v=${id}&t=42s`, `youtu.be/${id}?si=x`,
    `https://m.youtube.com/shorts/${id}`, `https://www.youtube.com/live/${id}`, `https://www.youtube.com/embed/${id}`]) {
    assert.equal(videoId(url), id, url);
  }
  for (const url of ['https://evil.example/watch?v=' + id, 'https://www.youtube.com/playlist?list=PL1',
    'file:///etc/passwd', 'https://youtube.com.evil.example/watch?v=' + id, '--exec=id', 'short']) {
    assert.equal(videoId(url), undefined, url);
  }
});

test('pickTrack prefers the spoken language, then explicit requests, never translations by default', () => {
  const info = { language: 'en', subtitles: { 'de-DE': [], ja: [] },
    automatic_captions: { 'en-orig': [], en: [], 'zh-Hant': [], de: [] } };
  assert.deepEqual(pickTrack(info), { lang: 'en-orig', source: 'auto' });
  assert.deepEqual(pickTrack({ ...info, subtitles: { 'en-US': [] } }), { lang: 'en-US', source: 'manual' });
  assert.deepEqual(pickTrack(info, 'de'), { lang: 'de-DE', source: 'manual' });
  assert.deepEqual(pickTrack(info, 'zh-Hant'), { lang: 'zh-Hant', source: 'auto' });
  assert.equal(pickTrack(info, 'ko'), undefined);
  assert.deepEqual(pickTrack({ language: null, subtitles: { ja: [] } }), { lang: 'ja', source: 'manual' });
  assert.equal(pickTrack({ language: null, automatic_captions: { fr: [] } }), undefined);
});

test('vttToText removes cue markup and rolling duplicates and groups paragraphs', () => {
  const vtt = `WEBVTT
Kind: captions

00:00:01.000 --> 00:00:03.000 align:start position:0%

We're<00:00:01.500><c> no</c> strangers &amp; friends

00:00:03.000 --> 00:00:03.010
We're no strangers & friends


00:00:20.000 --> 00:00:22.000
second line

01:00:35.000 --> 01:00:37.000
<v Speaker>late</v>
`;
  assert.equal(vttToText(vtt), "[00:00:01] We're no strangers & friends second line\n[01:00:35] late");
  assert.equal(clock(3725.9), '01:02:05');
});
