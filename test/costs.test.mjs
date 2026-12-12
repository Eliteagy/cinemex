// Cost control (electron/costs.cjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createCosts, estimate, decide, DEFAULT_PRICES } = require('../electron/costs.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cinemex-costs-'));

test('estimate: video per second, voice per 1000 chars, music per minute', () => {
  assert.equal(estimate(DEFAULT_PRICES, 'video', { model: 'kwaivgi/kling-v2.5-turbo-pro', seconds: 10 }).usd, 0.7);
  assert.equal(estimate(DEFAULT_PRICES, 'tts', { chars: 2000 }).usd, 0.6);
  assert.equal(estimate(DEFAULT_PRICES, 'music', { seconds: 60 }).usd, 0.8);
  assert.equal(estimate(DEFAULT_PRICES, 'video', { model: 'x/y', seconds: 5 }).usd, null);
});

test('decide: observar never asks; avisar asks over action or budget; limite blocks over budget', () => {
  assert.equal(decide({ mode: 'observar', perAction: 0.5, budget: 1 }, 5, 0).needsConfirm, false);
  const w = decide({ mode: 'avisar', perAction: 0.5, budget: 10 }, 0.7, 0);
  assert.equal(w.needsConfirm, true);
  assert.equal(w.blocked, false);
  assert.match(w.reason, /limite por ação/);
  assert.equal(decide({ mode: 'avisar', perAction: 0.5, budget: 10 }, 0.3, 9.9).needsConfirm, true);
  assert.equal(decide({ mode: 'avisar', perAction: 0.5, budget: 10 }, 0.3, 1).needsConfirm, false);
  const b = decide({ mode: 'limite', perAction: 0.5, budget: 10 }, 0.3, 9.9);
  assert.equal(b.blocked, true);
});

test('gate + record: ledger per project, cached calls are not recorded', () => {
  const c = createCosts({ dir: tmp() });
  c.setProject('Casa Cascais');
  assert.throws(() => c.gate(0.7, {}, { canConfirm: true }), /Confirma o custo/);
  assert.equal(c.gate(0.7, {}, { canConfirm: true, confirmed: true }).needsConfirm, true);
  assert.match(c.gate(0.7, {}, { canConfirm: false }).warn, /limite por ação/);
  c.record({ usd: 0.7, service: 'replicate', model: 'kling' });
  c.record({ usd: 0, service: 'replicate' });
  c.setProject('Outro');
  c.record({ usd: 0.2, service: 'elevenlabs', model: 'tts' });
  const s = c.summary();
  assert.equal(s.total, 0.9);
  assert.equal(s.project, 0.2);
  assert.equal(s.byProject['Casa Cascais'], 0.7);
  assert.equal(s.recent.length, 2);
});

test('limite mode blocks a call that passes the project budget', () => {
  const c = createCosts({ dir: tmp() });
  c.setConfig({ mode: 'limite', budget: 1 });
  c.record({ usd: 0.9, service: 'replicate' });
  assert.throws(() => c.gate(0.2, {}, { canConfirm: true, confirmed: true }), /Bloqueado/);
  assert.equal(c.setConfig({ mode: 'nada', perAction: -3 }).mode, 'limite');
});

test('edited prices override the defaults, unknown models still have defaults', () => {
  const c = createCosts({ dir: tmp() });
  c.setPrices({ replicate: { 'bytedance/seedance-1-lite': { perSecond: 0.02 } } });
  assert.equal(c.estimate('video', { model: 'bytedance/seedance-1-lite', seconds: 5 }).usd, 0.1);
  assert.equal(c.estimate('video', { model: 'google/veo-3.1-fast', seconds: 4 }).usd, 0.6);
});
