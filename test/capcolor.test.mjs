// Caption colours per word and gradients (src/lib/capcolor.js) and their ASS output (electron/render.cjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { BANDS, bandColour, cleanColors, mix, verticalWords, wordPaint } from '../src/lib/capcolor.js';
import { cleanOverride } from '../src/lib/capstyle.js';

const require = createRequire(import.meta.url);
const { buildAss } = require('../electron/render.cjs');

test('clean: bad colours, indices and directions are dropped', () => {
  assert.deepEqual(cleanColors({ wordColors: { 0: '#ff0000', x: '#00ff00', 2: 'red' }, gradient: { from: '#000000', to: 'nope' } }), { wordColors: { 0: '#FF0000' } });
  assert.deepEqual(cleanColors({ gradient: { from: '#000000', to: '#ffffff', dir: 'diag', words: [3, 1, 1, -2] } }).gradient, { from: '#000000', to: '#FFFFFF', dir: 'h', words: [1, 3] });
  assert.equal(cleanOverride({ wordColors: { 1: '#abcdef' } }).wordColors[1], '#ABCDEF', 'kept by the override cleaner');
});

test('mix is linear per channel', () => {
  assert.equal(mix('#000000', '#FFFFFF', 0.5), '#808080');
  assert.equal(mix('#FF0000', '#0000FF', 0), '#FF0000');
});

test('word colour and a horizontal gradient on one word', () => {
  const p = wordPaint({ wordColors: { 2: '#FFCC00' }, gradient: { from: '#FF0000', to: '#0000FF', dir: 'h', words: [0] } }, ['ola', 'a', 'casa']);
  assert.deepEqual(p[0], ['#FF0000', '#800080', '#0000FF']);
  assert.equal(p[1], null);
  assert.equal(p[2], '#FFCC00');
});

test('a horizontal gradient on the whole caption runs over all its letters', () => {
  const p = wordPaint({ gradient: { from: '#000000', to: '#FFFFFF', dir: 'h' } }, ['ab', 'c']);
  assert.deepEqual(p, [['#000000', '#808080'], ['#FFFFFF']]);
});

test('vertical gradient: words and band colours', () => {
  const o = { gradient: { from: '#FFFFFF', to: '#000000', dir: 'v', words: [1] } };
  assert.deepEqual([...verticalWords(o, 3)], [1]);
  assert.equal(bandColour(o, 0), '#FFFFFF');
  assert.equal(bandColour(o, BANDS - 1), '#000000');
});

const project = (override) => ({
  canvas: { w: 1080, h: 1920, fps: 30 },
  media: [],
  tracks: [{ id: 't', kind: 'video', name: 'L', clips: [{ id: 'c', text: 'quanto lhe custa', start: 0, in: 0, out: 2, style: 'clean', words: [{ w: 'quanto', s: 0, e: 0.4 }, { w: 'lhe', s: 0.5, e: 0.7 }, { w: 'custa', s: 0.8, e: 1.2 }], override }] }],
});
const events = (ass) => ass.split('\n').filter((l) => l.startsWith('Dialogue'));

test('ASS: one colour tag per letter for a gradient word, a solid tag for a coloured word', () => {
  const ev = events(buildAss(project({ wordColors: { 2: '#FFCC00' }, gradient: { from: '#FF0000', to: '#0000FF', dir: 'h', words: [0] } }), { files: new Set() }));
  const last = ev[ev.length - 1];
  assert.match(last, /\{\\c&H000000FF\}q\{\\c&H/);
  assert.match(last, /\{\\c&H0000CCFF\}custa\{\\c&H00FFFFFF\}/);
});

test('ASS: a vertical gradient gives one clipped, unwrapped event per band', () => {
  const plain = events(buildAss(project(undefined), { files: new Set() })).length;
  const ev = events(buildAss(project({ gradient: { from: '#FFFFFF', to: '#000000', dir: 'v' } }), { files: new Set() }));
  assert.equal(ev.length, plain * BANDS);
  assert.ok(ev.every((e) => /\\q2\\clip\(0,\d+,1080,\d+\)/.test(e)));
});
