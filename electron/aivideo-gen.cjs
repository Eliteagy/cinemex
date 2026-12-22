// "Vídeo IA" (idea from Revid, via canivibecodeit.com/revid): a brief becomes a short video. The AI
// writes the plan (2-6 shots: what we see, how long, what the voice says), the Gui checks it and
// clicks Gerar, then each shot is made by an AI video model on Replicate (one key for Seedance, Veo,
// Kling…). The renderer puts the shots on the timeline with the voice and captions (actions.ts).
//
// Money: nothing paid runs without `confirm: true` (the Gerar click or the MCP flag). Each shot is
// cached by model + prompt + duration + ratio, so the same shot is never paid twice.
// Model inputs are read from the model's own schema (Replicate API) instead of guessed: only
// fields the model has are sent, and values are fitted to what it accepts.
// Without a key, shots come from Pexels stock (free, broll.cjs).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const API = 'https://api.replicate.com/v1';
/** Models offered (official Replicate models). Prices are on each page; they change often. */
const MODELS = [
  { id: 'bytedance/seedance-2.0', label: 'Seedance 2.0', note: 'o mais realista, com som' },
  { id: 'google/veo-3.1-fast', label: 'Veo 3.1 Fast', note: 'Google, com som' },
  { id: 'kwaivgi/kling-v2.5-turbo-pro', label: 'Kling 2.5 Turbo Pro', note: 'movimento forte' },
  { id: 'bytedance/seedance-1-lite', label: 'Seedance 1 Lite', note: 'o mais barato, para rascunhos' },
];
const RATIOS = ['9:16', '16:9', '1:1'];
const MAX_SHOTS = 6;
const LANG = 'português europeu (de Portugal)';

// ------------------------------------------------------------------------------- plan (pure)
function planPrompt(brief, { shots = 4, ratio = '9:16', style = '' } = {}) {
  const n = Math.max(2, Math.min(MAX_SHOTS, Math.round(Number(shots) || 4)));
  return `# Plano de vídeo curto

Brief do cliente:
${String(brief || '').slice(0, 2000)}
${style ? `\nEstilo pedido: ${String(style).slice(0, 300)}\n` : ''}
Divide o vídeo em ${n} planos para um vídeo ${ratio}. Para cada plano devolve:
- "prompt": descrição visual em INGLÊS para um modelo de vídeo IA (sujeito, ação, cenário, luz, movimento de câmara, lente). Sem texto no ecrã, sem marcas, sem pessoas reais conhecidas. Máx. 60 palavras.
- "duration": 5 ou 10 (segundos).
- "voice": o que a narração diz nesse plano, em ${LANG}, curto o suficiente para caber na duração (cerca de 2,5 palavras por segundo). "" se o plano não tem voz.
- "stock": 2 a 4 palavras em inglês para procurar o plano num banco de imagens (ex.: "luxury villa pool").
O primeiro plano é o gancho (prende nos primeiros 2 segundos); o último fecha com a ideia principal.
Responde APENAS com JSON: {"title":"...","shots":[{"prompt":"...","duration":5,"voice":"...","stock":"..."}]}
`;
}

/** Model JSON -> {title, shots[]} with safe values. */
function parsePlan(json) {
  const shots = (Array.isArray(json?.shots) ? json.shots : [])
    .map((s) => ({
      prompt: String(s?.prompt || '').trim().slice(0, 800),
      duration: Number(s?.duration) >= 8 ? 10 : 5,
      voice: String(s?.voice || '').trim().slice(0, 400),
      stock: String(s?.stock || '').trim().slice(0, 60),
    }))
    .filter((s) => s.prompt)
    .slice(0, MAX_SHOTS);
  if (!shots.length) throw new Error('A IA não devolveu planos. Tenta outra vez ou reescreve o brief.');
  return { title: String(json?.title || 'Vídeo IA').trim().slice(0, 80), shots };
}

/** Nearest value of a list (numbers) or the value itself when allowed. */
const nearest = (list, v) => (list.includes(v) ? v : [...list].sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0]);

/**
 * Input for one shot from the model's Input schema properties: only fields the model has, values
 * fitted to its enums / ranges.
 */
function inputFor(props, shot, ratio) {
  const P = props || {};
  const input = { prompt: shot.prompt };
  if (!P.prompt) throw new Error('Este modelo não aceita texto (prompt).');
  const d = P.duration;
  if (d) {
    const en = Array.isArray(d.enum) ? d.enum.map(Number).filter(Number.isFinite) : null;
    let v = shot.duration;
    if (en?.length) v = nearest(en.filter((x) => x > 0).length ? en.filter((x) => x > 0) : en, v);
    else {
      if (Number.isFinite(d.minimum)) v = Math.max(d.minimum, v);
      if (Number.isFinite(d.maximum)) v = Math.min(d.maximum, v);
    }
    input.duration = d.type === 'string' ? String(v) : v;
  }
  const a = P.aspect_ratio;
  if (a) {
    const en = Array.isArray(a.enum) ? a.enum.map(String) : null;
    if (!en || en.includes(ratio)) input.aspect_ratio = ratio;
  }
  const r = P.resolution;
  if (r && Array.isArray(r.enum)) {
    const en = r.enum.map(String);
    input.resolution = en.includes('720p') ? '720p' : en.includes('1080p') ? '1080p' : en[en.length - 1];
  }
  // Voice-over comes from TTS: model audio off when the model lets us (keeps the narration clean).
  if (P.generate_audio && P.generate_audio.type === 'boolean') input.generate_audio = false;
  return input;
}

/** First https URL in a prediction's output (string, array or object). */
function outputUrl(out) {
  if (typeof out === 'string') return /^https:\/\//.test(out) ? out : null;
  if (Array.isArray(out)) for (const x of out) if (outputUrl(x)) return outputUrl(x);
  if (out && typeof out === 'object') for (const x of Object.values(out)) if (outputUrl(x)) return outputUrl(x);
  return null;
}

const hashOf = (...parts) => crypto.createHash('sha1').update(parts.join('\u0000')).digest('hex').slice(0, 16);
const sleep = (ms, signal) =>
  new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), rej(new Error('Cancelado'))), { once: true });
  });

// ------------------------------------------------------------------------------- service
/**
 * @param {{ keyFile: string, outRoot: string, env?: object, fetchFn?: typeof fetch,
 *   askJson?: (prompt: string) => Promise<any>, stock?: (query: string, o: {portrait: boolean}) => Promise<{path:string}|null>,
 *   pollMs?: number }} o
 */
function createAiVideo({ keyFile, outRoot, env = process.env, fetchFn = fetch, askJson = null, stock = null, pollMs = 4000, spend = null }) {
  const key = () => {
    if (env.REPLICATE_API_TOKEN) return String(env.REPLICATE_API_TOKEN).trim();
    try {
      return fs.readFileSync(keyFile, 'utf8').trim() || null;
    } catch {
      return null;
    }
  };
  const setKey = (k) => {
    const v = String(k || '').trim();
    if (!v) {
      fs.rmSync(keyFile, { force: true });
      return false;
    }
    if (!/^r8_[A-Za-z0-9]{20,}$/.test(v)) throw new Error('A chave do Replicate começa por r8_ (replicate.com/account/api-tokens).');
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    fs.writeFileSync(keyFile, v, { mode: 0o600 });
    return true;
  };
  const headers = () => ({ Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' });
  const api = async (url, init = {}) => {
    const r = await fetchFn(url, { ...init, headers: { ...headers(), ...(init.headers || {}) } });
    if (r.status === 401) throw new Error('A chave do Replicate não foi aceite. Confirma-a nas Definições do Vídeo IA.');
    if (r.status === 402) throw new Error('Sem crédito no Replicate. Carrega a conta em replicate.com/account/billing.');
    if (r.status === 429) throw new Error('O Replicate pediu para abrandar. Tenta daqui a um minuto.');
    if (!r.ok) {
      let msg = '';
      try {
        msg = (await r.json())?.detail || '';
      } catch {
        /* no body */
      }
      throw new Error(`Replicate respondeu ${r.status}${msg ? `: ${String(msg).slice(0, 200)}` : ''}`);
    }
    return r.json();
  };

  const schemas = new Map();
  /** Input properties of a model (from its latest version's OpenAPI schema), cached for the session. */
  async function inputProps(model) {
    if (schemas.has(model)) return schemas.get(model);
    const m = await api(`${API}/models/${model}`);
    const props = m?.latest_version?.openapi_schema?.components?.schemas?.Input?.properties;
    if (!props) throw new Error(`Não consegui ler os parâmetros de ${model}.`);
    schemas.set(model, props);
    return props;
  }

  const cacheFile = path.join(outRoot, '.cache.json');
  const readCache = () => {
    try {
      return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    } catch {
      return {};
    }
  };

  async function plan(brief, opts = {}) {
    if (!String(brief || '').trim()) throw new Error('Escreve o brief: o que o vídeo deve mostrar e dizer.');
    if (!askJson) throw new Error('IA indisponível.');
    return { ...parsePlan(await askJson(planPrompt(brief, opts))), ratio: RATIOS.includes(opts.ratio) ? opts.ratio : '9:16' };
  }

  /** One shot made by the model (or taken from the cache); returns the mp4 path. */
  async function makeShot(model, shot, ratio, dir, { signal, onState } = {}) {
    const h = hashOf(model, shot.prompt, shot.duration, ratio);
    const cache = readCache();
    if (cache[h] && fs.existsSync(cache[h])) return { path: cache[h], cached: true };
    const input = inputFor(await inputProps(model), shot, ratio);
    let p = await api(`${API}/models/${model}/predictions`, { method: 'POST', body: JSON.stringify({ input }), signal });
    const started = Date.now();
    while (!['succeeded', 'failed', 'canceled'].includes(p.status)) {
      onState?.(p.status);
      if (Date.now() - started > 15 * 60_000) throw new Error('O modelo demorou mais de 15 minutos.');
      try {
        await sleep(pollMs, signal);
      } catch (e) {
        if (p.urls?.cancel) await api(p.urls.cancel, { method: 'POST' }).catch(() => {});
        throw e;
      }
      p = await api(p.urls?.get || `${API}/predictions/${p.id}`, { signal });
    }
    if (p.status !== 'succeeded') throw new Error(p.status === 'canceled' ? 'Plano cancelado.' : `O modelo falhou: ${String(p.error || 'sem detalhe').slice(0, 200)}`);
    const url = outputUrl(p.output);
    if (!url) throw new Error('O modelo não devolveu vídeo.');
    const d = await fetchFn(url, { signal });
    if (!d.ok) throw new Error(`Não consegui descarregar o plano (${d.status}).`);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `plano-${h}.mp4`);
    fs.writeFileSync(file + '.part', Buffer.from(await d.arrayBuffer()));
    fs.renameSync(file + '.part', file);
    const c = readCache();
    c[h] = file;
    fs.mkdirSync(outRoot, { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(c, null, 1));
    return { path: file, cached: false, seconds: p.metrics?.predict_time ?? null };
  }

  /**
   * All shots of a plan. Paid models only with confirm: true. model 'stock' = Pexels (free).
   * onProgress({i, state, path?, error?}); 2 shots at a time.
   */
  async function generate(p, { model, confirm = false, signal, onProgress = () => {} } = {}) {
    const shots = Array.isArray(p?.shots) ? p.shots.slice(0, MAX_SHOTS) : [];
    if (!shots.length) throw new Error('Plano vazio.');
    const ratio = RATIOS.includes(p.ratio) ? p.ratio : '9:16';
    const dir = path.join(outRoot, String(p.title || 'video').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().slice(0, 60) || 'video');
    const useStock = model === 'stock';
    if (!useStock) {
      if (!MODELS.some((m) => m.id === model)) throw new Error('Modelo desconhecido.');
      if (!key()) throw new Error('Falta a chave do Replicate. Sem chave, escolhe "Stock (grátis)".');
      if (confirm !== true) throw new Error('Geração paga: confirma primeiro (confirm: true).');
      // Cost control (electron/costs.cjs): blocked over the budget in 'limite' mode.
      if (spend) spend.gate(estimateCost(shots, model)?.usd ?? 0, {}, { canConfirm: true, confirmed: true });
    } else if (!stock) throw new Error('Stock indisponível.');
    const out = new Array(shots.length).fill(null);
    let next = 0;
    const worker = async () => {
      while (next < shots.length) {
        const i = next++;
        const s = shots[i];
        onProgress({ i, state: 'starting' });
        try {
          const r = useStock ? await stock(s.stock || s.prompt.split(/\s+/).slice(0, 4).join(' '), { portrait: ratio === '9:16' }) : await makeShot(model, s, ratio, dir, { signal, onState: (st) => onProgress({ i, state: st }) });
          if (!r) throw new Error('Nada encontrado no stock para este plano.');
          out[i] = { ...s, path: r.path, cached: Boolean(r.cached) };
          if (spend && !useStock && !r.cached) spend.record({ usd: spend.estimate('video', { model, seconds: s.duration }).usd ?? 0, service: 'replicate', model, kind: 'video', note: String(s.prompt || '').slice(0, 120) });
          onProgress({ i, state: 'done', path: r.path });
        } catch (e) {
          out[i] = { ...s, path: null, error: e.message };
          onProgress({ i, state: 'failed', error: e.message });
          if (signal?.aborted) break;
        }
      }
    };
    await Promise.all([worker(), worker()]);
    return { title: p.title, ratio, dir, shots: out.map((x, i) => x ?? { ...shots[i], path: null, error: 'Cancelado' }) };
  }

  /** Estimated cost of a plan with a model (null for stock or without cost control). */
  function estimateCost(shots, model) {
    if (!spend || model === 'stock') return null;
    const list = Array.isArray(shots) ? shots.slice(0, MAX_SHOTS) : [];
    const seconds = list.reduce((s, x) => s + (Number(x?.duration) >= 8 ? 10 : 5), 0);
    const e = spend.estimate('video', { model, seconds });
    return e.usd === null ? { ...e, seconds } : { ...e, seconds, ...spend.check(e.usd) };
  }

  return { plan, generate, setKey, key, hasKey: () => Boolean(key()), models: () => MODELS, inputProps, estimate: (p, model) => estimateCost(p?.shots, model) };
}

module.exports = { createAiVideo, planPrompt, parsePlan, inputFor, outputUrl, MODELS, RATIOS, MAX_SHOTS };
