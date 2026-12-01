// "YouTube" tab of the Cut page (docs/design/repos-PLAN.md, mock youtube-mock.png; idea from PeakCut, MIT):
// paste a link -> download (yt-dlp) -> transcribe (local Whisper) -> the AI picks the moments ->
// one 9:16 short per moment (follow the face, captions, hook card), each with its own Cinemex project.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import { findHotclips, makeShorts } from '../aiActions';
import { ensureTranscript, openProject } from '../actions';
import { editorialEdit } from '../youtubeActions';
import { fmtShort, mediaUrl } from '../lib/project';
import { Icon } from './Icon';
import type { Hotclip, Media } from '../types';

const st = useEditor.getState;
const STYLES: [string, string][] = [
  ['felipe', 'Felipe'],
  ['marta', 'Marta'],
  ['elite', 'Elite'],
  ['clean', 'Limpo'],
];
const LENGTHS: [string, number, number][] = [
  ['15–30 s', 15, 30],
  ['30–60 s', 30, 60],
  ['45–90 s', 45, 90],
];
const COLORS = ['#3b82f6', '#a855f7', '#eab308', '#22c55e', '#ec4899', '#f97316', '#14b8a6', '#ef4444', '#8b5cf6', '#84cc16'];
type Step = 'baixar' | 'transcrever' | 'escolher' | 'montar';
const STEPS: [Step, string][] = [
  ['baixar', 'Baixar'],
  ['transcrever', 'Transcrever'],
  ['escolher', 'IA escolhe'],
  ['montar', 'Montar'],
];
type Built = Hotclip & { file: string; project: string; name: string; cover?: string | null };

function useSaved<T>(key: string, first: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(`cinemex.yt.${key}`);
      return s ? (JSON.parse(s) as T) : first;
    } catch {
      return first;
    }
  });
  return [
    v,
    (n: T) => {
      setV(n);
      try {
        localStorage.setItem(`cinemex.yt.${key}`, JSON.stringify(n));
      } catch {
        /* private mode */
      }
    },
  ];
}

export function YouTubeTab() {
  const [url, setUrl] = useSaved('url', '');
  const [count, setCount] = useSaved('count', 5);
  const [len, setLen] = useSaved('len', 1);
  const [style, setStyle] = useSaved('style', 'felipe');
  const [face, setFace] = useSaved('face', true);
  const [format, setFormat] = useSaved<'shorts' | 'h'>('format', 'shorts');
  const [media, setMedia] = useState<Media | null>(null);
  const [clips, setClips] = useState<Hotclip[]>([]);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [built, setBuilt] = useState<Built[]>([]);
  const [step, setStep] = useState<Step | null>(null);
  const [done, setDone] = useState<Set<Step>>(new Set());
  const [pct, setPct] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ver, setVer] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    void window.ec.youtubeVersion().then(setVer);
    const offY = window.ec.onYoutubeProgress((p) => (setPct(p.progress), p.title && setNote(p.title)));
    const offS = window.ec.onShortsProgress((p) => {
      setPct((p.index + p.progress) / Math.max(1, p.of));
      setNote(`Short ${p.index + 1} de ${p.of}${p.status ? ` · ${p.status}` : ''}`);
    });
    const offA = window.ec.onAiProgress((p) => setNote(p.of > 1 ? `Parte ${p.step} de ${p.of}` : null));
    return () => (offY(), offS(), offA());
  }, []);

  const busy = step !== null;
  const mark = (s: Step) => setDone((d) => new Set([...d, s]));
  const go = (s: Step) => (setStep(s), setPct(0));

  const find = async () => {
    setErr(null);
    setBuilt([]);
    setClips([]);
    setDone(new Set());
    try {
      let m = media;
      if (!m || (m as Media & { srcUrl?: string }).srcUrl !== url.trim()) {
        go('baixar');
        const r = await window.ec.youtubeDownload(url);
        if (!r.media) throw new Error(r.errors.join(' · ') || 'Não consegui importar o vídeo.');
        st().addMedia([r.media]);
        m = { ...(st().project.media.find((x) => x.path === r.file) ?? r.media), srcUrl: url.trim() } as Media;
        setMedia(m);
      }
      mark('baixar');
      go('transcrever');
      await ensureTranscript(st().project.media.find((x) => x.id === m!.id) ?? m);
      mark('transcrever');
      if (format === 'h') {
        go('montar');
        const r = await editorialEdit(st().project.media.find((x) => x.id === m!.id) ?? m, m.name);
        if (r) mark('montar');
        return;
      }
      go('escolher');
      const [, min, max] = LENGTHS[len] ?? LENGTHS[1]!;
      const found = await findHotclips({ mediaId: m.id, count, min, max });
      setClips(found);
      setPick(new Set(found.map((_, i) => i)));
      mark('escolher');
      if (!found.length) setErr('A IA não encontrou momentos com essa duração. Experimenta outra duração.');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setStep(null);
      setNote(null);
    }
  };

  const build = async () => {
    if (!media) return;
    const chosen = clips.filter((_, i) => pick.has(i));
    if (!chosen.length) return setErr('Escolhe pelo menos um momento.');
    setErr(null);
    go('montar');
    try {
      const outDir = await window.ec.youtubeOutDir(media.name.replace(/\s*\[[^\]]+\]\.\w+$|\.\w+$/, ''));
      const out = await makeShorts(chosen, { mediaId: media.id, outDir, style, reframe: face ? 'face' : 'cover', cards: true, preset: '9:16', gpu: true });
      setBuilt((out ?? []) as Built[]);
      mark('montar');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setStep(null);
      setNote(null);
    }
  };

  const cancel = () => {
    void window.ec.youtubeCancel();
    void window.ec.cancelAi?.();
    void window.ec.cancelExport?.();
  };

  const total = media?.duration || 1;
  const n = pick.size;
  const ticks = useMemo(() => Array.from({ length: 9 }, (_, i) => (total * i) / 8), [total]);
  const seek = (t: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = t;
    void v.play();
  };

  return (
    <div className="yt-tab">
      <div className="yt-bar">
        <label className="yt-url">
          <span>Cola o link do YouTube</span>
          <span className="yt-input">
            <Icon name="link" />
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" onKeyDown={(e) => e.key === 'Enter' && !busy && url.trim() && void find()} />
          </span>
        </label>
        <label className="yt-opt">
          Formato
          <select value={format} onChange={(e) => setFormat(e.target.value === 'h' ? 'h' : 'shorts')}>
            <option value="shorts">Shorts 9:16</option>
            <option value="h">Edição 16:9 (podcast)</option>
          </select>
        </label>
        <button className="btn primary" disabled={busy || !url.trim()} onClick={find}>
          <Icon name="spark" /> {format === 'h' ? 'Montar edição 16:9' : 'Encontrar momentos'}
        </button>
        <label className="yt-opt">
          Quantos
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 8, 10].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="yt-opt">
          Duração
          <select value={len} onChange={(e) => setLen(Number(e.target.value))}>
            {LENGTHS.map(([l], i) => (
              <option key={l} value={i}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="yt-opt">
          Legendas
          <select value={style} onChange={(e) => setStyle(e.target.value)}>
            {STYLES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="yt-opt yt-toggle">
          Seguir cara
          <input type="checkbox" checked={face} onChange={(e) => setFace(e.target.checked)} />
        </label>
      </div>

      <div className="yt-steps" aria-label="Passos">
        {STEPS.map(([id, label], i) => (
          <div key={id} className={`yt-step${step === id ? ' on' : ''}${done.has(id) ? ' ok' : ''}`}>
            <span>
              {label} {done.has(id) && '✓'}
            </span>
            {step === id && (
              <span className="yt-prog">
                <i style={{ width: `${Math.round(pct * 100)}%` }} />
              </span>
            )}
            {step === id && <b>{id === 'baixar' || id === 'montar' ? `${Math.round(pct * 100)} %` : '…'}</b>}
            {i < STEPS.length - 1 && <em>›</em>}
          </div>
        ))}
        {busy && (
          <button className="btn ghost" onClick={cancel}>
            Cancelar
          </button>
        )}
      </div>
      {(note || err) && <p className={`yt-note${err ? ' err' : ''}`}>{err ?? note}</p>}

      <div className="yt-main">
        <section className="yt-left">
          <div className="yt-player">
            {media ? (
              <video ref={video} src={mediaUrl(media.path)} controls onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} />
            ) : (
              <div className="yt-empty">
                <Icon name="import" />
                <p>Cola um link e carrega em Encontrar momentos.</p>
                <p className="panel-sub">{ver ? `yt-dlp ${ver}` : 'yt-dlp não encontrado (pip install yt-dlp)'} · o vídeo fica em Vídeos\Cinemex YouTube</p>
              </div>
            )}
          </div>
          {media && (
            <div className="yt-strip" onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              seek(((e.clientX - r.left) / r.width) * total);
            }}>
              <div className="yt-ruler">
                {ticks.map((t, i) => (
                  <b key={i} style={{ left: `${(t / total) * 100}%` }}>
                    {fmtShort(t)}
                  </b>
                ))}
              </div>
              <div className="yt-lane">
                {clips.map((c, i) => (
                  <span key={i} className={pick.has(i) ? 'on' : ''} style={{ left: `${(c.start / total) * 100}%`, width: `${Math.max(0.6, ((c.end - c.start) / total) * 100)}%`, borderColor: COLORS[i % COLORS.length], background: `${COLORS[i % COLORS.length]}33` }}>
                    {i + 1}
                  </span>
                ))}
                <i style={{ left: `${(now / total) * 100}%` }} />
              </div>
            </div>
          )}
          <div className="yt-list">
            <header>
              <strong>Momentos encontrados ({clips.length})</strong>
              {clips.length > 0 && (
                <button className="btn ghost small" onClick={() => setPick(pick.size === clips.length ? new Set() : new Set(clips.map((_, i) => i)))}>
                  {pick.size === clips.length ? 'Nenhum' : 'Todos'}
                </button>
              )}
            </header>
            <table>
              <thead>
                <tr>
                  <th />
                  <th>#</th>
                  <th>Nota</th>
                  <th>Gancho</th>
                  <th>Intervalo</th>
                  <th>Duração</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {clips.map((c, i) => (
                  <tr key={i} className={pick.has(i) ? '' : 'off'} title={c.why}>
                    <td>
                      <input type="checkbox" checked={pick.has(i)} onChange={() => setPick((p) => (p.has(i) ? new Set([...p].filter((x) => x !== i)) : new Set([...p, i])))} />
                    </td>
                    <td>
                      <i className="yt-dot" style={{ background: COLORS[i % COLORS.length] }} />
                      {i + 1}
                    </td>
                    <td>
                      <span className="yt-score">{c.score}/10</span>
                    </td>
                    <td className="yt-hook">{c.hook || c.title}</td>
                    <td>
                      {fmtShort(c.start)} – {fmtShort(c.end)}
                    </td>
                    <td>{Math.round(c.end - c.start)} s</td>
                    <td>
                      <button className="icon-btn" title="Ver" onClick={() => seek(c.start)}>
                        <Icon name="play" />
                      </button>
                    </td>
                  </tr>
                ))}
                {!clips.length && (
                  <tr>
                    <td colSpan={7} className="panel-sub">
                      Os momentos aparecem aqui.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="yt-right">
          <div className="yt-shorts">
            {(built.length ? built : clips.filter((_, i) => pick.has(i))).map((c, i) => {
              const b = c as Partial<Built>;
              return (
                <div key={i} className="yt-short">
                  <header>Short {i + 1}</header>
                  <div className="yt-phone">
                    {b.file ? <video src={mediaUrl(b.file)} poster={b.cover ? mediaUrl(b.cover) : undefined} controls preload="none" /> : <div className="yt-ghost"><span>9:16</span><p>{c.hook || c.title}</p></div>}
                  </div>
                  {b.project && (
                    <button className="btn ghost small" onClick={() => void openProject(b.project).then(() => st().setPage('edit'))}>
                      Abrir no Editar
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <div className="yt-actions">
            <button className="btn primary big" disabled={busy || !n} onClick={build}>
              <Icon name="scissors" /> {built.length ? `Refazer ${n} shorts` : `Criar ${n || ''} shorts`}
            </button>
            {built.length > 0 && (
              <button className="btn big" onClick={() => void window.ec.reveal(built[0]!.file)}>
                <Icon name="folder" /> Abrir pasta
              </button>
            )}
          </div>
          <p className="panel-sub">Cada short fica com o seu projeto Cinemex (para afinar no Editar), MP4, capa e texto para publicar.</p>
        </section>
      </div>
    </div>
  );
}
