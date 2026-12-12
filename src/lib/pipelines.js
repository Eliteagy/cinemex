// "Fazer vídeo" pipelines (idea from OpenMontage: stages with human approval gates, a decision log and a
// post-render review; own code, no AGPL code used). Pure state machine: the stages run in
// src/pipelineActions.ts with the editor's existing tools.
//
// A run: { id, pipeline, input, stage, stages: [{ id, status, result?, error?, at? }], decisions: [], data: {} }
// status: pending -> running -> done | waiting (gate: needs the Gui's OK) | failed.

export const PIPELINES = [
  {
    id: 'talking-head',
    label: 'Talking head',
    about: 'O teu vídeo a falar: tira pausas e erros, legendas, zooms, efeitos e música, exporta e revê.',
    needs: 'video',
    paid: false,
    stages: [
      { id: 'fonte', label: 'Vídeo e transcrição' },
      { id: 'pausas', label: 'Tirar pausas' },
      { id: 'erros', label: 'Erros na fala', gate: true },
      { id: 'legendas', label: 'Legendas' },
      { id: 'polimento', label: 'Zooms, efeitos e música' },
      { id: 'exportar', label: 'Exportar' },
      { id: 'revisao', label: 'Revisão final', gate: true },
    ],
  },
  {
    id: 'clip-factory',
    label: 'Fábrica de clips',
    about: 'Um vídeo longo vira vários shorts: a IA escolhe os melhores momentos, tu aprovas, ele monta.',
    needs: 'video',
    paid: false,
    stages: [
      { id: 'fonte', label: 'Vídeo e transcrição' },
      { id: 'momentos', label: 'Melhores momentos', gate: true },
      { id: 'shorts', label: 'Montar shorts' },
    ],
  },
  {
    id: 'dobragem',
    label: 'Dobragem',
    about: 'O vídeo aberto dobrado noutra língua a partir das legendas (voz ElevenLabs).',
    needs: 'project',
    paid: true,
    stages: [
      { id: 'legendas', label: 'Legendas', gate: true },
      { id: 'dobrar', label: 'Dobrar a voz' },
      { id: 'exportar', label: 'Exportar' },
      { id: 'revisao', label: 'Revisão final', gate: true },
    ],
  },
  {
    id: 'documentario',
    label: 'Documentário com stock',
    about: 'Um tema vira guião, planos de stock grátis (Pexels), narração, legendas e música.',
    needs: 'brief',
    paid: false,
    stages: [
      { id: 'plano', label: 'Guião', gate: true },
      { id: 'voz', label: 'Narração e legendas' },
      { id: 'stock', label: 'Planos de stock' },
      { id: 'musica', label: 'Música' },
      { id: 'exportar', label: 'Exportar' },
      { id: 'revisao', label: 'Revisão final', gate: true },
    ],
  },
  {
    id: 'trailer-ia',
    label: 'Trailer com IA',
    about: 'Um conceito vira planos gerados por IA (Replicate), montados com narração, música e legendas.',
    needs: 'brief',
    paid: true,
    stages: [
      { id: 'plano', label: 'Conceito e planos', gate: true },
      { id: 'custo', label: 'Custo', gate: true },
      { id: 'gerar', label: 'Gerar planos (pago)' },
      { id: 'montar', label: 'Montar com narração e legendas' },
      { id: 'musica', label: 'Música' },
      { id: 'exportar', label: 'Exportar' },
      { id: 'revisao', label: 'Revisão final', gate: true },
    ],
  },
  {
    id: 'explainer',
    label: 'Explainer animado',
    about: 'Um tema vira guião, narração com legendas, cartões animados (títulos e números) e planos de stock.',
    needs: 'brief',
    paid: false,
    stages: [
      { id: 'guiao', label: 'Guião', gate: true },
      { id: 'voz', label: 'Narração e legendas' },
      { id: 'cartoes', label: 'Cartões animados' },
      { id: 'stock', label: 'Planos de stock' },
      { id: 'musica', label: 'Música' },
      { id: 'exportar', label: 'Exportar' },
      { id: 'revisao', label: 'Revisão final', gate: true },
    ],
  },
];

export const pipelineById = (id) => PIPELINES.find((p) => p.id === id) ?? null;

export function newRun(pipelineId, input = {}, now = Date.now()) {
  const p = pipelineById(pipelineId);
  if (!p) throw new Error(`Pipeline desconhecida: ${pipelineId}`);
  return {
    id: `run-${now.toString(36)}`,
    pipeline: p.id,
    input,
    stage: 0,
    stages: p.stages.map((s) => ({ id: s.id, status: 'pending' })),
    decisions: [],
    data: {},
    created: now,
  };
}

const copy = (r) => ({ ...r, stages: r.stages.map((s) => ({ ...s })), decisions: [...r.decisions], data: { ...r.data } });
const stageDef = (run, i = run.stage) => pipelineById(run.pipeline)?.stages[i] ?? null;

/** The stage to look at: the first one not done (or null when the run is finished). */
export function current(run) {
  return run.stage < run.stages.length ? run.stages[run.stage] : null;
}
export const finished = (run) => run.stage >= run.stages.length;

export function start(run) {
  const r = copy(run);
  const s = current(r);
  if (!s) throw new Error('Esta produção já acabou');
  s.status = 'running';
  delete s.error;
  return r;
}

/** Stage result in. A gate stage waits for the OK; any other moves on. data is merged into run.data. */
export function complete(run, result = null, data = {}, now = Date.now()) {
  const r = copy(run);
  const s = current(r);
  if (!s) return r;
  s.result = result;
  s.at = now;
  Object.assign(r.data, data);
  if (stageDef(r)?.gate) s.status = 'waiting';
  else {
    s.status = 'done';
    r.stage += 1;
  }
  return r;
}

export function fail(run, error) {
  const r = copy(run);
  const s = current(r);
  if (s) {
    s.status = 'failed';
    s.error = String(error?.message ?? error);
  }
  return r;
}

/** The Gui's OK on a waiting gate (choice = what he picked, kept in the decision log). */
export function approve(run, choice = null, now = Date.now()) {
  const r = copy(run);
  const s = current(r);
  if (!s || s.status !== 'waiting') throw new Error('Não há nada à espera de aprovação');
  s.status = 'done';
  r.decisions.push({ stage: s.id, what: 'aprovado', choice, at: now });
  r.stage += 1;
  return r;
}

/** Back to an earlier stage (it and everything after run again). Max 3 send-backs per stage. */
export function sendBack(run, stageId, why = '', now = Date.now()) {
  const i = run.stages.findIndex((s) => s.id === stageId);
  if (i < 0 || i > run.stage) throw new Error('Só se pode voltar a uma etapa já feita');
  const backs = run.decisions.filter((d) => d.stage === stageId && d.what === 'voltar').length;
  if (backs >= 3) throw new Error('Esta etapa já voltou atrás 3 vezes: muda o pedido e começa de novo');
  const r = copy(run);
  for (let k = i; k < r.stages.length; k++) r.stages[k] = { id: r.stages[k].id, status: 'pending' };
  r.stage = i;
  r.decisions.push({ stage: stageId, what: 'voltar', choice: why, at: now });
  return r;
}

/** Decision log entry (which music, voice, model… and why). */
export function decide(run, stage, what, choice, why = '', now = Date.now()) {
  const r = copy(run);
  r.decisions.push({ stage, what, choice, why, at: now });
  return r;
}

/** Explainer script from the AI -> clean sections. */
export function cleanScript(j) {
  const sections = (Array.isArray(j?.sections) ? j.sections : [])
    .map((s) => ({
      title: String(s?.title ?? '').trim().slice(0, 60),
      narration: String(s?.narration ?? '').trim().slice(0, 600),
      stat: s?.stat && String(s.stat.value ?? '').trim() ? { value: String(s.stat.value).trim().slice(0, 12), label: String(s.stat.label ?? '').trim().slice(0, 80) } : null,
    }))
    .filter((s) => s.title && s.narration)
    .slice(0, 6);
  return { title: String(j?.title ?? 'Explainer').trim().slice(0, 80) || 'Explainer', sections };
}

export function scriptPrompt(brief, { seconds = 60, lang = 'português europeu (de Portugal)' } = {}) {
  return `# Guião de explainer animado
Tema: ${String(brief).slice(0, 2000)}
Duração alvo: ~${seconds} s. Língua: ${lang}.
Escreve 3 a 5 secções. Cada secção: "title" (2-5 palavras, para um cartão de título), "narration" (o que a voz diz, frases curtas e concretas, ~${Math.round(seconds / 4)} s), e "stat" opcional {"value": "73%", "label": "o que o número significa"} só quando há um número real e verificável no tema (nunca inventes números).
Responde APENAS com JSON: {"title":"...","sections":[{"title":"...","narration":"...","stat":null}]}`;
}
