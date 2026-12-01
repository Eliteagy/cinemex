// Online music (electron/musiconline.cjs): Openverse search with commercial + editable licences
// only, downloads into Música\Cinemex\Online\<mood> with credits, and the library reading them back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createMusicOnline, toTrack, fileName } = require('../electron/musiconline.cjs');
const { createMusic } = require('../electron/music.cjs');
const { wav } = require('../electron/sfx.cjs');

const row = (o = {}) => ({
  id: 'abc-1',
  title: 'Piano Dawn',
  creator: 'Ana Silva',
  license: 'by',
  license_version: '4.0',
  license_url: 'https://creativecommons.org/licenses/by/4.0/',
  url: 'https://prod-1.storage.jamendo.com/x.mp3',
  foreign_landing_url: 'https://www.jamendo.com/track/1',
  filetype: 'mp3',
  duration: 134000,
  source: 'jamendo',
  tags: [{ name: 'piano' }, { name: 'calm' }],
  ...o,
});

test('toTrack keeps only CC0, PD, CC BY, CC BY-SA with an https file', () => {
  const t = toTrack(row());
  assert.equal(t.licenseLabel, 'CC BY 4.0');
  assert.equal(t.duration, 134);
  assert.equal(t.mood, 'calma');
  assert.match(t.credit, /"Piano Dawn" por Ana Silva \(CC BY 4\.0, https:\/\/www\.jamendo\.com\/track\/1\)/);
  assert.equal(toTrack(row({ license: 'cc0' })).credit, '');
  assert.equal(toTrack(row({ license: 'cc0' })).licenseLabel.startsWith('CC0'), true);
  for (const bad of ['by-nc', 'by-nd', 'by-nc-sa', 'by-nc-nd', 'sampling+'] ) assert.equal(toTrack(row({ license: bad })), null, bad);
  assert.equal(toTrack(row({ url: 'http://x/y.mp3' })), null);
  assert.equal(toTrack(null), null);
});

test('fileName is safe for Windows', () => {
  assert.equal(fileName({ id: 'x', title: 'A/B: "C"?', creator: 'D*E', ext: 'mp3' }), 'AB C - DE.mp3');
  assert.equal(fileName({ id: 'x', title: '...', creator: '', ext: 'ogg' }), 'x.ogg');
});

test('search asks Openverse for music with the allowed licences and drops the rest', async () => {
  let asked;
  const fetchFn = async (u) => {
    asked = new URL(String(u));
    return { ok: true, json: async () => ({ result_count: 2, results: [row(), row({ id: 'nc', license: 'by-nc' })] }) };
  };
  const m = createMusicOnline({ folder: os.tmpdir(), fetchFn });
  const r = await m.search('', { mood: 'forte' });
  assert.equal(asked.searchParams.get('category'), 'music');
  assert.equal(asked.searchParams.get('license'), 'cc0,pdm,by,by-sa');
  assert.equal(asked.searchParams.get('page_size'), '20'); // above 20 Openverse answers 401 without a key
  assert.match(asked.searchParams.get('q'), /epic/);
  assert.deepEqual(r.tracks.map((t) => t.id), ['abc-1']);
  assert.equal(r.tracks[0].mood, 'forte');
});

test('search failures say so in Portuguese', async () => {
  const m = createMusicOnline({ folder: os.tmpdir(), fetchFn: async () => ({ ok: false, status: 503 }) });
  await assert.rejects(m.search('x'), /Openverse respondeu 503/);
  const m2 = createMusicOnline({ folder: os.tmpdir(), fetchFn: async () => { throw new Error('ENOTFOUND'); } });
  await assert.rejects(m2.search('x'), /Openverse não respondeu/);
});

test('download writes the file and its credit, and the library lists it with the credit', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-mo-'));
  const bytes = wav(Array.from({ length: 48000 }, (_, i) => Math.sin(i / 20) * 0.3));
  const fetchFn = async (u) =>
    String(u).startsWith('https://api.openverse.org')
      ? { ok: true, json: async () => ({ results: [row()] }) }
      : { ok: true, headers: { get: () => String(bytes.length) }, arrayBuffer: async () => bytes };
  const m = createMusicOnline({ folder, fetchFn });
  await assert.rejects(m.download('nope'), /Faixa desconhecida/);
  await m.search('piano');
  const d = await m.download('abc-1');
  assert.equal(d.mood, 'calma');
  assert.ok(fs.existsSync(d.path));
  assert.equal(path.relative(folder, d.path).split(path.sep).slice(0, 2).join('/'), 'Online/calma');
  const credits = JSON.parse(fs.readFileSync(path.join(folder, 'Online', 'creditos.json'), 'utf8'));
  assert.equal(Object.values(credits)[0].creator, 'Ana Silva');
  // Downloading again keeps one file.
  await m.download('abc-1');
  assert.equal(fs.readdirSync(path.join(folder, 'Online', 'calma')).length, 1);

  // SFX packs in the same folder are not music.
  fs.mkdirSync(path.join(folder, 'SFX', 'x'), { recursive: true });
  fs.copyFileSync(d.path, path.join(folder, 'SFX', 'x', 'whoosh.mp3'));
  const lib = await createMusic({ folder, cacheDir: path.join(folder, '.cache') }).library();
  const mine = lib.filter((t) => t.source === 'pasta');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].title, 'Piano Dawn');
  assert.equal(mine[0].mood, 'calma');
  assert.match(mine[0].credit, /Ana Silva/);
});

test('download refuses files that are too big or empty', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-mo-'));
  let body = Buffer.alloc(10);
  let len = '10';
  const fetchFn = async (u) =>
    String(u).startsWith('https://api.openverse.org') ? { ok: true, json: async () => ({ results: [row()] }) } : { ok: true, headers: { get: () => len }, arrayBuffer: async () => body };
  const m = createMusicOnline({ folder, fetchFn });
  await m.search('x');
  await assert.rejects(m.download('abc-1'), /vazio/);
  len = String(80 * 1024 * 1024);
  await assert.rejects(m.download('abc-1'), /grande demais/);
});
