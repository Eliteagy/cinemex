// YouTube tab, "Edição 16:9" (idea from Eight Senses' podcast editorial clips): the whole episode as a
// clean horizontal edit in a new 16:9 project: pauses cut, chapters as markers, clean captions.
import { useEditor } from './store';
import { autoCaptions, cutSilences, ensureTranscript } from './actions';
import { aiChapters } from './aiActions';
import type { Media } from './types';

const S = () => useEditor.getState();

export async function editorialEdit(media: Media, title: string, opts: { captions?: boolean; chapters?: boolean } = {}) {
  if (S().dirty && !window.confirm('O projeto aberto tem alterações por guardar. Criar a edição 16:9 num projeto novo na mesma?')) return null;
  const m0 = S().project.media.find((x) => x.path === media.path) ?? media;
  S().reset();
  S().setCanvas('16:9');
  S().setName(title.replace(/\s*\[[^\]]+\]\s*$/, '').slice(0, 80) || 'Podcast 16:9');
  S().addMedia([m0]);
  const m = S().project.media.find((x) => x.path === m0.path)!;
  await ensureTranscript(m);
  const clipId = S().addClip(m.id, { start: 0 });
  S().setStatus('A tirar as pausas…', true);
  const cut = await cutSilences(clipId, 0.6, 0.15);
  let chapters = 0;
  if (opts.chapters !== false) {
    try {
      S().setStatus('A IA está a dividir em capítulos…', true);
      const r = await aiChapters({ mediaId: m.id, markers: true });
      chapters = Array.isArray(r) ? r.length : (r as { chapters?: unknown[] })?.chapters?.length ?? 0;
    } catch {
      /* chapters are a bonus */
    }
  }
  let captions = 0;
  if (opts.captions !== false) captions = (await autoCaptions({ style: 'clean' })).captions;
  S().setPage('edit');
  S().setStatus(`Edição 16:9 pronta: ${Math.round(cut?.removed ?? 0)} s de pausas tiradas, ${chapters} capítulos, ${captions} legendas. Guarda o projeto.`);
  return { cut: cut?.removed ?? 0, chapters, captions };
}
