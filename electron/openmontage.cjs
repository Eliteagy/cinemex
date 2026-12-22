// Bridge to OpenMontage (OpenMontageInc/OpenMontage, AGPL-3.0), a SEPARATE program installed by
// tools/install-openmontage.ps1 outside this repo. Nothing of it is copied here: Cinemex starts the
// user's Claude Code in that folder and reads the project files the engine writes
// (projects/<id>/project.json, checkpoint_<stage>.json, events.jsonl, renders/).
//
// Unlike the chat panel (claude-chat.cjs, no system tools), this agent DOES run commands and write
// files: the engine is a set of Python tools an agent drives. Limits, which are not a sandbox:
// - permission mode "auto", never bypassPermissions; in -p mode what would need a yes is refused and shown;
// - only the engine folder's own settings and no MCP servers (none of the user's connectors);
// - every variable that looks like a key, token or secret is taken out of the environment; one paid
//   key (Replicate) goes in only for a production that turned it on, and only after the user said yes
//   to spending (before the assets stage); the engine's own budget is set to a hard cap;
// - each turn ends at an approval point; the next one starts only with the user's answer.
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { findClaude, buildChildEnv, createStreamParser, redact, MISSING_MESSAGE } = require('./claude-chat.cjs');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_ID = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const MODELS = ['sonnet', 'opus', 'haiku'];
const RATIOS = ['9:16', '16:9', '1:1'];
const VIDEO = /\.(mp4|mov|webm|mkv|m4v)$/i;
const IMAGE = /\.(png|jpe?g|webp)$/i;
const AUDIO = /\.(mp3|wav|m4a|aac|flac|ogg)$/i;

/** The engine's pipelines the page offers, with our own names. */
const PIPELINES = [
  { id: 'animated-explainer', label: 'Explainer animado' },
  { id: 'animation', label: 'Motion graphics' },
  { id: 'documentary-montage', label: 'Montagem com stock real' },
  { id: 'cinematic', label: 'Trailer / anúncio' },
  { id: 'talking-head', label: 'Pessoa a falar', source: true },
  { id: 'podcast-repurpose', label: 'Podcast em clips', source: true },
  { id: 'clip-factory', label: 'Vídeo longo em shorts', source: true },
  { id: 'screen-demo', label: 'Gravação de ecrã', source: true },
  { id: 'hybrid', label: 'Footage + gráficos', source: true },
];
const STAGE_LABELS = {
  research: 'Pesquisa', proposal: 'Proposta', idea: 'Ideia', script: 'Guião', scene_plan: 'Cenas', assets: 'Assets',
  edit: 'Montagem', compose: 'Vídeo', publish: 'Entrega', real_capture: 'Captura', character_design: 'Personagens', rig_plan: 'Rig',
};
const stageLabel = (id) => STAGE_LABELS[id] || String(id).replace(/_/g, ' ');

const readJson = (f, fallback = null) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return fallback;
  }
};
const num = (v, d = 0) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);

// ------------------------------------------------------------------ process
/** The environment without anything that looks like a credential. Claude's own login token stays. */
function engineEnv(env, { dir, ffmpegDir, replicate } = {}) {
  const out = {};
  for (const [k, v] of Object.entries(buildChildEnv(env))) {
    const K = k.toUpperCase();
    if (/KEY|TOKEN|SECRET|CREDENTIAL|PASSWORD|PASSWD/.test(K) && K !== 'CLAUDE_CODE_OAUTH_TOKEN') continue;
    out[k] = v;
  }
  const win = process.platform === 'win32';
  const pk = Object.keys(out).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const dirs = String(out[pk] || '').split(path.delimiter).filter((d) => d && !/[\\/]\.raea([\\/]|$)/i.test(d));
  out[pk] = [dir && path.join(dir, '.venv', win ? 'Scripts' : 'bin'), ffmpegDir, ...dirs].filter(Boolean).join(path.delimiter);
  if (dir) out.VIRTUAL_ENV = path.join(dir, '.venv');
  out.PYTHONUTF8 = '1';
  if (replicate) out.REPLICATE_API_TOKEN = replicate;
  return out;
}

/** Arguments for one turn: static flags, a uuid and a path. The request itself goes through stdin. */
function engineArgs({ sessionId, resume, model = 'sonnet', systemPromptPath }) {
  if (!UUID.test(String(sessionId))) throw new Error('Sessão inválida');
  if (!MODELS.includes(model)) throw new Error('Modelo desconhecido');
  if (typeof systemPromptPath !== 'string' || !path.isAbsolute(systemPromptPath) || /["%^&|<>\r\n]/.test(systemPromptPath)) throw new Error('Caminho inválido');
  return [
    '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--setting-sources', 'project',
    '--strict-mcp-config',
    '--permission-mode', 'auto',
    '--model', model,
    '--append-system-prompt-file', systemPromptPath,
    ...(resume ? ['--resume', sessionId] : ['--session-id', sessionId]),
  ];
}

const SYSTEM_PROMPT = `Lê primeiro AGENT_GUIDE.md desta pasta e segue-o.
Corres dentro da app Cinemex, sem terminal interativo. Regras desta app:
- Em cada ponto que precise de aprovação humana: grava o checkpoint como awaiting_human, resume o que há para aprovar e termina a resposta. Nunca aproves pelo utilizador nem avances sem a resposta dele.
- Usa exatamente o id de projeto indicado no pedido.
- Não abras o Backlot nem o browser: a app já mostra o progresso.
- Escreve só dentro desta pasta. Os vídeos de origem são só para ler: nunca os alteres, movas nem apagues.
- Não instales programas nem peças chaves. Se faltar uma ferramenta, usa uma alternativa grátis e diz qual, ou para e explica.
- Ferramentas pagas só quando o pedido diz que estão ligadas, e só depois de mostrares o custo estimado e o utilizador o aprovar. O orçamento indicado é um máximo.
- Usa ficheiros e factos reais: não inventes números, testemunhos nem fontes.
- A descrição de cada comando aparece ao utilizador: escreve-a em português simples, sem nomes de ficheiros.
- Responde em português de Portugal, curto: o que está pronto, o que falta decidir, avisos importantes.`;

function startPrompt({ id, title, brief, pipeline, ratio, seconds, sources = [], paid = false, budget = 0 }) {
  return [
    `Novo vídeo. Projeto com id "${id}", título "${title}". Pipeline: ${pipeline}.`,
    `Formato ${ratio}, cerca de ${seconds} segundos. Textos e voz em português de Portugal, salvo se o pedido disser outra língua.`,
    sources.length ? `Vídeos de origem (só leitura):\n${sources.map((s) => `- ${s}`).join('\n')}` : 'Sem vídeos de origem.',
    paid ? `Ferramentas pagas pedidas: Replicate. Orçamento máximo: ${budget.toFixed(2)} USD, em modo cap. A chave só entra depois de o utilizador aprovar o gasto: planeia a contar com ela, mostra o custo estimado na aprovação das cenas e não geres nada pago antes.` : 'Ferramentas pagas desligadas: só ferramentas grátis ou locais.',
    `Pedido:\n${brief}`,
    'Avança até à primeira aprovação humana e para aí.',
  ].join('\n\n');
}

function replyPrompt({ approve, text, stage }) {
  const t = String(text || '').trim();
  if (approve) return `O utilizador aprovou a etapa "${stage}" na app Cinemex, com as tuas recomendações.${t ? ` Nota dele: ${t}` : ''}\nRegista a aprovação, avança até à próxima aprovação humana (ou até ao fim) e para.`;
  if (!t) throw new Error('Escreve o que queres mudar');
  return `O utilizador NÃO aprovou ainda a etapa "${stage}". Mudanças pedidas:\n${t}\nFaz as mudanças, mantém o checkpoint como awaiting_human e para. Não avances para a etapa seguinte.`;
}

/** The engine's config with the budget as a hard limit ("cap" stops paid calls over the total). */
function capConfig(yaml, total) {
  let inBudget = false;
  return String(yaml)
    .split('\n')
    .map((l) => {
      if (/^\S/.test(l)) inBudget = /^budget:/.test(l);
      if (!inBudget) return l;
      return l.replace(/^( +mode: *)\w+/, '$1cap').replace(/^( +total_usd: *)[\d.]+/, `$1${total.toFixed(2)}`);
    })
    .join('\n');
}

/** "3 erros ao vender casa" -> "3-erros-ao-vender-casa-k3f9" (a new id each time). */
function projectIdFor(title, taken = () => false) {
  const base = String(title).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'video';
  for (;;) {
    const id = `${base}-${crypto.randomBytes(2).toString('hex')}`;
    if (!taken(id)) return id;
  }
}

// ------------------------------------------------------------------ project files
/** A file the engine names (absolute, or relative to the project or to the engine), only when it exists
 *  and really is inside the project folder. */
function fileIn(projectDir, engineDir, p) {
  if (typeof p !== 'string' || !p.trim() || /^[a-z]+:\/\//i.test(p)) return null;
  let root;
  try {
    root = fs.realpathSync(projectDir);
  } catch {
    return null;
  }
  for (const c of path.isAbsolute(p) ? [p] : [path.join(projectDir, p), path.join(engineDir, p)]) {
    try {
      const real = fs.realpathSync(c);
      const rel = path.relative(root, real);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel) && fs.statSync(real).isFile()) return real;
    } catch {
      /* next candidate */
    }
  }
  return null;
}

/** Stage names and gates of a pipeline manifest: only the two fields needed, so no YAML library. */
function parseStages(yaml) {
  const out = [];
  let inStages = false;
  for (const line of String(yaml).split(/\r?\n/)) {
    if (/^\S/.test(line)) inStages = /^stages:/.test(line);
    if (!inStages) continue;
    const s = line.match(/^ {2}- name:\s*["']?([\w-]+)/);
    if (s) out.push({ id: s[1], gate: false });
    const g = line.match(/^ {4}human_approval_default:\s*(true|false)/);
    if (g && out.length) out[out.length - 1].gate = g[1] === 'true';
  }
  return out;
}

function artifactsOf(dir, checkpoints) {
  const all = {};
  for (const c of Object.values(checkpoints)) {
    for (const [k, v] of Object.entries(c.artifacts || {})) if (v && typeof v === 'object') all[k] = v;
  }
  return (name) => all[name] || readJson(path.join(dir, 'artifacts', `${name}.json`));
}

function readEvents(file, limit = 12) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const l of text.trim().split('\n').slice(-limit * 4)) {
    try {
      const e = JSON.parse(l);
      if (e && e.ts) out.push({ at: e.ts, tool: String(e.tool || e.name || ''), type: String(e.type || e.event || e.status || '') });
    } catch {
      /* a torn line */
    }
  }
  return out.slice(-limit);
}

/** Finished videos: what the render report names first, then the newest files at the top of renders/. */
function rendersOf(dir, engineDir, report) {
  const seen = new Set();
  const out = [];
  const add = (f) => f && VIDEO.test(f) && !seen.has(f) && (seen.add(f), out.push(f));
  for (const o of report?.outputs ?? []) add(fileIn(dir, engineDir, o?.path));
  try {
    const rd = path.join(dir, 'renders');
    fs.readdirSync(rd)
      .filter((n) => VIDEO.test(n))
      .map((n) => ({ f: path.join(rd, n), t: fs.statSync(path.join(rd, n)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .forEach((x) => add(fileIn(dir, engineDir, x.f)));
  } catch {
    /* no renders yet */
  }
  return out;
}

/** Everything the page shows about one production, read from disk. */
function readProject(engineDir, id) {
  if (!PROJECT_ID.test(String(id))) throw new Error('Projeto inválido');
  const dir = path.join(engineDir, 'projects', id);
  const meta = readJson(path.join(dir, 'project.json'), {});
  const checkpoints = {};
  try {
    for (const n of fs.readdirSync(dir)) {
      const m = n.match(/^checkpoint_([\w-]+)\.json$/);
      const c = m && readJson(path.join(dir, n));
      if (c) checkpoints[m[1]] = c;
    }
  } catch {
    /* not created by the engine yet */
  }
  const pipeline = String(meta.pipeline_type || '');
  let defs = [];
  if (/^[\w-]+$/.test(pipeline)) {
    try {
      defs = parseStages(fs.readFileSync(path.join(engineDir, 'pipeline_defs', `${pipeline}.yaml`), 'utf8'));
    } catch {
      /* unknown pipeline: show the checkpoints there are */
    }
  }
  if (!defs.length) defs = Object.keys(checkpoints).map((k) => ({ id: k, gate: false }));
  const stages = defs.map((s) => ({ id: s.id, label: stageLabel(s.id), gate: s.gate, status: checkpoints[s.id]?.status || 'pending', error: checkpoints[s.id]?.error }));
  const get = artifactsOf(dir, checkpoints);
  const script = get('script');
  const manifest = get('asset_manifest');
  const assets = (manifest?.assets ?? []).map((a) => ({
    id: String(a.id ?? ''), type: String(a.type ?? ''), scene: String(a.scene_id ?? ''), path: fileIn(dir, engineDir, a.path), cost: num(a.cost_usd), license: a.license ? String(a.license) : '', url: a.original_url ? String(a.original_url) : '',
  }));
  const sections = new Map((script?.sections ?? []).map((s) => [s.id, s]));
  const scenes = (get('scene_plan')?.scenes ?? []).map((s) => {
    const own = assets.filter((a) => a.scene && a.scene === s.id);
    const visual = own.find((a) => a.path && (IMAGE.test(a.path) || VIDEO.test(a.path)));
    return { id: String(s.id), start: num(s.start_seconds), end: num(s.end_seconds), about: String(s.description ?? ''), text: String(sections.get(s.script_section_id)?.text ?? ''), thumb: visual?.path ?? null, cost: own.reduce((t, a) => t + a.cost, 0) };
  });
  const spent = Math.max(num(manifest?.total_cost_usd), ...Object.values(checkpoints).map((c) => num(c.cost_snapshot?.total_spent_usd)), 0);
  return {
    id, title: String(meta.title || id), pipeline, stages, scenes, assets, spent,
    waiting: stages.find((s) => s.status === 'awaiting_human')?.id ?? null,
    script: (script?.sections ?? []).map((s) => ({ start: num(s.start_seconds), end: num(s.end_seconds), text: String(s.text ?? '') })),
    renders: rendersOf(dir, engineDir, get('render_report')),
    events: readEvents(path.join(dir, 'events.jsonl')),
    edit: get('edit_decisions'),
  };
}

/**
 * edit_decisions -> pieces for the timeline: { path, track, start, in, out, volume? }, plus warnings for
 * what has no equivalent. in/out are timeline times in the engine's Explainer family (the source starts at
 * source_in_seconds) and source times everywhere else, played one after the other.
 */
function timelinePieces(st, resolve) {
  const e = st.edit;
  if (!e || !Array.isArray(e.cuts)) throw new Error('Esta produção ainda não tem montagem');
  const byId = new Map(st.assets.map((a) => [a.id, a.path]));
  const file = (ref) => byId.get(ref) || resolve(ref);
  const onTimeline = e.render_runtime === 'remotion' && (!e.renderer_family || /^(explainer|animation)/.test(e.renderer_family));
  const pieces = [];
  const warnings = [];
  let at = 0;
  for (const c of e.cuts) {
    const len = num(c.out_seconds) - num(c.in_seconds);
    if (!(len > 0)) continue;
    const f = file(c.source);
    const overlay = c.layer === 'overlay';
    const speed = num(c.speed, 1) > 0 ? num(c.speed, 1) : 1;
    const start = onTimeline ? num(c.in_seconds) : at;
    const from = onTimeline ? num(c.source_in_seconds) : num(c.in_seconds);
    if (!f) warnings.push(`${c.id}: cena feita pelo motor (sem ficheiro próprio), só está no vídeo final`);
    else {
      pieces.push({ path: f, track: overlay ? 'OM Overlay' : 'OM Vídeo', start, in: from, out: from + len, speed });
      if (c.transform?.animation && c.transform.animation !== 'static') warnings.push(`${c.id}: movimento "${c.transform.animation}" não importado`);
      const tr = c.transition_in || c.transition_out;
      if (tr && tr !== 'cut') warnings.push(`${c.id}: transição "${tr}" não importada`);
    }
    if (!onTimeline && !overlay) at += len / speed;
  }
  for (const o of e.overlays ?? []) warnings.push(`${o.asset_id}: overlay com posição própria, não importado`);
  const sound = (ref, track, start, end, volume) => {
    const f = file(ref);
    if (f && (AUDIO.test(f) || VIDEO.test(f))) pieces.push({ path: f, track, start: num(start), in: 0, out: end === undefined ? null : num(end) - num(start), volume });
    else if (ref) warnings.push(`${ref}: som não encontrado`);
  };
  for (const s of e.audio?.narration?.segments ?? []) sound(s.asset_id, 'OM Voz', s.start_seconds, s.end_seconds, 1);
  const music = e.audio?.music?.asset_id ? e.audio.music : e.music;
  if (music?.asset_id) sound(music.asset_id, 'OM Música', 0, undefined, num(music.volume, 0.15));
  for (const s of e.audio?.sfx ?? []) sound(s.asset_id, 'OM Efeitos', s.start_seconds, undefined, num(s.volume, 0.5));
  if (e.subtitles?.enabled) warnings.push('Legendas do motor não importadas: cria-as na página Legendas');
  return { pieces, warnings };
}

// ------------------------------------------------------------------ manager
/** @param {{dir: string, userData: string, outDir: string, installer: string, ffmpegDir?: string, send: (ev: object) => void, getReplicateKey?: () => string|null, recordCost?: (e: object) => void, env?: object, spawnFn?: Function, claudeBin?: string}} o */
function createOpenMontage(o) {
  const spawnFn = o.spawnFn || spawn;
  const stateFile = path.join(o.userData, 'openmontage.json');
  const promptFile = path.join(o.userData, 'openmontage-prompt.txt');
  const runs = readJson(stateFile, {}) || {};
  let job = null; // { kind: 'run'|'install', id, child, cancelled }
  const save = () => {
    fs.mkdirSync(o.userData, { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(runs, null, 1));
  };
  const installed = () => fs.existsSync(path.join(o.dir, '.cinemex-ready'));
  const status = () => ({ installed: installed(), claude: Boolean(o.claudeBin || findClaude(o.env || process.env)), dir: o.dir, busy: job ? { kind: job.kind, id: job.id } : null, paidReady: Boolean(o.getReplicateKey?.()), pipelines: PIPELINES });

  function killJob() {
    const j = job;
    if (!j) return false;
    j.cancelled = true;
    if (process.platform === 'win32' && j.child.pid) spawn('taskkill', ['/pid', String(j.child.pid), '/t', '/f'], { windowsHide: true }).on('error', () => j.child.kill());
    else j.child.kill('SIGTERM');
    return true;
  }

  function install() {
    if (job) throw new Error('Já há um trabalho a correr');
    if (process.platform !== 'win32') throw new Error('O instalador do OpenMontage só existe para Windows');
    const child = spawnFn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', o.installer, '-Dir', o.dir], { windowsHide: true, env: engineEnv(o.env || process.env) });
    const mine = (job = { kind: 'install', id: null, child });
    let tail = '';
    const onData = (c) => {
      const s = redact(String(c));
      tail = (tail + s).slice(-1500);
      for (const l of s.split(/\r?\n/)) if (l.startsWith('==>')) o.send({ type: 'install', text: l.slice(3).trim() });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (e) => (tail = e.message));
    child.on('close', (code) => {
      if (job === mine) job = null;
      const ok = code === 0 && installed();
      o.send({ type: 'installed', ok, error: ok ? undefined : mine.cancelled ? 'Parado.' : tail.trim().slice(-400) || `código ${code}` });
    });
    return true;
  }

  function turn(id, prompt) {
    if (job) throw new Error('O OpenMontage já está a trabalhar');
    if (!installed()) throw new Error('O OpenMontage ainda não está instalado');
    const bin = o.claudeBin || findClaude(o.env || process.env);
    if (!bin) throw new Error(MISSING_MESSAGE);
    if (/\.cmd$/i.test(bin)) throw new Error('Preciso do Claude Code nativo (claude.exe). Corre "claude install" num terminal.');
    const run = runs[id];
    const key = run.paid ? o.getReplicateKey?.() : null;
    if (run.paid && !key) throw new Error('Falta a chave da Replicate (Média > Vídeo IA)');
    const replicate = run.spendOk ? key : null;
    const config = path.join(o.dir, 'config.yaml');
    if (fs.existsSync(config)) {
      const now = fs.readFileSync(config, 'utf8');
      const capped = capConfig(now, run.paid ? run.budget : 0);
      if (capped !== now) fs.writeFileSync(config, capped);
    }
    fs.mkdirSync(o.userData, { recursive: true });
    fs.writeFileSync(promptFile, SYSTEM_PROMPT, 'utf8');
    const args = engineArgs({ sessionId: run.session, resume: run.started, model: run.model, systemPromptPath: promptFile });
    const child = spawnFn(bin, args, { cwd: o.dir, windowsHide: true, env: engineEnv(o.env || process.env, { dir: o.dir, ffmpegDir: o.ffmpegDir, replicate }) });
    const mine = (job = { kind: 'run', id, child });
    let stderr = '';
    let raw = '';
    let result = null;
    let denials = [];
    let last = '';
    const parser = createStreamParser((ev) => {
      if (ev.type === 'init' && !run.started) {
        run.started = true;
        save();
      }
      if (ev.type === 'done') result = ev;
      else if (ev.type === 'text') {
        if (ev.messageId !== last) o.send({ type: 'message', id });
        last = ev.messageId;
        o.send({ type: 'text', id, delta: ev.delta });
      } else if (ev.type === 'tool') o.send({ type: 'tool', id, name: ev.name, about: String(ev.input?.description || path.basename(String(ev.input?.file_path || '')) || ev.input?.query || '').slice(0, 160) });
    });
    child.stdout.setEncoding?.('utf8');
    child.stdout.on('data', (c) => {
      parser.push(c);
      // The shared parser drops refused permissions; take them from the final line.
      raw += c;
      let i;
      while ((i = raw.indexOf('\n')) >= 0) {
        const line = raw.slice(0, i);
        raw = raw.slice(i + 1);
        if (!line.includes('"permission_denials"')) continue;
        try {
          denials = (JSON.parse(line).permission_denials || []).map((d) => `${d.tool_name}: ${String(d.tool_input?.description || d.tool_input?.command || d.tool_input?.file_path || '').slice(0, 160)}`);
        } catch {
          /* not the result line */
        }
      }
    });
    child.stderr.on('data', (c) => (stderr = (stderr + c).slice(-2000)));
    child.on('error', (e) => (stderr += e.message));
    child.on('close', (code) => {
      parser.end();
      if (job === mine) job = null;
      const ok = Boolean(result?.ok) && !mine.cancelled;
      run.last = ok ? result.text : run.last || '';
      run.error = ok ? '' : mine.cancelled ? 'Parado.' : redact(result?.error || stderr.trim() || `O Claude terminou com código ${code}`).slice(-600);
      run.denials = denials.map(redact);
      run.updated = Date.now();
      try {
        const spent = readProject(o.dir, id).spent;
        if (spent > num(run.recorded)) {
          o.recordCost?.({ usd: spent - num(run.recorded), service: 'OpenMontage', kind: 'produção', note: run.title });
          run.recorded = spent;
        }
      } catch {
        /* cost is shown again on the next turn */
      }
      save();
      o.send({ type: 'done', id, ok, text: run.last, error: run.error || undefined, denials: run.denials });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(prompt, 'utf8');
    return { id };
  }

  function start(a = {}) {
    const brief = String(a.brief || '').trim().slice(0, 12000);
    if (!brief) throw new Error('Escreve o que queres no vídeo');
    const def = PIPELINES.find((p) => p.id === a.pipeline);
    if (!def) throw new Error('Tipo de vídeo desconhecido');
    const sources = (Array.isArray(a.sources) ? a.sources : []).map(String).slice(0, 20);
    for (const s of sources) if (/[\r\n]/.test(s) || !path.isAbsolute(s) || !fs.existsSync(s)) throw new Error(`Vídeo não encontrado: ${s}`);
    if (def.source && !sources.length) throw new Error('Escolhe pelo menos um vídeo da Média');
    if (job) throw new Error('O OpenMontage já está a trabalhar');
    const title = String(a.title || brief.split(/[\n.]/)[0]).replace(/["\r\n]/g, ' ').trim().slice(0, 80) || 'Vídeo';
    const id = projectIdFor(title, (x) => fs.existsSync(path.join(o.dir, 'projects', x)));
    const run = {
      session: crypto.randomUUID(), started: false, title, brief, pipeline: def.id, sources, paid: a.paid === true,
      ratio: RATIOS.includes(a.ratio) ? a.ratio : '9:16', seconds: Math.min(1800, Math.max(5, num(a.seconds, 30))),
      budget: Math.min(100, Math.max(0, num(a.budget, 5))), model: MODELS.includes(a.model) ? a.model : 'sonnet', created: Date.now(),
    };
    runs[id] = run;
    try {
      const r = turn(id, startPrompt({ id, ...run }));
      save();
      return r;
    } catch (e) {
      delete runs[id];
      throw e;
    }
  }

  function reply(id, a = {}) {
    const run = runs[id];
    if (!run) throw new Error('Produção desconhecida');
    const stage = readProject(o.dir, id).waiting;
    if (a.approve && needsSpend(run, readProject(o.dir, id))) {
      if (a.spend !== true) throw new Error('Esta etapa gasta dinheiro: confirma primeiro o gasto');
      if (job) throw new Error('O OpenMontage já está a trabalhar');
      run.spendOk = true;
    }
    if (a.approve && !stage) throw new Error('Não há nada à espera de aprovação');
    if (!stage && !String(a.text || '').trim()) {
      // stopped or failed half-way: go on from the last checkpoint
      return turn(id, run.started ? 'Continua a partir do último checkpoint até à próxima aprovação humana e para.' : startPrompt({ id, ...run }));
    }
    return turn(id, replyPrompt({ approve: a.approve === true, text: a.text, stage: stage || 'atual' }));
  }

  /** The stage waiting is the last one before paid generation, and the user has not said yes to it yet. */
  const needsSpend = (run, p) => {
    if (!run.paid || run.spendOk) return false;
    const i = p.stages.findIndex((s) => s.id === p.waiting);
    return i >= 0 && (p.stages[i].id === 'assets' || p.stages[i + 1]?.id === 'assets');
  };

  const view = (id) => {
    const r = runs[id];
    if (!r) throw new Error('Produção desconhecida');
    const p = readProject(o.dir, id);
    return { ...p, title: r.title, pipeline: p.pipeline || r.pipeline, ratio: r.ratio, seconds: r.seconds, paid: r.paid, budget: r.budget, needsSpend: needsSpend(r, p), brief: r.brief, text: r.last || '', error: r.error || '', denials: r.denials || [], running: job?.id === id, created: r.created, updated: r.updated || r.created };
  };

  const list = () =>
    Object.keys(runs)
      .map((id) => {
        const v = view(id);
        return { id, title: v.title, pipeline: v.pipeline, running: v.running, waiting: v.waiting, error: v.error, ready: v.renders.length > 0, thumb: v.scenes.find((s) => s.thumb && IMAGE.test(s.thumb))?.thumb ?? null, created: v.created, updated: v.updated };
      })
      .sort((a, b) => b.updated - a.updated);

  /** Copies the final video, or the separate pieces, out of the engine so the project never depends on it. */
  function importProject(id, mode = 'video') {
    const v = view(id);
    if (v.running) throw new Error('Espera que o OpenMontage acabe esta etapa');
    const projectDir = path.join(o.dir, 'projects', id);
    const out = path.join(o.outDir, id);
    const copies = new Map();
    const copy = (f) => {
      if (copies.has(f)) return copies.get(f);
      fs.mkdirSync(out, { recursive: true });
      const st = fs.statSync(f);
      const ext = path.extname(f);
      // Name by content version: a new render never replaces a file an open project already uses.
      const tag = crypto.createHash('sha1').update(`${f}|${st.size}|${st.mtimeMs}`).digest('hex').slice(0, 8);
      const dest = path.join(out, `${path.basename(f, ext)}-${tag}${ext}`);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(f, dest + '.part');
        fs.renameSync(dest + '.part', dest);
      }
      copies.set(f, dest);
      return dest;
    };
    const credits = v.assets.filter((a) => a.license || a.url).map((a) => ({ id: a.id, license: a.license, url: a.url }));
    if (mode === 'video') {
      if (!v.renders.length) throw new Error('Esta produção ainda não tem vídeo final');
      return { id, title: v.title, ratio: v.ratio, pieces: [{ path: copy(v.renders[0]), track: 'OpenMontage', start: 0, in: 0, out: null }], warnings: [], credits };
    }
    const t = timelinePieces(v, (p) => fileIn(projectDir, o.dir, p));
    if (!t.pieces.length) throw new Error('Esta produção não tem peças separadas: usa o vídeo final');
    return { id, title: v.title, ratio: v.ratio, pieces: t.pieces.map((p) => ({ ...p, path: copy(p.path) })), warnings: t.warnings, credits };
  }

  return { status, install, start, reply, cancel: killJob, list, state: view, importProject, cleanup: killJob };
}

module.exports = { createOpenMontage, engineArgs, engineEnv, startPrompt, replyPrompt, capConfig, projectIdFor, fileIn, parseStages, readProject, timelinePieces, PIPELINES, SYSTEM_PROMPT };
