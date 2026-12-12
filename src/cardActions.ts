// Herk motion cards on the timeline (electron/cards.cjs renders them; motion/herk holds the MIT cards).
import { useEditor } from './store';
import { importPaths } from './actions';
import type { HerkCard, HerkCardOptions } from './types';

const S = () => useEditor.getState();
const TRACK = 'Cartões';
let catalog: HerkCard[] | null = null;

export async function herkCards(): Promise<HerkCard[]> {
  return (catalog ??= await window.ec.cardsList());
}

/** Brand accent of the project (brand kit primary), so cards match the reel. */
export function cardAccent() {
  return S().project.brand?.primary ?? '';
}

/**
 * Render the card and put it on the "Cartões" track at `at` (playhead by default).
 * The cards are 16:9: in a vertical or square project they are fitted inside the frame, not cropped.
 */
export async function addHerkCard(id: string, opts: HerkCardOptions = {}, at?: number) {
  const card = (await herkCards()).find((c) => c.id === id);
  if (!card) throw new Error(`Cartão desconhecido: ${id}`);
  S().setStatus(`A criar o cartão ${card.name}…`, true);
  const r = await window.ec.cardsRender(id, { accent: cardAccent(), ...opts });
  const imp = await importPaths([r.path]);
  const m = imp.media[0] ?? S().project.media.find((x) => x.path === r.path);
  if (!m) throw new Error('Não consegui importar o cartão');
  const p = S().project;
  const track = p.tracks.find((t) => t.kind === 'video' && t.name === TRACK);
  const trackId = track?.id ?? S().addTrack('video', TRACK);
  const start = Math.max(0, at ?? S().playhead);
  const clipId = S().addClip(m.id, { trackId, start });
  const { w, h } = S().project.canvas;
  if (Math.abs(w / h - 16 / 9) > 0.02) S().updateClip(clipId, { fit: 'fit' });
  const first = card.slots[0] && (opts.slots?.[card.slots[0].name] ?? card.slots[0].text);
  if (first) S().updateClip(clipId, { anchor: first.replace(/\*/g, '').split(/\s+/).find((x) => x.length > 3) ?? '' });
  S().select(clipId);
  S().setStatus(`Cartão ${card.name} na pista ${TRACK}${r.cached ? ' (já estava feito)' : ''}`);
  return { clipId, mediaId: m.id, file: r.path, duration: m.duration, transparent: r.transparent };
}
