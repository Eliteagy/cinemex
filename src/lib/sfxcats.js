// Sound-effect categories of the Efeitos library, in Portuguese. Three sources share them:
//   Cinemex's own synthesised sounds (no category -> 'cinemex'),
//   the SFX Kit (wyzowl, CC0; its category ids are used as they are),
//   the earshot bank (Leonxlnx/earshot, MIT; its 43 recipe families are folded into the kit's
//   categories, so a "whoosh" is one chip whichever pack it comes from).

/** Chip order and labels. */
export const SFX_CATS = {
  cinemex: 'Cinemex', whooshes: 'Whooshes', 'swishes-and-zips': 'Swishes', swipes: 'Swipes', 'reverse-whooshes': 'Whoosh inverso', 'risers-and-fallers': 'Risers', 'bounce-spin-zoom': 'Zoom e mola',
  impacts: 'Impactos', 'cinematic-hits': 'Hits de cinema', 'booms-and-bass': 'Booms e graves', pops: 'Pops', 'appear-and-vanish': 'Aparecer', 'shape-changes': 'Formas', interface: 'Interface',
  glitch: 'Glitch', keyboard: 'Teclado', 'writing-and-drawing': 'Escrever', phone: 'Telemóvel', mechanical: 'Mecânico', foley: 'Foley', 'everyday-props': 'Objetos', notifications: 'Notificações', tones: 'Tons',
  shimmers: 'Brilhos', 'logo-stings': 'Logo', celebration: 'Festa', time: 'Tempo', money: 'Dinheiro', digital: 'Digital', data: 'Números',
};

/** earshot family -> library category. */
export const EARSHOT_CATS = {
  click: 'interface', pro_click: 'interface', tap: 'interface', pro_tap: 'interface', toggle: 'interface', hover_tick: 'interface', pro_hover_tick: 'interface',
  glitch: 'glitch', pro_glitch: 'glitch',
  whoosh_big: 'whooshes', whoosh_fast: 'whooshes', pro_whoosh_big: 'whooshes',
  swish: 'swishes-and-zips', pro_zip: 'swishes-and-zips', swipe: 'swipes', reverse_swell: 'reverse-whooshes',
  riser: 'risers-and-fallers', pro_riser: 'risers-and-fallers', downlifter: 'risers-and-fallers',
  impact: 'impacts', pro_impact: 'impacts', cut_hit: 'impacts', sub_drop: 'booms-and-bass', pro_sub_drop: 'booms-and-bass',
  pop: 'pops', ui_pop: 'pops', pro_pop: 'pops', pro_pop_in: 'pops', drip: 'pops',
  notify: 'notifications', pro_notify: 'notifications', shimmer: 'shimmers', pro_shimmer: 'shimmers',
  logo_sting: 'logo-stings', pro_logo_sting: 'logo-stings',
  typing_key: 'keyboard', pro_typing_key: 'keyboard', pro_typing_run: 'keyboard',
  mallet: 'tones', pluck: 'tones', knock: 'foley', shutter: 'mechanical',
};

/** earshot "fit" sounds (fitted from CC0 recordings) go by their first cue kind. */
const FIT_KINDS = [
  [/^(whoosh|swish)/, 'whooshes'], [/^key/, 'keyboard'], [/^pop/, 'pops'], [/^bell/, 'tones'], [/^hit/, 'impacts'],
  [/^land/, 'foley'], [/^(click|snap|tick)/, 'interface'],
];

/** Library category of a sound (one of SFX_CATS' keys). */
export function sfxCategory(x) {
  const c = String(x?.category || '');
  if (!c) return 'cinemex';
  if (c in SFX_CATS) return c;
  if (c in EARSHOT_CATS) return EARSHOT_CATS[c];
  if (c === 'fit') {
    const kind = (x.tags ?? []).find((t) => t !== 'earshot') ?? '';
    for (const [re, cat] of FIT_KINDS) if (re.test(kind)) return cat;
    return 'foley';
  }
  return 'cinemex';
}

/** Pack a sound comes from, for the small label in the list. */
export function sfxPack(x) {
  const id = String(x?.id || '');
  if (id.startsWith('kit:earshot-')) return 'earshot';
  if (id.startsWith('kit:')) return 'SFX Kit';
  return 'Cinemex';
}
