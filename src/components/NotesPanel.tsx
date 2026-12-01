// "Notas" panel (idea from VidNotes, canivibecodeit.com/vidnotes): the transcript of a video as
// sentences you can search and click (the playhead jumps there), the AI summary (5 points, key
// points, chapters) and exports in MD, TXT, SRT and JSON. Made for finding moments in long footage.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import { ensureTranscript } from '../actions';
import { aiChapters } from '../aiActions';
import { transcriptLines, hms } from '../lib/aivideo';
import { noteLines, notesPrompt, parseNotes, timelineTime, transcriptExport } from '../lib/notes';
import { Icon } from './Icon';
import type { Media } from '../types';

const S = useEditor.getState;

/** Media the panel shows: the selected clip's, or the longest video with sound. */
function useSource(pick: string | null) {
  const media = useEditor((s) => s.project.media);
  const tracks = useEditor((s) => s.project.tracks);
  const selected = useEditor((s) => s.selected);
  const withSound = media.filter((m) => (m.kind === 'video' || m.kind === 'audio') && m.hasAudio);
  const selMedia = selected ? tracks.flatMap((t) => t.clips).find((c) => c.id === selected)?.mediaId : null;
  const m = withSound.find((x) => x.id === pick) ?? withSound.find((x) => x.id === selMedia) ?? [...withSound].sort((a, b) => b.duration - a.duration)[0] ?? null;
  const clips = m ? tracks.filter((t) => t.kind === 'video' || t.kind === 'audio').flatMap((t) => t.clips).filter((c) => c.mediaId === m.id) : [];
  return { m, clips, withSound };
}

export function NotesPanel() {
  const [pick, setPick] = useState<string | null>(null);
  const { m, clips, withSound } = useSource(pick);
  const playhead = useEditor((s) => s.playhead);
  const [tab, setTab] = useState<'texto' | 'resumo'>('texto');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [hitIdx, setHitIdx] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => (m?.transcript ? noteLines(m.transcript, { clips: clips.length ? clips : null, query }) : []), [m?.transcript, clips, query]);
  const hits = useMemo(() => lines.filter((l) => l.hit), [lines]);
  const current = useMemo(() => lines.findLast((l) => l.at != null && l.at <= playhead + 0.05)?.i ?? -1, [lines, playhead]);

  useEffect(() => setHitIdx(0), [query]);
  useEffect(() => {
    if (current < 0 || query) return;
    listRef.current?.querySelector(`[data-i="${current}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [current, query]);

  const run = async (label: string, f: () => Promise<void>) => {
    setBusy(label);
    setNote('');
    try {
      await f();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const transcribe = (x: Media) => run('transcrever', async () => void (await ensureTranscript(x)));
  const summarize = (x: Media) =>
    run('resumo', async () => {
      const words = await ensureTranscript(x);
      S().setStatus('A IA está a fazer as notas…', true);
      const json = await window.ec.aiAsk(notesPrompt(transcriptLines(words)));
      S().setNotes(x.id, parseNotes(json, x.duration));
      S().setStatus('Notas prontas');
    });
  const exportAs = (x: Media, fmt: 'md' | 'txt' | 'srt' | 'json') =>
    run('exportar', async () => {
      const title = x.name.replace(/\.[^.]+$/, '');
      const saved = await window.ec.saveText(`${title} - notas`, transcriptExport(x.transcript ?? [], x.notes, fmt, { title, source: x.path }), fmt);
      if (saved) setNote(`Guardado em ${saved}`);
    });
  const jump = (at: number | null) => {
    if (at == null) return setNote('Esse momento foi cortado da timeline.');
    S().seek(at);
  };
  const nextHit = () => {
    if (!hits.length) return;
    const h = hits[hitIdx % hits.length]!;
    setHitIdx((i) => i + 1);
    listRef.current?.querySelector(`[data-i="${h.i}"]`)?.scrollIntoView({ block: 'center' });
    jump(h.at);
  };

  if (!m) return <div className="panel-body notes"><p className="panel-sub">Importa um vídeo ou áudio com som para ver a transcrição e as notas.</p></div>;

  return (
    <div className="panel-body notes">
      <div className="notes-head">
        <select className="input" value={m.id} onChange={(e) => setPick(e.target.value)} aria-label="Vídeo">
          {withSound.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <div className="seg sm" role="tablist" aria-label="Vista">
          <button role="tab" aria-selected={tab === 'texto'} className={tab === 'texto' ? 'on' : ''} onClick={() => setTab('texto')}>
            Transcrição
          </button>
          <button role="tab" aria-selected={tab === 'resumo'} className={tab === 'resumo' ? 'on' : ''} onClick={() => setTab('resumo')}>
            Resumo
          </button>
        </div>
      </div>

      {!m.transcript ? (
        <div className="notes-empty">
          <p className="panel-sub">Ainda sem transcrição. É feita no teu PC (Whisper), sem custos.</p>
          <button className="btn primary" disabled={busy !== null} onClick={() => void transcribe(m)}>
            <Icon name="spark" /> {busy === 'transcrever' ? 'A transcrever…' : 'Transcrever'}
          </button>
        </div>
      ) : tab === 'texto' ? (
        <>
          <div className="notes-search">
            <input
              className="input"
              type="search"
              placeholder="Procurar no que foi dito…"
              value={query}
              aria-label="Procurar na transcrição"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && nextHit()}
            />
            {query && <span className="notes-count">{hits.length} {hits.length === 1 ? 'vez' : 'vezes'}</span>}
          </div>
          <div className="notes-list" ref={listRef}>
            {lines
              .filter((l) => !query || l.hit)
              .map((l) => (
                <button key={l.i} data-i={l.i} className={`notes-line${l.i === current ? ' on' : ''}${l.at == null ? ' cut' : ''}`} onClick={() => jump(l.at)} title={l.at == null ? 'Cortado da timeline' : 'Saltar para aqui'}>
                  <span className="notes-t">{hms(l.s)}</span>
                  <span className="notes-x">{query ? <Mark text={l.text} q={query} /> : l.text}</span>
                </button>
              ))}
          </div>
        </>
      ) : (
        <div className="notes-sum">
          {m.notes ? (
            <>
              <h4>Resumo</h4>
              <ul>{m.notes.summary.map((x, i) => <li key={i}>{x}</li>)}</ul>
              {!!m.notes.keyPoints.length && (
                <>
                  <h4>Pontos-chave</h4>
                  <ul>{m.notes.keyPoints.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </>
              )}
              {!!m.notes.chapters.length && (
                <>
                  <h4>Capítulos</h4>
                  {m.notes.chapters.map((c, i) => (
                    <button key={i} className="notes-chap" onClick={() => jump(clips.length ? timelineTime(clips, c.start) : c.start)}>
                      <span className="notes-t">{hms(c.start)}</span>
                      <span>
                        <b>{c.title}</b>
                        <span className="panel-sub">{c.summary}</span>
                      </span>
                    </button>
                  ))}
                </>
              )}
              <div className="row">
                <button className="btn sm" disabled={busy !== null} onClick={() => void summarize(m)}>
                  <Icon name="spark" /> {busy === 'resumo' ? 'A pensar…' : 'Regenerar'}
                </button>
                <button className="btn sm" disabled={busy !== null || !clips.length} title="Põe um marcador na timeline em cada capítulo" onClick={() => void run('marcadores', async () => void (await aiChapters({ mediaId: m.id })))}>
                  Capítulos → marcadores
                </button>
              </div>
            </>
          ) : (
            <div className="notes-empty">
              <p className="panel-sub">A IA lê a transcrição e faz o resumo em 5 pontos, os pontos-chave e os capítulos.</p>
              <button className="btn primary" disabled={busy !== null} onClick={() => void summarize(m)}>
                <Icon name="spark" /> {busy === 'resumo' ? 'A pensar…' : 'Fazer notas'}
              </button>
            </div>
          )}
        </div>
      )}

      {m.transcript && (
        <div className="notes-export">
          <span className="panel-sub">Exportar</span>
          {(['md', 'txt', 'srt', 'json'] as const).map((f) => (
            <button key={f} className="btn sm ghost" disabled={busy !== null} onClick={() => void exportAs(m, f)}>
              {f.toUpperCase()}
            </button>
          ))}
        </div>
      )}
      {note && <p className="vg-note">{note}</p>}
    </div>
  );
}

function Mark({ text, q }: { text: string; q: string }) {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const i = fold(text).indexOf(fold(q).trim());
  if (i < 0) return <>{text}</>;
  const n = q.trim().length;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + n)}</mark>
      {text.slice(i + n)}
    </>
  );
}
