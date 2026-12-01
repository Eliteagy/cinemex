// Voice generator (electron/tts.cjs): every request field is checked before Python or ElevenLabs see it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { cleanRequest, EDGE_VOICES } = require('../electron/tts.cjs');

test('defaults: free Edge engine, Duarte PT-PT, normal speed', () => {
  assert.deepEqual(cleanRequest({ text: ' Olá ' }), { engine: 'edge', text: 'Olá', voice: 'pt-PT-DuarteNeural', rate: 0, pitch: 0 });
});

test('unknown voices, out-of-range rate and pitch are fixed', () => {
  const r = cleanRequest({ text: 'x', voice: 'pt-PT-Duarte; rm -rf', rate: 900, pitch: -99 });
  assert.equal(r.voice, 'pt-PT-DuarteNeural');
  assert.equal(r.rate, 100);
  assert.equal(r.pitch, -20);
  assert.equal(cleanRequest({ text: 'x', engine: 'elevenlabs', voice: '../../x' }).voice.length >= 10, true);
});

test('empty text is refused; control characters go; long text is cut', () => {
  assert.throws(() => cleanRequest({ text: '   ' }), /texto/);
  assert.equal(cleanRequest({ text: 'a\u0000b' }).text, 'a b');
  assert.equal(cleanRequest({ text: 'a'.repeat(5000) }).text.length, 3000);
});

test('the voice list has the PT-PT voices first', () => {
  assert.deepEqual(EDGE_VOICES.slice(0, 2).map((v) => v.id), ['pt-PT-DuarteNeural', 'pt-PT-RaquelNeural']);
});

test('Piper: local engine, unknown voices fall back to the PT-PT voice', () => {
  const r = cleanRequest({ text: 'x', engine: 'piper', voice: '../../evil' });
  assert.equal(r.engine, 'piper');
  assert.equal(r.voice, 'pt_PT-tugão-medium');
});
