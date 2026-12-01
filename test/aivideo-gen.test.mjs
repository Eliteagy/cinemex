// Vídeo IA (electron/aivideo-gen.cjs): plan parsing, inputs fitted to the model schema, the paid
// gate, Replicate create -> poll -> download, cache (no second payment) and the free stock path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createAiVideo, parsePlan, inputFor, outputUrl, planPrompt } = require('../electron/aivideo-gen.cjs');

const KEY = 'r8_' + 'a'.repeat(37);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-aiv-'));
const plan = { title: 'Casa', ratio: '9:16', shots: [{ prompt: 'villa at sunset', duration: 5, voice: 'Olá', stock: 'villa' }, { prompt: 'pool aerial', duration: 10, voice: '', stock: 'pool' }] };

test('parsePlan cleans the model JSON', () => {
  const p = parsePlan({ title: 'X', shots: [{ prompt: 'a', duration: 9 }, { prompt: '' }, ...Array(8).fill({ prompt: 'b', duration: 3 })] });
  assert.equal(p.shots.length, 6);
  assert.equal(p.shots[0].duration, 10);
  assert.equal(p.shots[1].duration, 5);
  assert.throws(() => parsePlan({ shots: [] }), /não devolveu planos/);
  assert.match(planPrompt('casa', { shots: 9 }), /Divide o vídeo em 6 planos/);
});

test('inputFor only sends fields the model has, fitted to its values', () => {
  const props = { prompt: { type: 'string' }, duration: { type: 'integer', enum: [4, 6, 8] }, aspect_ratio: { enum: ['16:9', '9:16'] }, resolution: { enum: ['720p', '1080p'] }, generate_audio: { type: 'boolean' } };
  assert.deepEqual(inputFor(props, { prompt: 'p', duration: 10 }, '9:16'), { prompt: 'p', duration: 8, aspect_ratio: '9:16', resolution: '720p', generate_audio: false });
  assert.deepEqual(inputFor({ prompt: {}, duration: { type: 'integer', minimum: 1, maximum: 6 }, aspect_ratio: { enum: ['16:9'] } }, { prompt: 'p', duration: 10 }, '9:16'), { prompt: 'p', duration: 6 });
  assert.throws(() => inputFor({ image: {} }, { prompt: 'p', duration: 5 }, '9:16'), /texto/);
  assert.equal(outputUrl(['x', 'https://a/b.mp4']), 'https://a/b.mp4');
  assert.equal(outputUrl({ video: 'https://a/c.mp4' }), 'https://a/c.mp4');
});

test('paid models need a key and confirm: true; the key must look like a Replicate token', async () => {
  const d = tmp();
  const ai = createAiVideo({ keyFile: path.join(d, 'k'), outRoot: d, env: {}, fetchFn: async () => assert.fail('no network') });
  await assert.rejects(ai.generate(plan, { model: 'google/veo-3.1-fast', confirm: true }), /Falta a chave/);
  assert.throws(() => ai.setKey('abc'), /r8_/);
  ai.setKey(KEY);
  assert.equal(ai.hasKey(), true);
  await assert.rejects(ai.generate(plan, { model: 'google/veo-3.1-fast' }), /confirma/);
  await assert.rejects(ai.generate(plan, { model: 'evil/model', confirm: true }), /desconhecido/);
  ai.setKey('');
  assert.equal(ai.hasKey(), false);
});

test('Replicate: schema -> create -> poll -> download, then the cache pays nothing twice', async () => {
  const d = tmp();
  const calls = [];
  const fetchFn = async (u, init = {}) => {
    const url = String(u);
    calls.push(`${init.method || 'GET'} ${url}`);
    if (url.endsWith('/models/google/veo-3.1-fast')) return { ok: true, status: 200, json: async () => ({ latest_version: { openapi_schema: { components: { schemas: { Input: { properties: { prompt: {}, duration: { enum: [4, 6, 8] }, aspect_ratio: { enum: ['9:16', '16:9'] } } } } } } } }) };
    if (url.endsWith('/predictions') && init.method === 'POST') {
      const body = JSON.parse(init.body);
      assert.equal(init.headers.Authorization, `Bearer ${KEY}`);
      assert.equal(body.input.aspect_ratio, '9:16');
      return { ok: true, status: 201, json: async () => ({ id: 'p1', status: 'starting', urls: { get: 'https://api.replicate.com/v1/predictions/p1' } }) };
    }
    if (url.endsWith('/predictions/p1')) return { ok: true, status: 200, json: async () => ({ id: 'p1', status: 'succeeded', output: 'https://out/v.mp4' }) };
    if (url === 'https://out/v.mp4') return { ok: true, status: 200, arrayBuffer: async () => Buffer.from('mp4data') };
    throw new Error('unexpected ' + url);
  };
  const ai = createAiVideo({ keyFile: path.join(d, 'k'), outRoot: d, env: { REPLICATE_API_TOKEN: KEY }, fetchFn, pollMs: 1 });
  const states = [];
  const r = await ai.generate(plan, { model: 'google/veo-3.1-fast', confirm: true, onProgress: (p) => states.push(p.state) });
  assert.equal(r.shots.filter((s) => s.path).length, 2);
  assert.ok(fs.existsSync(r.shots[0].path));
  assert.ok(states.includes('done'));
  const created = calls.filter((c) => c.startsWith('POST')).length;
  const r2 = await ai.generate(plan, { model: 'google/veo-3.1-fast', confirm: true });
  assert.equal(calls.filter((c) => c.startsWith('POST')).length, created); // cached: no new prediction
  assert.equal(r2.shots[0].cached, true);
});

test('failures are per shot and in Portuguese; stock is free and needs no confirm', async () => {
  const d = tmp();
  const fetchFn = async (u) => (String(u).includes('/models/') && !String(u).endsWith('predictions') ? { ok: true, json: async () => ({ latest_version: { openapi_schema: { components: { schemas: { Input: { properties: { prompt: {} } } } } } } }) } : { ok: false, status: 402, json: async () => ({}) });
  const ai = createAiVideo({ keyFile: path.join(d, 'k'), outRoot: d, env: { REPLICATE_API_TOKEN: KEY }, fetchFn, pollMs: 1, stock: async (q) => (q === 'villa' ? { path: path.join(d, 's.mp4') } : null) });
  const r = await ai.generate(plan, { model: 'bytedance/seedance-1-lite', confirm: true });
  assert.match(r.shots[0].error, /Sem crédito/);
  const s = await ai.generate(plan, { model: 'stock' });
  assert.equal(s.shots[0].path, path.join(d, 's.mp4'));
  assert.match(s.shots[1].error, /stock/);
});
