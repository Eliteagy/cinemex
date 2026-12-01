// "Gerar com IA" of the Motion page: Claude, Gemini and ChatGPT each make one motion for the Gui's
// request, either a library template filled in, or a new motion written as code (motion/custom.tsx).
// The models only return JSON; the code they write is drawn in a sandboxed iframe in the app and in
// headless Chromium when rendering (never in the editor window).
const { askJson } = require('./llm.cjs');
const { askGemini, askGpt } = require('./effectgen.cjs');

const PROVIDERS = ['claude', 'gemini', 'gpt'];
const LABEL = { claude: 'Claude', gemini: 'Gemini', gpt: 'ChatGPT' };
const ASK = {
  claude: (prompt, o) => askJson(prompt, { model: 'sonnet', signal: o.signal }),
  gemini: (prompt, o) => askGemini(prompt, o),
  gpt: (prompt, o) => askGpt(prompt, o),
};

const SCOPE = 'AbsoluteFill, Sequence, Series, Freeze, useCurrentFrame, useVideoConfig, interpolate, interpolateColors, spring, Easing, random, measureSpring (Remotion) e do kit: Stage, withBase, useProgress(from, len, ease), useUnit() -> {W, H, u}, glass(u, cor), metal(cor), rgba(hex, a), shade(hex, k), EASES';

function motionPrompt(request, { catalogue = [], canvas = { w: 1080, h: 1920 }, style = '' } = {}) {
  return `És um motion designer de topo (nível After Effects / Apple). Pedido: "${request}".
Formato do vídeo: ${canvas.w}x${canvas.h}. ${style}

Tens duas maneiras de responder (escolhe a que fica MELHOR para o pedido):
A) Usar um modelo da biblioteca, preenchendo os campos: ${JSON.stringify(catalogue)}
B) Escrever um motion NOVO em código ("tpl": "custom"): campo "code" com
   function Motion(p) { ... } em JSX, SEM imports. Disponível: React, ${SCOPE}.
   - Tudo depende só do frame (useCurrentFrame); nada de estado, efeitos, timers, rede, imagens ou fetch.
   - Proibido: window, document, globalThis, fetch, eval, Function, constructor, import, require.
   - Tamanhos em unidades u = 1 % do lado menor (const { u } = useUnit()). Fundo transparente, exceto se p.bg.
   - Usa <Stage p={withBase(p)}> para posição (p.x, p.y 0..1), escala, entrada e saída automáticas, ou AbsoluteFill para ecrã inteiro.
   - Animação rica: entradas escalonadas, spring/interpolate com ease, brilhos, máscaras, linhas a desenhar (SVG strokeDashoffset), números a contar.
   - Textos em português de Portugal, editáveis via p (ex.: p.title), com valor por defeito.
Regras gerais: cores #RRGGBB; x e y de 0 a 1 (centro do grafismo; y 0.72 = terço de baixo num 9:16); dur em segundos (1 a 10).
Responde SÓ com JSON: {"tpl":"id ou custom","dur":3,"props":{...},"code":"só se tpl=custom","why":"uma frase"}`;
}

/** Keeps only what the renderer may use; returns null when the answer is unusable. */
function validateMotion(raw, ids) {
  const o = raw && typeof raw === 'object' ? (Array.isArray(raw.options) ? raw.options[0] : raw) : null;
  if (!o || typeof o.tpl !== 'string') return null;
  const tpl = o.tpl.trim();
  if (tpl !== 'custom' && !ids.includes(tpl)) return null;
  const props = o.props && typeof o.props === 'object' && !Array.isArray(o.props) ? JSON.parse(JSON.stringify(o.props)) : {};
  if (JSON.stringify(props).length > 20000) return null;
  const out = { tpl, dur: Math.min(10, Math.max(0.5, Number(o.dur) || 3)), props, why: String(o.why || '').slice(0, 300) };
  if (tpl === 'custom') {
    const code = typeof o.code === 'string' ? o.code : typeof props.code === 'string' ? props.code : '';
    if (!code.trim() || code.length > 40000) return null;
    out.props.code = code;
  } else delete out.props.code;
  return out;
}

async function generateMotions(request, { providers = PROVIDERS, catalogue = [], canvas, style = '', ask = ASK, onResult, signal } = {}) {
  const text = String(request || '').trim().slice(0, 2000);
  if (!text) throw new Error('Escreve o motion que queres.');
  const ids = catalogue.map((c) => String(c.id));
  const prompt = motionPrompt(text, { catalogue, canvas, style });
  return Promise.all(
    providers.filter((p) => PROVIDERS.includes(p)).map(async (provider) => {
      const t0 = Date.now();
      let entry;
      try {
        const m = validateMotion(await ask[provider](prompt, { signal }), ids);
        entry = m ? { provider, label: LABEL[provider], ok: true, motion: m } : { provider, label: LABEL[provider], ok: false, error: 'Resposta sem motion válido' };
      } catch (e) {
        entry = { provider, label: LABEL[provider], ok: false, error: String(e?.message || e).slice(0, 300) };
      }
      entry.ms = Date.now() - t0;
      onResult?.(entry);
      return entry;
    }),
  );
}

module.exports = { PROVIDERS, motionPrompt, validateMotion, generateMotions };
