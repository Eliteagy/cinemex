// "Gerar com IA" of the Motion page (electron/motiongen.cjs): answer validation and the 3-provider run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { validateMotion, generateMotions, motionPrompt } = require('../electron/motiongen.cjs');

const ids = ['contador', 'titulo'];

test('a template answer keeps known templates only and drops code', () => {
  assert.deepEqual(validateMotion({ tpl: 'contador', dur: 2, props: { value: 5, code: 'x' } }, ids).props, { value: 5 });
  assert.equal(validateMotion({ tpl: 'nope' }, ids), null);
  assert.equal(validateMotion(null, ids), null);
});

test('a custom answer needs code and clamps the length', () => {
  assert.equal(validateMotion({ tpl: 'custom', props: {} }, ids), null);
  const m = validateMotion({ tpl: 'custom', dur: 99, code: 'function Motion(p){return null}' }, ids);
  assert.equal(m.dur, 10);
  assert.match(m.props.code, /function Motion/);
});

test('options[0] is accepted too', () => {
  assert.equal(validateMotion({ options: [{ tpl: 'titulo' }] }, ids).tpl, 'titulo');
});

test('all providers answer; one failure does not stop the others', async () => {
  const ask = { claude: async () => ({ tpl: 'titulo' }), gemini: async () => { throw new Error('off'); }, gpt: async () => ({ tpl: 'custom', code: 'function Motion(){return null}' }) };
  const seen = [];
  const r = await generateMotions('título', { catalogue: [{ id: 'titulo' }], ask, onResult: (e) => seen.push(e.provider) });
  assert.equal(r.length, 3);
  assert.deepEqual(r.map((x) => x.ok), [true, false, true]);
  assert.equal(seen.length, 3);
});

test('the prompt forbids escaping the sandbox', () => {
  assert.match(motionPrompt('x'), /Proibido: window, document/);
});
