// Brand kits (electron/brands.cjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { cleanKit, createBrandStore } = require('../electron/brands.cjs');

test('kits keep valid colours, a clean font and image logos only', () => {
  const k = cleanKit({ name: ' Vitor ', primary: '#1a2b3c', secondary: 'red', font: 'Inter<script>', logo: 'C:/x/logo.exe' });
  assert.equal(k.name, 'Vitor');
  assert.equal(k.primary, '#1A2B3C');
  assert.equal(k.secondary, '#0B0B0D');
  assert.equal(k.font, 'Interscript');
  assert.equal(k.logo, '');
  assert.equal(cleanKit({}), null);
});

test('the store saves, lists and deletes kits', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'brand-')), 'b.json');
  const s = createBrandStore(file);
  const a = s.save(null, { name: 'Casas d’Alma', primary: '#112233' });
  const b = s.save(null, { name: 'Casas d’Alma' });
  assert.notEqual(a.id, b.id);
  assert.equal(Object.keys(s.list()).length, 2);
  s.delete(a.id);
  assert.equal(Object.keys(s.list()).length, 1);
});
