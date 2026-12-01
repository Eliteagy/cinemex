// Image tools (electron/imagetools.cjs): prompts and inputs are checked before Codex runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { promptFor, runTool } = require('../electron/imagetools.cjs');

test('each AI tool has its prompt; empty text and titles are refused', () => {
  assert.match(promptFor('fundo', {}), /#00FF00/);
  assert.match(promptFor('luz', { light: 'noite' }), /blue hour/);
  assert.match(promptFor('capa', { title: 'T3 em Setúbal', ratio: '9:16' }), /"T3 em Setúbal"/);
  assert.throws(() => promptFor('editar', { text: '  ' }));
  assert.throws(() => promptFor('capa', {}));
  assert.throws(() => promptFor('nope', {}));
});

test('a missing picture is refused before anything runs', async () => {
  await assert.rejects(() => runTool('animar', 'C:/nao/existe.png', '.'));
});
