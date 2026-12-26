// Which AI works behind G1. "auto" starts with Claude and moves on when one is missing or used up.
export const ORDER = ['claude', 'gpt', 'gemini'];
const REST_MS = 10 * 60_000;

/** Engines to try, in order. down = engine -> time it last failed; installed = engine -> false when not on this PC. */
export function enginesFor(choice, installed = {}, down = {}, now = Date.now()) {
  if (ORDER.includes(choice)) return [choice];
  const here = ORDER.filter((e) => installed[e] !== false);
  const fresh = here.filter((e) => !(now - (down[e] ?? -Infinity) < REST_MS));
  return fresh.length ? [...fresh, ...here.filter((e) => !fresh.includes(e))] : here.length ? here : ORDER.slice(0, 1);
}

const LIMIT = /limit|quota|429|529|overloaded|rate.?limit|too many|credit|billing|capacity|unavailable|esgotad|limite/i;
/** Can another engine take this request? Never after a stop, and never once this one has touched the project. */
export function shouldMoveOn({ code, error, usedTools }) {
  if (usedTools || code === 'cancelled') return false;
  return code === 'missing' || code === 'auth' || code === 'timeout' || LIMIT.test(String(error ?? ''));
}

/** Another engine did the last turn: this one gets the end of the conversation with the request. */
export function withRecap(text, messages) {
  const recent = messages.filter((m) => m.text).slice(-6).map((m) => `${m.role === 'user' ? 'Gui' : 'G1'}: ${m.text.slice(0, 400)}`);
  return recent.length ? `[Conversa até agora]\n${recent.join('\n')}\n\n[Pedido novo]\n${text}` : text;
}

/** Tools that need a click when the request was spoken: they write files, spend money or lose work. */
export const CLICK_TOOLS = {
  export_video: 'Exportar o vídeo',
  export_srt: 'Guardar um ficheiro de legendas',
  youtube_shorts: 'Exportar shorts',
  make_shorts: 'Criar shorts',
  save_project: 'Guardar o projeto',
  open_project: 'Abrir outro projeto',
  import_capcut: 'Importar um projeto do CapCut',
  remove_track: 'Apagar uma pista',
  delete_caption_style: 'Apagar um estilo de legendas',
  ai_video_generate: 'Gerar vídeo com IA (pago)',
  dub_captions: 'Dobrar o vídeo (pode ser pago)',
  generate_voice: 'Gerar voz (pode ser pago)',
  start_pipeline: 'Começar um vídeo automático',
  approve_stage: 'Aprovar uma etapa',
  openmontage_start: 'Começar um vídeo no OpenMontage',
  openmontage_reply: 'Responder ao OpenMontage',
};

const DONE = {
  split_clip: ['Clip cortado', 'cortes feitos'], delete_clip: ['Clip apagado', 'clips apagados'], trim_clip: ['Clip aparado', 'clips aparados'], move_clip: ['Clip movido', 'clips movidos'],
  add_clip: ['Clip na timeline', 'clips na timeline'], add_text: ['Texto criado', 'textos criados'], auto_captions: ['Legendas criadas'], set_caption_style: ['Estilo das legendas mudado'],
  cut_silences: ['Pausas cortadas'], cut_breaths: ['Pausas cortadas'], ripple_delete_range: ['Troço apagado', 'troços apagados'], set_color: ['Cor ajustada'], auto_color: ['Cor corrigida'],
  set_audio: ['Som ajustado'], add_music: ['Música posta'], add_sfx: ['Efeito sonoro posto', 'efeitos sonoros postos'], set_speed: ['Velocidade mudada'], set_transition: ['Transição posta', 'transições postas'],
  animate_clip: ['Animação posta', 'animações postas'], set_keyframe: ['Keyframe posto', 'keyframes postos'], set_canvas: ['Formato mudado'], update_clip: ['Clip ajustado', 'clips ajustados'],
  export_video: ['Vídeo exportado'], save_project: ['Projeto guardado'], add_marker: ['Marcador posto', 'marcadores postos'], add_effect: ['Efeito posto', 'efeitos postos'], apply_effect: ['Efeito posto', 'efeitos postos'],
  import_media: ['Ficheiros importados'], seek: ['Agulha movida'], show_page: ['Página aberta'], polish_edit: ['Edição polida'], auto_edit: ['Edição automática feita'],
};
const QUIET = /^(get_|list_|find_|check_|review_|estimate_|search_|detect_|.*_status$)/;

/** Tool chips -> short lines for the panel ("3 cortes feitos"). */
export function doneLines(tools) {
  const groups = new Map();
  for (const t of tools) {
    if (QUIET.test(t.tool)) continue;
    const k = `${t.tool}|${t.ok === undefined ? 'run' : t.ok}`;
    const g = groups.get(k) ?? { id: t.id, tool: t.tool, area: t.area, ok: t.ok, n: 0 };
    g.n++;
    groups.set(k, g);
  }
  return [...groups.values()].map((g) => {
    const [one, many] = DONE[g.tool] ?? [`${g.area[0].toUpperCase()}${g.area.slice(1)}: ${g.tool.replace(/_/g, ' ')}`];
    return { id: g.id, ok: g.ok, text: g.ok === false ? CLICK_TOOLS[g.tool] ? `Não feito: ${CLICK_TOOLS[g.tool].toLowerCase()}` : `Não resultou: ${g.area}` : g.n > 1 && many ? `${g.n} ${many}` : one };
  });
}
