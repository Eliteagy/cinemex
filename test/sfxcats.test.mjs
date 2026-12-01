// Sound-effect library categories (src/lib/sfxcats.js) and the earshot bank read like the SFX Kit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { EARSHOT_CATS, SFX_CATS, sfxCategory, sfxPack } from '../src/lib/sfxcats.js';

const require = createRequire(import.meta.url);
const { listKit } = require('../electron/sfx.cjs');

// The 43 families of earshot's bank (forge_v2r6+forge04r1+fit1+pluck1), "fit" handled by its cue kind.
const EARSHOT = 'fit glitch whoosh_big notify riser swish whoosh_fast downlifter impact mallet pro_glitch pro_pop pro_typing_key pro_typing_run pro_whoosh_big shimmer typing_key ui_pop click cut_hit drip hover_tick knock logo_sting pop pro_click pro_hover_tick pro_impact pro_logo_sting pro_notify pro_pop_in pro_riser pro_shimmer pro_sub_drop pro_tap pro_zip reverse_swell shutter sub_drop swipe tap toggle pluck'.split(' ');

test('every earshot family lands in a library category', () => {
  assert.equal(EARSHOT.length, 43);
  for (const c of EARSHOT.filter((x) => x !== 'fit')) {
    assert.ok(EARSHOT_CATS[c], c);
    assert.ok(SFX_CATS[EARSHOT_CATS[c]], `${c} -> ${EARSHOT_CATS[c]}`);
  }
});

test('category of each source', () => {
  assert.equal(sfxCategory({ id: 'whoosh' }), 'cinemex');
  assert.equal(sfxCategory({ id: 'kit:whoosh-fast-soft', category: 'whooshes' }), 'whooshes');
  assert.equal(sfxCategory({ id: 'kit:earshot-whoosh_big-1', category: 'whoosh_big' }), 'whooshes');
  assert.equal(sfxCategory({ id: 'kit:earshot-fit-key-thock', category: 'fit', tags: ['earshot', 'key'] }), 'keyboard');
  assert.equal(sfxCategory({ id: 'kit:earshot-fit-x', category: 'fit', tags: ['earshot', 'whoosh.short'] }), 'whooshes');
  assert.equal(sfxCategory({ id: 'kit:earshot-fit-y', category: 'fit', tags: ['earshot'] }), 'foley');
  assert.equal(sfxCategory({ category: 'unknown-thing' }), 'cinemex');
  assert.equal(sfxPack({ id: 'kit:earshot-a' }), 'earshot');
  assert.equal(sfxPack({ id: 'kit:a' }), 'SFX Kit');
  assert.equal(sfxPack({ id: 'pop' }), 'Cinemex');
});

test('listKit reads an earshot sounds.json (made by tools/earshot-bank.py) with its sync point', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-earshot-'));
  fs.mkdirSync(path.join(dir, 'sounds', 'impact'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'sounds', 'impact', 'impact_1.wav'), 'x');
  fs.writeFileSync(
    path.join(dir, 'sounds.json'),
    JSON.stringify({
      sounds: [
        { id: 'earshot-impact-1', name: 'Impact 1', file: 'sounds/impact/impact_1.wav', category: 'impact', duration: 0.6, description: 'a hit', tags: ['earshot', 'impact'], sync: { at: 0.012 } },
        { id: 'earshot-missing', name: 'Gone', file: 'sounds/impact/gone.wav', category: 'impact' },
        { id: 'earshot-escape', name: 'Out', file: '../../evil.wav', category: 'impact' },
      ],
    }),
  );
  const list = listKit(dir);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'kit:earshot-impact-1');
  assert.equal(list[0].syncAt, 0.012);
  assert.equal(sfxCategory(list[0]), 'impacts');
  assert.equal(sfxPack(list[0]), 'earshot');
});
