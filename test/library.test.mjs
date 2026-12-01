// Biblioteca (electron/library.cjs): made videos and projects, folder scan, posters, progress, forget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createLibrary } = require('../electron/library.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-lib-'));
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64');

test('records exports and projects, scans folders, drops missing files', () => {
  const d = tmp();
  const shorts = path.join(d, 'Shorts', 'Casa');
  fs.mkdirSync(shorts, { recursive: true });
  fs.writeFileSync(path.join(shorts, 'clip_01.mp4'), 'x');
  fs.writeFileSync(path.join(shorts, 'notes.md'), 'x');
  const exp = path.join(d, 'final.mp4');
  const proj = path.join(d, 'casa.ecproj');
  fs.writeFileSync(exp, 'x');
  fs.writeFileSync(proj, '{}');
  const lib = createLibrary({ file: path.join(d, 'db', 'biblioteca.json'), thumbDir: path.join(d, 'thumbs'), folders: [{ dir: path.join(d, 'Shorts'), kind: 'short' }, { dir: path.join(d, 'nope'), kind: 'ia' }] });
  lib.add(exp, 'export', { project: 'Casa' });
  lib.add(proj, 'project', { name: 'Casa T3' });
  const l = lib.list();
  assert.deepEqual(l.map((x) => x.kind).sort(), ['export', 'project', 'short']);
  assert.equal(l.find((x) => x.kind === 'project').name, 'Casa T3');
  // A project saved again stays a project; the list survives a restart (JSON file).
  lib.add(proj, 'export');
  const again = createLibrary({ file: path.join(d, 'db', 'biblioteca.json'), thumbDir: path.join(d, 'thumbs') });
  assert.equal(again.list().find((x) => x.path === path.resolve(proj)).kind, 'project');
  fs.unlinkSync(exp);
  assert.equal(again.list().some((x) => x.kind === 'export'), false);
});

test('progress: kept mid-way, cleared at the start and at the end', () => {
  const d = tmp();
  const f = path.join(d, 'v.mp4');
  fs.writeFileSync(f, 'x');
  const lib = createLibrary({ file: path.join(d, 'b.json'), thumbDir: path.join(d, 't') });
  lib.add(f, 'export');
  lib.progress(f, 42.34, 100);
  assert.equal(lib.list()[0].progress, 42.3);
  lib.progress(f, 99, 100);
  assert.equal(lib.list()[0].progress, 0);
  lib.progress(path.join(d, 'unknown.mp4'), 10); // not listed: ignored
});

test('forget hides a scanned file for good; posters are made once', async () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'IA'));
  const f = path.join(d, 'IA', 'a.mp4');
  fs.writeFileSync(f, 'x');
  let frames = 0;
  const lib = createLibrary({
    file: path.join(d, 'b.json'),
    thumbDir: path.join(d, 't'),
    folders: [{ dir: path.join(d, 'IA'), kind: 'ia' }],
    probe: async () => ({ duration: 12, width: 1080, height: 1920 }),
    frame: async () => (frames++, JPEG),
  });
  assert.equal(lib.list().length, 1);
  const t = await lib.thumb(f);
  assert.ok(fs.existsSync(t));
  await lib.thumb(f);
  assert.equal(frames, 1);
  const it = lib.list()[0];
  assert.equal(it.thumb, t);
  assert.equal(it.height, 1920);
  assert.equal(await lib.thumb(path.join(d, 'other.mp4')), null);
  lib.forget(f);
  assert.equal(lib.list().length, 0);
  lib.add(f, 'ia'); // made again: back on the list
  assert.equal(lib.list().length, 1);
});
