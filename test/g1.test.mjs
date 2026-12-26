// G1: the activation phrase, cutting speech out of the sound, choosing the engine, and the ear process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createCutter, isSleep, parseWake, spoken } from '../src/lib/g1/ear.js';
import { CLICK_TOOLS, doneLines, enginesFor, shouldMoveOn, withRecap } from '../src/lib/g1/engines.js';

const require = createRequire(import.meta.url);
const { createEar, NO_MODEL } = require('../electron/ear.cjs');
const { TOOLS } = require('../electron/mcp.cjs');

test('activation phrase: the ways Whisper writes it, and nothing else', () => {
  for (const t of ['Cinemex, ativar G1.', 'Cinemax, ativar G1', 'cinemex ativa a G1', 'Cinemex, activar G 1.', 'Cinemax ativar gê um', 'Sinemex, ativar G-1!', 'Cinemex G1', 'Cinemax, liga o G1']) assert.ok(parseWake(t).wake, t);
  for (const t of ['Ei G1', 'Cinemex é o meu editor', 'Vamos ao cinema ver um filme', 'ativar G1', 'Cinemex, ativar G12', '', null]) assert.ok(!parseWake(t).wake, String(t));
  assert.equal(parseWake('Cinemex, ativar G1, corta aqui e põe legendas.').rest, 'corta aqui e põe legendas.');
  for (const t of ['G1, desligar.', 'Desliga a G1', 'G1 dorme', 'Cinemex, desligar G1']) assert.ok(isSleep(t), t);
  for (const t of ['Desliga a música', 'G1, desliga o som do clip']) assert.ok(!isSleep(t), t);
});

test('speech cutter: one piece per phrase, silence and clicks give none', () => {
  const c = createCutter();
  const o = { pause: 0.7, max: 9 };
  const f = (a) => Float32Array.from({ length: 1024 }, (_, i) => a * Math.sin(i / 5));
  const run = (a, n) => Array.from({ length: n }, () => c.push(f(a), o).piece).filter(Boolean);
  assert.equal(run(0.001, 40).length, 0);
  assert.equal([...run(0.2, 1), ...run(0.001, 20)].length, 0, 'a click is not speech');
  const [piece, ...more] = [...run(0.2, 25), ...run(0.001, 20)];
  assert.equal(more.length, 0);
  assert.ok(piece.length / 16000 > 1.6 && piece.length / 16000 < 3.2, `${piece.length / 16000} s`);
  assert.equal(run(0.2, 300).length >= 1, true, 'endless sound is cut at the limit');
});

test('engines: auto order, skipping what is missing or just failed; a fixed choice is respected', () => {
  assert.deepEqual(enginesFor('auto'), ['claude', 'gpt', 'gemini']);
  assert.deepEqual(enginesFor('auto', { claude: false }), ['gpt', 'gemini']);
  assert.deepEqual(enginesFor('auto', {}, { claude: 1000 }, 2000), ['gpt', 'gemini', 'claude']);
  assert.deepEqual(enginesFor('auto', {}, { claude: 1000 }, 2_000_000), ['claude', 'gpt', 'gemini']);
  assert.deepEqual(enginesFor('gemini', { gemini: false }), ['gemini']);
  assert.deepEqual(enginesFor('auto', { claude: false, gpt: false, gemini: false }), ['claude']);
});

test('another engine takes over only when nothing was touched', () => {
  assert.ok(shouldMoveOn({ code: 'error', error: "You've hit your session limit", usedTools: false }));
  assert.ok(shouldMoveOn({ code: 'missing', usedTools: false }));
  assert.ok(shouldMoveOn({ code: 'auth', usedTools: false }));
  assert.ok(!shouldMoveOn({ code: 'auth', usedTools: true }));
  assert.ok(!shouldMoveOn({ code: 'cancelled', error: 'limit', usedTools: false }));
  assert.ok(!shouldMoveOn({ code: 'error', error: 'clip não existe', usedTools: false }));
  assert.ok(!shouldMoveOn({ code: 'error', error: 'Usage: codex exec resume', usedTools: false }), 'a wrong flag is a bug, not a limit');
  assert.match(withRecap('agora sobe a música', [{ role: 'user', text: 'corta aqui' }, { role: 'assistant', text: 'Cortei.' }]), /Gui: corta aqui\nG1: Cortei\.[\s\S]*agora sobe a música$/);
});

test('tools that need a click exist, and cover every export, save and open', () => {
  const names = TOOLS.map((t) => t.name);
  for (const t of Object.keys(CLICK_TOOLS)) assert.ok(names.includes(t), t);
  for (const t of names.filter((x) => /^export_|^save_project|^open_project|^remove_track|_generate$/.test(x))) assert.ok(CLICK_TOOLS[t], t);
});

test('what G1 did, in short lines', () => {
  const l = doneLines([{ id: '1', tool: 'get_project', area: 'projeto', ok: true }, { id: '2', tool: 'split_clip', area: 'corte', ok: true }, { id: '3', tool: 'split_clip', area: 'corte', ok: true }, { id: '4', tool: 'add_mask', area: 'máscara', ok: false }]);
  assert.deepEqual(l.map((x) => x.text), ['2 cortes feitos', 'Não resultou: máscara']);
  assert.equal(spoken('**Feito.** Cortei `Sala`.\n- um\n- dois'), 'Feito. Cortei Sala. um dois');
  assert.ok(spoken('Uma frase bem comprida. '.repeat(40)).length <= 321);
});

test('ear process: answers matched by id, errors, and closing', async () => {
  const made = [];
  const ear = createEar({
    spawn: () => {
      const p = new EventEmitter();
      p.stdin = new PassThrough();
      p.stdout = new PassThrough();
      p.kill = () => p.emit('close');
      made.push(p);
      return p;
    },
  });
  const pcm = new Uint8Array(6400);
  const a = ear.hear(pcm, 'wake');
  const b = ear.hear(pcm, 'command');
  assert.equal(made.length, 1, 'one process');
  made[0].stdout.write('{"ready":true}\n{"id":2,"text":"corta aqui","sure":true}\n{"id":1,"te');
  made[0].stdout.write('xt":"Cinemex","sure":false}\n');
  assert.deepEqual(await a, { text: 'Cinemex', sure: false });
  assert.deepEqual(await b, { text: 'corta aqui', sure: true });
  await assert.rejects(ear.hear(new Uint8Array(10), 'wake'), /inválido/);
  const c = ear.hear(pcm, 'wake');
  ear.stop();
  await assert.rejects(c, /desligado/);
  const d = ear.hear(pcm, 'wake');
  made[1].stdout.write('{"error":"no-model"}\n');
  await assert.rejects(d, (e) => e.message === NO_MODEL);
});
