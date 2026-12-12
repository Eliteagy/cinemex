// Cost control for paid AI calls (idea from OpenMontage's budget governance; own code, no AGPL code used).
// Flow: estimate -> check against the limits -> run -> record. Prices are estimates the Gui can edit
// (userData/precos.json); the spending ledger is userData/custos.json; limits in userData/custos-config.json.
// Modes: 'observar' records only; 'avisar' asks (or warns) above the per-action limit or the project budget;
// 'limite' blocks anything that would go over the project budget.
// LLM calls go through the Claude / Codex / Gemini CLIs on subscriptions: no per-call cost, not tracked.
const fs = require('node:fs');
const path = require('node:path');

/** USD, rough list prices (12/2026). They change often: the Settings panel edits them. */
const DEFAULT_PRICES = {
  replicate: {
    'bytedance/seedance-2.0': { perSecond: 0.1 },
    'google/veo-3.1-fast': { perSecond: 0.15 },
    'kwaivgi/kling-v2.5-turbo-pro': { perSecond: 0.07 },
    'bytedance/seedance-1-lite': { perSecond: 0.036 },
  },
  elevenlabs: { tts: { per1000Chars: 0.3 }, music: { perMinute: 0.8 } },
};
const DEFAULT_CONFIG = { mode: 'avisar', perAction: 0.5, budget: 10 };
const MODES = ['observar', 'avisar', 'limite'];
const r2 = (n) => Math.round(n * 100) / 100;
const r4 = (n) => Math.round(n * 10000) / 10000;

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.part', JSON.stringify(data, null, 2));
  fs.renameSync(file + '.part', file);
}

function cleanConfig(c) {
  const n = (v, d, max) => (v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.min(max, Number(v)) : d);
  return {
    mode: MODES.includes(c?.mode) ? c.mode : DEFAULT_CONFIG.mode,
    perAction: n(c?.perAction, DEFAULT_CONFIG.perAction, 1000),
    budget: n(c?.budget, DEFAULT_CONFIG.budget, 100000),
  };
}

/** Estimated USD of one paid call. kind: 'video' {model, seconds} | 'tts' {chars} | 'music' {seconds}. */
function estimate(prices, kind, a = {}) {
  if (kind === 'video') {
    const p = prices.replicate?.[a.model];
    if (!p) return { usd: null, note: 'modelo sem preço: acrescenta-o em precos.json' };
    return { usd: r4(p.perSecond * Math.max(0, Number(a.seconds) || 0)), note: `${a.seconds} s × ${p.perSecond} $/s` };
  }
  if (kind === 'tts') {
    const p = prices.elevenlabs?.tts?.per1000Chars ?? 0;
    return { usd: r4((Math.max(0, Number(a.chars) || 0) / 1000) * p), note: `${a.chars} caracteres × ${p} $/1000` };
  }
  if (kind === 'music') {
    const p = prices.elevenlabs?.music?.perMinute ?? 0;
    return { usd: r4((Math.max(0, Number(a.seconds) || 0) / 60) * p), note: `${a.seconds} s × ${p} $/min` };
  }
  return { usd: null, note: 'tipo desconhecido' };
}

const monthOf = (iso) => String(iso).slice(0, 7);

/** Totals of a ledger: per project, per month, per model, and this project / this month. */
function summarize(ledger, { project = '', now = new Date() } = {}) {
  const by = (key) => ledger.reduce((m, e) => ((m[e[key]] = r4((m[e[key]] ?? 0) + e.usd)), m), {});
  const month = monthOf(now.toISOString());
  return {
    total: r4(ledger.reduce((s, e) => s + e.usd, 0)),
    project: r4(ledger.filter((e) => e.project === project).reduce((s, e) => s + e.usd, 0)),
    month: r4(ledger.filter((e) => monthOf(e.at) === month).reduce((s, e) => s + e.usd, 0)),
    byProject: by('project'),
    byModel: by('model'),
    byMonth: ledger.reduce((m, e) => ((m[monthOf(e.at)] = r4((m[monthOf(e.at)] ?? 0) + e.usd)), m), {}),
  };
}

/** Pure decision for one call of `usd` given what the project already spent. */
function decide(config, usd, spentProject) {
  const c = cleanConfig(config);
  const cost = Number(usd) || 0;
  const overAction = cost > c.perAction;
  const overBudget = spentProject + cost > c.budget;
  const blocked = c.mode === 'limite' && overBudget;
  const needsConfirm = c.mode === 'observar' ? false : c.mode === 'limite' ? overAction : overAction || overBudget;
  const reasons = [];
  if (overAction) reasons.push(`custo estimado ${r2(cost)} $ acima do limite por ação (${c.perAction} $)`);
  if (overBudget) reasons.push(`passa o orçamento do projeto (${r2(spentProject)} $ gastos de ${c.budget} $)`);
  return { usd: r4(cost), spentProject: r4(spentProject), overAction, overBudget, blocked, needsConfirm, mode: c.mode, reason: reasons.join('; ') };
}

function createCosts({ dir, now = () => new Date() }) {
  const files = { prices: path.join(dir, 'precos.json'), ledger: path.join(dir, 'custos.json'), config: path.join(dir, 'custos-config.json') };
  let project = '';
  const prices = () => {
    const p = readJson(files.prices, null);
    return p && typeof p === 'object' ? { ...DEFAULT_PRICES, ...p, replicate: { ...DEFAULT_PRICES.replicate, ...(p.replicate ?? {}) }, elevenlabs: { ...DEFAULT_PRICES.elevenlabs, ...(p.elevenlabs ?? {}) } } : DEFAULT_PRICES;
  };
  const ledger = () => {
    const l = readJson(files.ledger, []);
    return Array.isArray(l) ? l.filter((e) => e && Number.isFinite(e.usd)) : [];
  };
  const config = () => cleanConfig(readJson(files.config, DEFAULT_CONFIG));

  function check(usd, meta = {}) {
    const proj = meta.project ?? project;
    return decide(config(), usd, summarize(ledger(), { project: proj, now: now() }).project);
  }

  /**
   * Before a paid call. Throws when blocked, or when it needs a yes and the caller can ask but did not get one.
   * Callers that cannot ask (voice, music) get the decision back with warn set, to show a warning.
   */
  function gate(usd, meta = {}, { confirmed = false, canConfirm = false } = {}) {
    const d = check(usd, meta);
    if (d.blocked) throw new Error(`Bloqueado pelo controlo de custos: ${d.reason}. Muda o orçamento em Definições > Custos.`);
    if (d.needsConfirm && canConfirm && !confirmed) throw new Error(`Confirma o custo: ${d.reason}.`);
    return { ...d, warn: d.needsConfirm && !canConfirm ? d.reason : '' };
  }

  /** After a paid call that really ran (not cached). */
  function record({ usd, service, model = '', kind = '', note = '', project: proj } = {}) {
    if (!(Number(usd) > 0)) return null;
    const e = { at: now().toISOString(), project: proj ?? project ?? '', service: String(service || ''), model: String(model || service || ''), kind: String(kind || ''), usd: r4(Number(usd)), note: String(note || '').slice(0, 200) };
    const l = ledger();
    l.push(e);
    writeJson(files.ledger, l.slice(-5000));
    return e;
  }

  return {
    estimate: (kind, a) => estimate(prices(), kind, a),
    check,
    gate,
    record,
    summary: () => ({ ...summarize(ledger(), { project, now: now() }), config: config(), prices: prices(), currentProject: project, recent: ledger().slice(-30).reverse() }),
    setConfig: (c) => {
      const cur = config();
      const next = cleanConfig({ ...cur, ...c, mode: MODES.includes(c?.mode) ? c.mode : cur.mode });
      writeJson(files.config, next);
      return next;
    },
    setPrices: (p) => {
      if (!p || typeof p !== 'object') throw new Error('Preços inválidos');
      writeJson(files.prices, p);
      return prices();
    },
    setProject: (name) => {
      project = String(name || '').slice(0, 120);
    },
    clear: () => writeJson(files.ledger, []),
  };
}

module.exports = { createCosts, estimate, decide, summarize, cleanConfig, DEFAULT_PRICES, DEFAULT_CONFIG, MODES };
