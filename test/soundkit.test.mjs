// SFX Kit listing (electron/sfx.cjs listKit) and earshot summary (electron/earshot.cjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { listKit } = require('../electron/sfx.cjs');
const { summarise } = require('../electron/earshot.cjs');

test('listKit reads sounds.json, keeps sync points and refuses paths outside the kit', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  fs.mkdirSync(path.join(dir, 'sounds'));
  fs.writeFileSync(path.join(dir, 'sounds', 'a.wav'), 'x');
  fs.writeFileSync(path.join(dir, 'sounds.json'), JSON.stringify({ sounds: [
    { id: 'a', name: 'A', file: 'sounds/a.wav', duration: 0.5, category: 'pops', sync: { at: 0.1 }, use_for: ['x'] },
    { id: 'b', file: '../../evil.wav' },
    { id: 'c', file: 'sounds/missing.wav' },
  ] }));
  const l = listKit(dir);
  assert.equal(l.length, 1);
  assert.equal(l[0].id, 'kit:a');
  assert.equal(l[0].syncAt, 0.1);
  assert.deepEqual(listKit(path.join(dir, 'nope')), []);
});

test('earshot summary keeps verdict, actions and metrics', () => {
  const s = summarise({ verdict: 'close', score: 0.87, duration: 28, actions: [{ weight: 'major', metric: 'hit_rate', action: 'too many hits' }], tips: ['t'], metrics: [{ metric: 'lufs_i', label: 'integrated loudness', value: -14, unit: 'LUFS', status: 'ok', range: [-16, -9] }] });
  assert.equal(s.verdict, 'close');
  assert.equal(s.actions[0].text, 'too many hits');
  assert.equal(s.metrics[0].value, -14);
});
