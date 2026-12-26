// The app's accent colour (the Gui's choice in Definições, yellow by default): the interface reads
// the --accent tokens, so changing them here recolours buttons, sliders and selections at once. Kept in localStorage on this computer.

export const ACCENTS: { name: string; hex: string }[] = [
  { name: 'Amarelo', hex: '#ffd21f' },
  { name: 'Azul', hex: '#2b72e6' },
  { name: 'Ciano', hex: '#0fb5d4' },
  { name: 'Verde', hex: '#22b35e' },
  { name: 'Laranja', hex: '#f07a1a' },
  { name: 'Vermelho', hex: '#e5383b' },
  { name: 'Rosa', hex: '#ec4899' },
  { name: 'Roxo', hex: '#8b5cf6' },
  { name: 'Lilás', hex: '#b48cff' },
  { name: 'Branco', hex: '#e8e8ea' },
];
export const DEFAULT_ACCENT = ACCENTS[0]!.hex;
const KEY = 'cinemex.accent';

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0) as [number, number, number];
}
const hexOf = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;

export function applyAccent(hex: string) {
  if (!/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(hex)) hex = DEFAULT_ACCENT;
  const c = rgb(hex);
  const hi = hexOf(c.map((v) => v + (255 - v) * 0.2));
  // Light colours (yellow, white) need dark text on top.
  const lum = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  const s = document.documentElement.style;
  s.setProperty('--accent', hex);
  s.setProperty('--accent-hi', hi);
  s.setProperty('--accent-rgb', c.join(', '));
  s.setProperty('--accent-ink', lum > 0.62 ? '#111114' : '#ffffff');
  s.setProperty('--accent-soft', `rgba(${c.join(', ')}, 0.14)`);
  s.setProperty('--accent-glow', `rgba(${c.join(', ')}, 0.42)`);
}

/** The v3 look (docs/design/editor-v3-PLAN.md) starts once with its own choices: yellow, flat black
 *  and the Estúdio layout. After that, whatever is picked in Definições stays. */
export function startV3Look() {
  try {
    if (localStorage.getItem('cinemex.look') === 'v3') return;
    localStorage.removeItem(KEY);
    localStorage.removeItem('cinemex.tab.edit.layout');
    localStorage.setItem('cinemex.glass', 'off');
    localStorage.setItem('cinemex.look', 'v3');
  } catch {
    /* private mode: the defaults apply anyway */
  }
}

export function savedAccent(): string {
  try {
    return localStorage.getItem(KEY) || DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}

export function setAccent(hex: string) {
  applyAccent(hex);
  try {
    localStorage.setItem(KEY, hex);
  } catch {
    /* private mode: the colour still applies until the app closes */
  }
}

/** Cristal look (Apple Liquid Glass): off by default since v3, switched on in Definições. */
export function savedGlass(): boolean {
  try {
    return localStorage.getItem('cinemex.glass') === 'on';
  } catch {
    return false;
  }
}

export function setGlass(on: boolean, save = true) {
  document.body.classList.toggle('glass', on);
  if (!save) return;
  try {
    localStorage.setItem('cinemex.glass', on ? 'on' : 'off');
  } catch {
    /* private mode */
  }
}

/** Colours of the timeline clips by kind (Definições > Cores da timeline). */
export const TL_KINDS: { k: 'video' | 'voice' | 'music' | 'fx' | 'caption'; label: string; def: string }[] = [
  { k: 'video', label: 'Vídeo', def: '#4f8ef7' },
  { k: 'voice', label: 'Som do vídeo', def: '#38a9dd' },
  { k: 'music', label: 'Música', def: '#2fcb8a' },
  { k: 'fx', label: 'Efeitos sonoros', def: '#f2785c' },
  { k: 'caption', label: 'Textos e legendas', def: '#9b7bff' },
];
export type TlColors = Partial<Record<(typeof TL_KINDS)[number]['k'], string>>;

export function savedTlColors(): TlColors {
  try {
    return JSON.parse(localStorage.getItem('cinemex.tlcolors') || '{}') as TlColors;
  } catch {
    return {};
  }
}

/** Light tint of a colour for waveforms (mixed 45 % with white). */
export function waveTint(hex: string) {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0).map((v) => Math.round(v + (255 - v) * 0.45));
  return `rgba(${c.join(',')},0.92)`;
}

export function applyTlColors(c: TlColors = savedTlColors()) {
  const s = document.documentElement.style;
  for (const t of TL_KINDS) s.setProperty(`--c-${t.k}`, c[t.k] || t.def);
}

export function setTlColor(k: (typeof TL_KINDS)[number]['k'], hex: string | null) {
  const c = savedTlColors();
  if (hex) c[k] = hex;
  else delete c[k];
  try {
    localStorage.setItem('cinemex.tlcolors', JSON.stringify(c));
  } catch {
    /* private mode */
  }
  applyTlColors(c);
  window.dispatchEvent(new CustomEvent('cinemex:tlcolors'));
}
