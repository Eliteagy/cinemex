// "Música" tab of the left panel: the Gui's music (Música\Cinemex, mood from folder/file names) and
// online music from Openverse (CC0, public domain, CC BY, CC BY-SA only: free for commercial videos
// and for cutting / ducking). Online tracks are downloaded into Música\Cinemex\Online\<mood> with
// their credit; Deliver lists the credits CC BY asks for.
import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store';
import { MUSIC_DRAG, addMusicFile } from '../actions';
import { fmtShort, mediaUrl } from '../lib/project';
import { useFavs } from '../libfavs';
import { Icon } from './Icon';
import { MiniWave } from './MiniWave';
import type { MusicTrack, OnlineTrack } from '../types';

const st = useEditor.getState;
const clean = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const fail = (e: unknown) => st().setStatus(clean(e));

const MOODS = [
  ['', 'Todas'],
  ['calma', 'Calma'],
  ['media', 'Média'],
  ['forte', 'Forte'],
] as const;

export function MusicLibrary() {
  const [mode, setMode] = useState<'mine' | 'online'>('mine');
  const [mood, setMood] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [q, setQ] = useState('');
  const [mine, setMine] = useState<MusicTrack[]>([]);
  const [folder, setFolder] = useState('');
  const [online, setOnline] = useState<OnlineTrack[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState('');
  const audio = useRef<HTMLAudioElement | null>(null);
  const favs = useFavs((s) => s.music);

  const reload = () =>
    window.ec
      .musicLibrary()
      .then((r) => {
        setMine(r.tracks.filter((t) => t.source === 'pasta'));
        setFolder(r.folder);
      })
      .catch(fail);
  useEffect(() => {
    void reload();
    void useFavs.getState().load();
    return () => audio.current?.pause();
  }, []);

  const play = (key: string, src: string) => {
    audio.current?.pause();
    if (playing === key) return setPlaying('');
    audio.current = new Audio(src);
    audio.current.onended = () => setPlaying('');
    setPlaying(key);
    void audio.current.play().catch(() => setPlaying(''));
  };

  const search = async () => {
    setMode('online');
    setBusy('search');
    setError('');
    try {
      const r = await window.ec.searchMusic(q, { mood: mood || null });
      setOnline(r.tracks);
    } catch (e) {
      setError(clean(e));
      setOnline([]);
    } finally {
      setBusy(null);
    }
  };

  const download = async (t: OnlineTrack, place: boolean) => {
    setBusy(t.id);
    try {
      const r = await window.ec.downloadMusic(t.id, mood || t.mood);
      await reload();
      if (place) await addMusicFile(r.path);
      st().setStatus(place ? `"${t.title}" na pista Música (ducking ligado).` : `"${t.title}" guardada em As minhas.`);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const starter = async () => {
    setBusy('starter');
    const off = window.ec.onMatteProgress((p) => p.status && st().setStatus(p.status));
    try {
      const r = await window.ec.musicStarter();
      await reload();
      st().setStatus(`Pack inicial: ${r.tracks.length} faixas em As minhas${r.errors.length ? ` (${r.errors.length} falharam)` : ''}.`);
    } catch (e) {
      fail(e);
    } finally {
      off();
      setBusy(null);
    }
  };

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const mineShown = mine.filter(
    (t) => (!mood || t.mood === mood) && (!favOnly || favs.includes(t.path)) && words.every((w) => [t.name, t.title, t.creator, t.mood].join(' ').toLowerCase().includes(w)),
  );

  return (
    <div className="card music-lib">
      <h4>Música</h4>
      <div className="seg" role="tablist" style={{ marginBottom: 6 }}>
        <button role="tab" aria-selected={mode === 'mine'} className={mode === 'mine' ? 'on' : ''} onClick={() => setMode('mine')}>
          As minhas ({mine.length})
        </button>
        <button role="tab" aria-selected={mode === 'online'} className={mode === 'online' ? 'on' : ''} onClick={() => (online ? setMode('online') : void search())}>
          Online
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === 'online') void search();
        }}
      >
        <input className="fx-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === 'online' ? 'Procurar online (piano, epic, lofi…) e Enter' : 'Procurar nas tuas faixas'} />
      </form>
      <div className="fx-cats">
        {MOODS.map(([id, label]) => (
          <button
            key={id}
            className={mood === id && !favOnly ? 'on' : ''}
            onClick={() => {
              setFavOnly(false);
              setMood(id);
            }}
          >
            {label}
          </button>
        ))}
        {mode === 'mine' && (
          <button className={favOnly ? 'on' : ''} onClick={() => setFavOnly(!favOnly)}>
            ★ Favoritas{favs.length ? ` (${favs.length})` : ''}
          </button>
        )}
        {mode === 'online' && (
          <button onClick={() => void search()} disabled={busy === 'search'}>
            {busy === 'search' ? 'A procurar…' : 'Procurar'}
          </button>
        )}
      </div>

      {mode === 'mine' ? (
        <div className="fx-list">
          {mineShown.map((t) => {
            const fav = favs.includes(t.path);
            return (
              <div
                className="fx-row lib-row"
                key={t.path}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(MUSIC_DRAG, t.path);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                title={[t.name, t.credit ? `Crédito: ${t.credit}` : '', 'Arrasta para a timeline'].filter(Boolean).join('\n')}
              >
                <button className="btn icon sm" title={playing === t.path ? 'Parar' : 'Ouvir'} aria-label={`Ouvir ${t.title || t.name}`} onClick={() => play(t.path, mediaUrl(t.path))}>
                  <Icon name={playing === t.path ? 'pause' : 'play'} />
                </button>
                <button className="btn sm fx-name" onClick={() => void addMusicFile(t.path).catch(fail)} title="Pôr na pista Música, na cabeça de leitura (ou arrasta)">
                  <MiniWave file={t.path} width={44} height={16} />
                  <span className="lib-label">
                    {t.title || t.name.replace(/\.[^.]+$/, '')}
                    {(t.creator || t.license) && <em className="lib-meta">{[t.creator, t.license].filter(Boolean).join(' · ')}</em>}
                  </span>
                  <span className="panel-sub">{fmtShort(t.duration)}</span>
                </button>
                <button className={`btn icon sm lib-star${fav ? ' on' : ''}`} aria-pressed={fav} title={fav ? 'Tirar das favoritas' : 'Favorita'} aria-label={fav ? 'Tirar das favoritas' : 'Pôr nas favoritas'} onClick={() => useFavs.getState().toggle('music', t.path)}>
                  {fav ? '★' : '☆'}
                </button>
              </div>
            );
          })}
          {!mine.length && (
            <div className="lib-empty">
              <p className="panel-sub">Ainda não tens música. Mete ficheiros em {folder || 'Música\\Cinemex'} (o mood vem do nome da pasta: calma, media, forte) ou descarrega o pack inicial.</p>
              <button className="btn sm primary" style={{ width: '100%' }} disabled={busy !== null} onClick={() => void starter()}>
                {busy === 'starter' ? 'A descarregar…' : 'Descarregar pack inicial (24 faixas, ~150 MB)'}
              </button>
            </div>
          )}
          {!!mine.length && !mineShown.length && <p className="panel-sub">Nada com esse filtro.</p>}
        </div>
      ) : (
        <div className="fx-list">
          {error && <p className="panel-sub lib-error">{error}</p>}
          {online?.map((t) => (
            <div className="fx-row lib-row online" key={t.id} title={[t.title, t.creator && `por ${t.creator}`, t.licenseLabel, t.source, t.credit ? `Pede crédito: ${t.credit}` : 'Sem créditos obrigatórios'].filter(Boolean).join('\n')}>
              <button className="btn icon sm" title={playing === t.id ? 'Parar' : 'Ouvir'} aria-label={`Ouvir ${t.title}`} onClick={() => play(t.id, t.url)}>
                <Icon name={playing === t.id ? 'pause' : 'play'} />
              </button>
              <button className="btn sm fx-name" disabled={busy !== null} onClick={() => void download(t, true)} title="Descarregar e pôr na pista Música">
                <span className="lib-label">
                  {t.title}
                  <em className="lib-meta">{[t.creator, t.licenseLabel].filter(Boolean).join(' · ')}</em>
                </span>
                <span className="panel-sub">{busy === t.id ? '…' : t.duration ? fmtShort(t.duration) : ''}</span>
              </button>
              <button className="btn icon sm" disabled={busy !== null} title="Só descarregar (fica em As minhas)" aria-label={`Descarregar ${t.title}`} onClick={() => void download(t, false)}>
                <Icon name="import" />
              </button>
            </div>
          ))}
          {online && !online.length && !error && <p className="panel-sub">Nada encontrado. Experimenta outras palavras (em inglês resulta melhor).</p>}
        </div>
      )}
      <p className="panel-sub">
        Online: Openverse (Jamendo, Freesound…), só licenças livres para uso comercial. As CC BY pedem crédito: vê-os em Entrega › Créditos de música.
      </p>
      {folder && (
        <button className="btn sm ghost" style={{ width: '100%' }} onClick={() => void window.ec.openMusicFolder()}>
          Abrir pasta de música
        </button>
      )}
    </div>
  );
}
