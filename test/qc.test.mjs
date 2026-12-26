// Post-render review (electron/qc.cjs): parsers, verdict, and a real file made with ffmpeg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createQc, parseEbur, parseBlack, parseSilence, judge } = require('../electron/qc.cjs');
const { FFMPEG, FFPROBE } = require('../electron/bin.cjs');

test('parsers read ffmpeg output', () => {
  const eb = '[Parsed_ebur128_1] Summary:\n\n  Integrated loudness:\n    I:         -14.3 LUFS\n  True peak:\n    Peak:       -1.2 dBFS';
  assert.deepEqual(parseEbur(eb), { lufs: -14.3, peak: -1.2 });
  assert.deepEqual(parseBlack('[blackdetect] black_start:2.5 black_end:3.5 black_duration:1'), [{ start: 2.5, end: 3.5, d: 1 }]);
  assert.deepEqual(parseSilence('silence_start: 4\nsilence_end: 7 | silence_duration: 3\nsilence_start: 9', 12), [
    { start: 4, end: 7, d: 3 },
    { start: 9, end: 12, d: 3 },
  ]);
});

test('judge: black in the middle and clipping are errors; quiet and missing captions are warnings', () => {
  const r = judge({ duration: 10, video: true, width: 1080, height: 1920, audio: true, black: [{ start: 4, end: 5, d: 1 }], silence: [], lufs: -22, peak: 0.4, captions: 0, speech: true });
  assert.equal(r.ok, false);
  assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.id).sort(), ['legendas', 'pico', 'preto', 'volume']);
  const good = judge({ duration: 10, video: true, width: 1080, height: 1920, audio: true, black: [{ start: 0, end: 0.2, d: 0.2 }], silence: [], lufs: -14, peak: -1, captions: 12, speech: true, expectedDuration: 10.2 });
  assert.equal(good.ok, true);
  assert.equal(good.warnings, 0);
});

test('review of a real file: black gap and long silence found', { timeout: 120_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinemex-qc-test-'));
  const f = path.join(dir, 't.mp4');
  // 6 s: grey picture with a 1.5 s black gap from 2 s; tone with 3 s of silence from 3 s.
  execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=320x240:d=6:r=25', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-filter_complex', "[0:v]drawbox=enable='between(t,2,3.5)':c=black:t=fill[v];[1:a]volume=enable='between(t,3,6)':volume=0[a]", '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f]);
  const r = await createQc({ ffmpeg: FFMPEG, ffprobe: FFPROBE }).review(f, { captions: 0, speech: false });
  assert.equal(r.ok, false);
  assert.ok(r.checks.find((c) => c.id === 'preto' && !c.ok));
  assert.ok(r.checks.find((c) => c.id === 'silencio' && !c.ok));
  assert.equal(r.frames.length, 4);
  assert.equal(r.sheet, undefined);
  const s = await createQc({ ffmpeg: FFMPEG, ffprobe: FFPROBE }).review(f, { sheet: 12 });
  assert.equal(s.sheet.times.length, 12);
  assert.ok(s.sheet.times[0] > 0 && s.sheet.times.at(-1) < 6);
  assert.ok(fs.statSync(s.sheet.file).size > 1000);
});
