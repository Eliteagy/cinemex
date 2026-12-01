// "Verificar antes de publicar" (idea from Eight Senses' Viral Check): the reel as the AI sees it
// (what is said and when, what is on screen, the cuts, the sound) and the prompt that scores it.
// Plain ESM, shared by the Deliver page and the tests.

const r1 = (n) => Math.round(n * 10) / 10;
const speedOf = (c) => (c.speed && c.speed > 0 ? c.speed : 1);
const durOf = (c) => (c.out - c.in) / speedOf(c);

/** A compact text picture of the timeline: captions with times, cuts, graphics, music, length. */
export function reelSummary(project) {
  const tracks = project.tracks || [];
  const len = Math.max(0, ...tracks.flatMap((t) => t.clips.map((c) => c.start + durOf(c))));
  const texts = tracks.filter((t) => t.kind !== 'audio').flatMap((t) => t.clips.filter((c) => typeof c.text === 'string' && !c.mediaId));
  const captions = texts.filter((c) => !c.graphic).sort((a, b) => a.start - b.start).map((c) => `${r1(c.start)}s ${String(c.text).replace(/\s+/g, ' ').trim()}`);
  const graphics = texts.filter((c) => c.graphic).map((c) => `${r1(c.start)}s ${c.graphic.kind}: ${String(c.text || '').slice(0, 60)}`);
  const motions = tracks.flatMap((t) => t.clips.filter((c) => c.motion).map((c) => `${r1(c.start)}s motion ${c.motion.tpl}`));
  const main = tracks.find((t) => t.kind === 'video' && t.clips.some((c) => c.mediaId && !c.motion));
  const cuts = main ? main.clips.filter((c) => c.mediaId).map((c) => r1(c.start)).sort((a, b) => a - b) : [];
  const music = tracks.some((t) => t.kind === 'audio' && /m[uú]sica|music/i.test(t.name) && t.clips.length);
  const sfx = tracks.filter((t) => t.kind === 'audio' && /sfx|efeitos/i.test(t.name)).reduce((n, t) => n + t.clips.length, 0);
  return {
    length: r1(len),
    format: `${project.canvas?.w}x${project.canvas?.h}`,
    captions,
    graphics: [...graphics, ...motions],
    cuts,
    music,
    sfx,
  };
}

export function viralPrompt(s, { niche = '', goal = '' } = {}) {
  return `És um estratega de Reels/TikTok/Shorts muito exigente. Avalia este reel ANTES de ser publicado.
${niche ? `Nicho / cliente: ${niche}\n` : ''}${goal ? `Objetivo: ${goal}\n` : ''}Duração: ${s.length} s · formato ${s.format} · música: ${s.music ? 'sim' : 'não'} · efeitos sonoros: ${s.sfx}
Cortes (início de cada plano, s): ${s.cuts.join(', ') || 'nenhum'}
Grafismos/motions: ${s.graphics.join(' | ') || 'nenhum'}
Legendas (o que é dito, com o segundo):
${s.captions.join('\n') || '(sem legendas)'}

Responde SÓ com JSON, em português de Portugal:
{"score": 0-100 (honesto: a maioria fica entre 45 e 75),
 "swipe": {"second": segundo em que a maioria faz scroll, "why": "porquê, numa frase"},
 "hook": {"current": "o gancho atual em poucas palavras", "verdict": "forte|médio|fraco", "better": ["3 ganchos novos, máx. 10 palavras cada"]},
 "fixes": [{"at": segundo, "fix": "correção concreta (cortar, encurtar, pôr texto, mudar ordem, zoom, efeito)"}] (3 a 6, por ordem de impacto),
 "retention": ["2-4 observações sobre ritmo, duração e clareza"],
 "caption": "texto para a publicação (2-4 linhas + 3-5 hashtags)",
 "cta": "chamada à ação curta para o fim"}`;
}

/** Keeps a well-formed report (numbers clamped, lists trimmed); null when unusable. */
export function cleanViral(j, length = 60) {
  if (!j || typeof j !== 'object') return null;
  const num = (v, lo, hi) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : null);
  const str = (v, n = 300) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const score = num(j.score, 0, 100);
  if (score === null) return null;
  return {
    score: Math.round(score),
    swipe: { second: num(j.swipe?.second, 0, Math.max(1, length)) ?? 0, why: str(j.swipe?.why) },
    hook: { current: str(j.hook?.current, 160), verdict: ['forte', 'médio', 'fraco'].includes(j.hook?.verdict) ? j.hook.verdict : 'médio', better: (Array.isArray(j.hook?.better) ? j.hook.better : []).map((x) => str(x, 120)).filter(Boolean).slice(0, 5) },
    fixes: (Array.isArray(j.fixes) ? j.fixes : []).map((f) => ({ at: num(f?.at, 0, Math.max(1, length)) ?? 0, fix: str(f?.fix) })).filter((f) => f.fix).slice(0, 8),
    retention: (Array.isArray(j.retention) ? j.retention : []).map((x) => str(x)).filter(Boolean).slice(0, 6),
    caption: str(j.caption, 1200),
    cta: str(j.cta, 160),
  };
}
