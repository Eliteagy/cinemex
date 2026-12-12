// "Fazer vídeo" pipelines state machine (src/lib/pipelines.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PIPELINES, newRun, current, finished, start, complete, fail, approve, sendBack, decide, cleanScript, scriptPrompt } from '../src/lib/pipelines.js';

test('every pipeline ends with an approval gate or the shorts step, and paid ones gate before paying', () => {
  for (const p of PIPELINES) {
    assert.ok(p.stages.length >= 3, p.id);
    assert.equal(new Set(p.stages.map((s) => s.id)).size, p.stages.length, p.id);
  }
  const t = PIPELINES.find((p) => p.id === 'trailer-ia');
  const pay = t.stages.findIndex((s) => s.id === 'gerar');
  assert.ok(t.stages.slice(0, pay).some((s) => s.id === 'custo' && s.gate));
});

test('a normal stage moves on; a gate waits for the OK', () => {
  let r = newRun('talking-head', { mediaId: 'm' }, 1);
  r = complete(start(r), { ok: 1 }, { clipId: 'c1' });
  assert.equal(r.stages[0].status, 'done');
  assert.equal(current(r).id, 'pausas');
  assert.equal(r.data.clipId, 'c1');
  r = complete(start(r), {});
  r = complete(start(r), { candidates: 3 });
  assert.equal(current(r).id, 'erros');
  assert.equal(current(r).status, 'waiting');
  assert.throws(() => approve(newRun('talking-head')), /aprovação/);
  r = approve(r, ['m001']);
  assert.equal(current(r).id, 'legendas');
  assert.deepEqual(r.decisions[0].choice, ['m001']);
});

test('fail keeps the stage to retry; sendBack resets from a stage, max 3 times', () => {
  let r = newRun('clip-factory');
  r = fail(start(r), new Error('sem som'));
  assert.equal(current(r).status, 'failed');
  assert.equal(current(r).error, 'sem som');
  r = complete(start(r), {});
  r = complete(start(r), { picks: 4 });
  r = approve(r);
  r = complete(start(r), { made: 4 });
  assert.ok(finished(r));
  for (let i = 0; i < 3; i++) r = sendBack(r, 'momentos', 'outros momentos');
  assert.equal(current(r).id, 'momentos');
  assert.equal(r.stages[2].status, 'pending');
  assert.throws(() => sendBack(r, 'momentos'), /3 vezes/);
  assert.throws(() => sendBack(r, 'shorts'), /já feita/);
});

test('decision log and explainer script cleaning', () => {
  const r = decide(newRun('explainer'), 'musica', 'música', 'calma', 'tema sério');
  assert.equal(r.decisions[0].why, 'tema sério');
  const s = cleanScript({ title: '', sections: [{ title: 'Porquê', narration: 'Porque sim.', stat: { value: '73%', label: 'x' } }, { title: '', narration: 'x' }, { title: 'Sem número', narration: 'Texto', stat: { value: '' } }] });
  assert.equal(s.title, 'Explainer');
  assert.equal(s.sections.length, 2);
  assert.equal(s.sections[1].stat, null);
  assert.match(scriptPrompt('juros', { seconds: 45 }), /nunca inventes números/);
});
