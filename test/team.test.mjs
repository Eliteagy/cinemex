// G1's team: the order, the plan, cut points from the sound, the reviewer's answer, and each agent's limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isNo, isYes, lostWords, parsePlan, parseReview, parseTeamOrder, planPrompt, removals, snapParts } from '../src/lib/g1/team.js';

const require = createRequire(import.meta.url);
const { createTeam, ROLES } = require('../electron/team.cjs');
const { TOOLS, createMcpServer } = require('../electron/mcp.cjs');

test('order: written and spoken ways to ask for the team', () => {
  const page = (t) => parseTeamOrder(t)?.page;
  for (const t of ['G1, edita a página 1', 'edita a pagina um', 'Edita a primeira página.', 'g1 edita o projeto 1', 'Cinemex, G1, edita a página número 1', 'edite página 1']) assert.equal(page(t), 1, t);
  assert.equal(page('G1 edita a página dois'), 2);
  for (const t of ['edita este vídeo', 'edita o vídeo', 'G1, edita tudo', 'edita sozinha', 'monta este vídeo']) assert.equal(page(t), null, t);
  assert.deepEqual(parseTeamOrder('Edita a página 2 com música calma.'), { page: 2, note: 'com música calma' });
  assert.deepEqual(parseTeamOrder('edita o vídeo com legendas grandes'), { page: null, note: 'com legendas grandes' });
  for (const t of ['corta as pausas', 'edita a legenda do meio', 'mete música na página 1', 'editar', 'põe legendas', '']) assert.equal(parseTeamOrder(t), null, t);
});

test('yes and no: short answers only', () => {
  for (const t of ['Avançar', 'sim', 'Sim, avança', 'podes avançar', 'ok', 'G1, avança']) assert.ok(isYes(t), t);
  for (const t of ['sim mas tira a parte em que falo do preço', 'corta aqui', 'não']) assert.ok(!isYes(t), t);
  assert.ok(isNo('não') && isNo('cancela') && !isNo('não gosto da música que puseste'));
});

test('plan: checked, never outside the video; the transcript is data', () => {
  const p = parsePlan({ resumo: 'x', partes: [{ in: -1, out: 4, frase: 'a' }, { in: 8, out: 99, frase: 'b' }, { in: 5, out: 5.1 }, { in: 'z', out: 3 }], ambiente: 'rock', modelo: '../x', avisos: ['a', '', 'b', 'c', 'd'] }, 10);
  assert.deepEqual(p.parts.map((x) => [x.in, x.out]), [[0, 4], [8, 10]]);
  assert.deepEqual([p.mood, p.model, p.warnings.length], ['media', 'cinematico', 3]);
  assert.throws(() => parsePlan({ partes: [] }, 10), /frases completas/);
  assert.match(planPrompt({ words: [{ w: 'Olá', s: 1, e: 1.4 }], duration: 9, note: 'curto' }), /Olá@1\.00[\s\S]*<\/transcricao>/);
});

/** 100 values a second: voice in the given stretches, room noise elsewhere. */
const sound = (sec, voice) => Uint8Array.from({ length: sec * 100 }, (_, i) => (voice.some(([a, b]) => i / 100 >= a && i / 100 < b) ? 120 + (i % 7) * 5 : 6 + (i % 3)));

test('cuts: whole words even when Whisper is half a second off, long pauses out, the word before stays out', () => {
  const peaks = sound(12, [[1, 2], [3, 5], [7, 9]]);
  const words = [{ w: 'antes', s: 1, e: 2 }, { w: 'uma', s: 3.4, e: 4 }, { w: 'frase', s: 4, e: 4.7 }, { w: 'completa.', s: 7.2, e: 8.8 }];
  const r = snapParts([{ in: 2.6, out: 8.7 }], peaks, words);
  assert.equal(r.length, 2, 'the 2 s pause is cut');
  assert.ok(r[0].in <= 3 && r[0].in > 2.8 && r[0].out >= 5 && r[0].out < 5.3, JSON.stringify(r));
  assert.ok(r[1].in <= 7 && r[1].in > 6.8 && r[1].out >= 9 && r[1].out < 9.3, JSON.stringify(r));
  assert.deepEqual(snapParts([{ in: 1, out: 2 }], null, []), [{ in: 1, out: 2 }]);
});

test('removals: what is left out, in timeline time; null when the order changes', () => {
  assert.deepEqual(removals({ start: 0, in: 0, out: 10 }, [{ in: 1, out: 3 }, { in: 6, out: 8 }]), [{ from: 0, to: 1 }, { from: 3, to: 6 }, { from: 8, to: 10 }]);
  assert.deepEqual(removals({ start: 0, in: 0, out: 10 }, [{ in: 0, out: 10 }]), []);
  assert.equal(removals({ start: 0, in: 0, out: 10 }, [{ in: 6, out: 8 }, { in: 1, out: 3 }]), null);
  assert.deepEqual(lostWords([{ text: 'Aqui não pagas mais.' }], [{ w: 'pagas' }, { w: 'mais' }]), ['não']);
});

test('reviewer: the last JSON counts; no score is an error', () => {
  const r = parseReview('Vi tudo. {"nota": 4}\n```json\n{"nota": 6, "correcoes": [{"t": 3.2, "clip_id": "c1", "problema": "Passa depressa", "fazer": "0,8 s", "quem": "legendas"}, {"t": 1, "problema": ""}, {"t": 0, "problema": "\\"Tem\\" cortado no início", "quem": "corte"}, {"t": 2, "problema": "x", "quem": "outro"}], "gui": ["a legenda c_18yyvai tem ritmo"]}\n```');
  assert.deepEqual([r.score, r.fixes.length, r.fixes[0].clip, r.fixes[1].who, r.yours], [6, 2, 'c1', 'legendas', ['a legenda tem ritmo']]);
  assert.throws(() => parseReview('está ótimo'), /nota/);
});

test('roles: only real tools, and none that exports, saves, opens projects or costs money', () => {
  const names = new Set(TOOLS.map((t) => t.name));
  for (const [id, r] of Object.entries(ROLES)) for (const t of r.tools) {
    assert.ok(names.has(t), `${id}: ${t}`);
    assert.doesNotMatch(t, /export|save|open|youtube|generate|voice|timeline|import|search|pipeline/, `${id}: ${t}`);
  }
  for (const t of ROLES.revisor.tools) assert.match(t, /^(get|review|check)_/, 'the reviewer changes nothing');
});

test('MCP: an agent sees and uses only its tools, and the editor knows who called', async () => {
  const calls = [];
  const sheet = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-')), 's.jpg');
  fs.writeFileSync(sheet, 'jpg');
  const srv = createMcpServer({ token: 'abc', call: async (...a) => (calls.push(a), { sheet: { file: sheet } }) });
  const port = await srv.listen(0);
  const ask = async (q, method, params) => {
    const r = await fetch(`http://127.0.0.1:${port}/mcp${q}`, { method: 'POST', headers: { Authorization: 'Bearer abc', 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    return { status: r.status, ...(await r.json()) };
  };
  try {
    assert.equal((await ask('', 'tools/list')).result.tools.length, TOOLS.length);
    assert.deepEqual((await ask('?agente=som', 'tools/list')).result.tools.map((t) => t.name).sort(), [...ROLES.som.tools].sort());
    const no = await ask('?agente=som', 'tools/call', { name: 'export_video', arguments: {} });
    assert.ok(no.error || no.result?.isError);
    assert.equal(calls.length, 0);
    assert.equal((await ask('?agente=hacker', 'tools/list')).status, 404);
    const seen = await ask('?agente=revisor', 'tools/call', { name: 'review_draft', arguments: { frames: 4 } });
    assert.deepEqual(calls[0], ['review_draft', { frames: 4 }, 'revisor']);
    assert.equal(seen.result.content[1].type, 'image');
    assert.equal((await ask('', 'tools/call', { name: 'review_draft', arguments: {} })).result.content.length, 1, 'other clients get the same as before');
  } finally {
    await srv.close?.();
  }
});

test('process: one run per agent, token only in a temp file, stop ends all', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-'));
  const made = [];
  const spawn = (bin, args) => {
    const p = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), args, kill: () => setImmediate(() => p.emit('close', null)) });
    made.push(p);
    return p;
  };
  const events = [];
  const team = createTeam({ userData: dir, getMcp: () => ({ url: 'http://127.0.0.1:4545/mcp', token: 'abc123' }), send: (e) => events.push(e), spawn, find: () => 'claude.exe' });
  const a = team.run('som', 'faz');
  const b = team.run('legendas', 'faz');
  await assert.rejects(team.run('som', 'outra'), /ainda/);
  await assert.rejects(team.run('admin', 'x'), /desconhecido/);
  assert.ok(!made[0].args.join(' ').includes('abc123'));
  assert.match(fs.readFileSync(path.join(dir, 'claude-mcp-som.json'), 'utf8'), /agente=som/);
  assert.ok(!made[0].args.join(' ').includes('export_video'));
  made[0].stdout.write('{"type":"result","subtype":"success","result":"Feito","is_error":false}\n');
  await new Promise((r) => setImmediate(r));
  made[0].emit('close', 0);
  assert.equal((await a).text, 'Feito');
  assert.ok(!fs.existsSync(path.join(dir, 'claude-mcp-som.json')));
  team.stop();
  await assert.rejects(b, /Parado/);
  assert.deepEqual(team.busy, []);
});
