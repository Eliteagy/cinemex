// Sound page: mix settings (src/lib/audiofx.js) and the measured result through ffmpeg (electron/audiomix.cjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { audibleTracks, cleanMaster, cleanMix, gainAt, gainExpr, masterFilters, trackFilters } from '../src/lib/audiofx.js';

const require = createRequire(import.meta.url);
const { measureMix, buildAudioMix } = require('../electron/audiomix.cjs');
const { FFMPEG } = require('../electron/bin.cjs');

test('a mix is clamped and filled with neutral values', () => {
  const m = cleanMix({ gain: 99, pan: -5, eq: { on: true, bands: [{ type: 'bad', f: 1e9, g: 40 }] }, comp: { on: 1, ratio: 0 } });
  assert.equal(m.gain, 12);
  assert.equal(m.pan, -1);
  assert.equal(m.eq.bands[0].type, 'lowshelf');
  assert.equal(m.eq.bands[0].f, 20000);
  assert.equal(m.eq.bands[0].g, 18);
  assert.equal(m.comp.ratio, 1);
  assert.equal(m.eq.bands.length, 4);
  assert.deepEqual(cleanMaster(null), { gain: 0, limiter: true, ceiling: -1 });
});

test('neutral track: only the stereo format, no effects', () => {
  assert.deepEqual(trackFilters(undefined), ['aformat=channel_layouts=stereo']);
});

test('effects come out in a fixed order with numbers only (no text from the project)', () => {
  const f = trackFilters({ gain: -3, pan: 0.5, hp: 80, voice: { on: true }, denoise: { on: true, amount: 1 }, eq: { on: true, bands: [{ type: 'lowshelf', f: 100, g: 3 }, { type: 'peaking', f: 400, g: -2, q: 2 }] }, deess: { on: true }, comp: { on: true }, reverb: { on: true }, gate: { on: true } });
  const names = f.map((x) => x.split('=')[0]);
  assert.deepEqual(names, ['aformat', 'highpass', 'lowpass', 'afftdn', 'highpass', 'afftdn', 'agate', 'lowshelf', 'equalizer', 'deesser', 'acompressor', 'aecho', 'pan', 'volume']);
  assert.ok(f.every((x) => /^[a-z]+=[\w.=:|*-]+$/.test(x)), f.join(' '));
});

test('gain line: linear between keys in dB, flat outside', () => {
  const k = [{ t: 2, db: -12 }, { t: 0, db: 0 }];
  assert.equal(gainAt(k, -1), 0);
  assert.equal(gainAt(k, 1), -6);
  assert.equal(gainAt(k, 5), -12);
  assert.equal(gainExpr([]), null);
  assert.match(gainExpr(k), /^pow\(10,/);
});

test('solo and mute decide which tracks sound', () => {
  const t = [{ id: 'a' }, { id: 'b', muted: true }, { id: 'c', mix: { solo: true } }];
  assert.deepEqual([...audibleTracks(t)], ['c']);
  assert.deepEqual([...audibleTracks(t.slice(0, 2))], ['a']);
});

test('master: loudness then limiter at the ceiling', () => {
  assert.deepEqual(masterFilters({}, true).map((x) => x.split('=')[0]), ['loudnorm', 'aresample', 'alimiter']);
  assert.deepEqual(masterFilters({ limiter: false }, false), []);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-som-'));
const tone = path.join(dir, 'tone.wav');
execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:d=6', '-af', 'volume=0.25', '-ac', '2', tone]);
const proj = (mix, extra = {}) => ({
  media: [{ id: 'm', kind: 'audio', path: tone, hasAudio: true, duration: 6 }],
  tracks: [{ id: 'a1', kind: 'audio', name: 'Voz', mix, clips: [{ id: 'c', mediaId: 'm', start: 0, in: 0, out: 6, ...extra }] }],
  master: { limiter: false },
});

test('measured: track fader -6 dB lowers the mix by 6 LU', async () => {
  const a = await measureMix(proj(undefined), dir);
  const b = await measureMix(proj({ gain: -6 }), dir);
  assert.ok(Math.abs(b.lufs - a.lufs + 6) < 0.3, `${a.lufs} -> ${b.lufs}`);
});

test('measured: a gain line at -12 dB for the whole clip lowers it by 12 LU', async () => {
  const a = await measureMix(proj(undefined), dir);
  const b = await measureMix(proj(undefined, { gainKeys: [{ t: 0, db: -12 }] }), dir);
  assert.ok(Math.abs(b.lufs - a.lufs + 12) < 0.3, `${a.lufs} -> ${b.lufs}`);
});

test('measured: master normalize lands at -14 LUFS', async () => {
  const p = proj(undefined);
  p.audio = { normalize: true };
  p.master = { limiter: true, ceiling: -1 };
  const r = await measureMix(p, dir);
  assert.ok(Math.abs(r.lufs + 14) < 1, `${r.lufs}`);
  assert.ok(r.truePeak <= -0.5, `${r.truePeak}`);
});

test('a muted track gives silence; a range starts at its own zero', () => {
  const p = proj(undefined);
  p.tracks[0].muted = true;
  assert.match(buildAudioMix(p).graph, /anullsrc/);
  const r = buildAudioMix(proj(undefined), { from: 2, to: 4 });
  assert.match(r.graph, /atrim=start=2/);
  assert.equal(r.len, 2);
});
