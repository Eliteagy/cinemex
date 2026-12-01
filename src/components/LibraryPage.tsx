// "Biblioteca" page (idea from canivibecodeit.com/netflix, the personal media server): everything the
// Gui made with Cinemex as posters in rows (continue watching, videos, shorts, AI videos, projects,
// YouTube downloads), a search, and a big player that remembers where he stopped. Local only.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import { importPaths, openProject } from '../actions';
import { mediaUrl } from '../lib/project';
import { hms } from '../lib/aivideo';
import { Icon } from './Icon';
import type { LibraryItem } from '../types';

const S = useEditor.getState;
const ROWS: { id: string; title: string; pick: (x: LibraryItem) => boolean }[] = [
  { id: 'continuar', title: 'Continuar a ver', pick: (x) => x.progress > 0 && x.kind !== 'project' },
  { id: 'export', title: 'Os teus vídeos', pick: (x) => x.kind === 'export' },
  { id: 'short', title: 'Shorts', pick: (x) => x.kind === 'short' },
  { id: 'ia', title: 'Vídeo IA', pick: (x) => x.kind === 'ia' },
  { id: 'project', title: 'Projetos', pick: (x) => x.kind === 'project' },
  { id: 'fonte', title: 'Descarregados do YouTube', pick: (x) => x.kind === 'fonte' },
];

const when = (ms: number) => {
  const d = (Date.now() - ms) / 86400000;
  if (d < 1) return 'hoje';
  if (d < 2) return 'ontem';
  if (d < 7) return `há ${Math.floor(d)} dias`;
  return new Date(ms).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' });
};

// Posters are made by ffmpeg in the main process: at most 3 at a time, only for cards on screen.
let running = 0;
const queue: (() => void)[] = [];
const slot = () => new Promise<void>((r) => (running < 3 ? (running++, r()) : queue.push(() => (running++, r()))));
const free = () => {
  running--;
  queue.shift()?.();
};

function Poster({ item, onOpen }: { item: LibraryItem; onOpen: (x: LibraryItem) => void }) {
  const [thumb, setThumb] = useState(item.thumb);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (thumb || item.kind === 'project' || !ref.current) return;
    let dead = false;
    const io = new IntersectionObserver(async ([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      await slot();
      try {
        const t = await window.ec.libraryThumb(item.path);
        if (!dead && t) setThumb(t);
      } finally {
        free();
      }
    });
    io.observe(ref.current);
    return () => {
      dead = true;
      io.disconnect();
    };
  }, [item.path, item.kind, thumb]);
  const vertical = item.kind === 'short' || (item.height ?? 0) > (item.width ?? 0);
  const pct = item.duration && item.progress ? Math.min(100, (item.progress / item.duration) * 100) : 0;
  return (
    <button ref={ref} className={`bib-card${vertical ? ' tall' : ''}${item.kind === 'project' ? ' proj' : ''}`} onClick={() => onOpen(item)} title={item.path}>
      <span className="bib-poster" style={thumb ? { backgroundImage: `url("${mediaUrl(thumb)}")` } : undefined}>
        {item.kind === 'project' ? <Icon name="folder" /> : !thumb && <Icon name="play" />}
        {!!item.duration && <span className="bib-dur">{hms(item.duration).replace(/^00:/, '')}</span>}
        {pct > 0 && (
          <span className="bib-bar">
            <i style={{ width: `${pct}%` }} />
          </span>
        )}
      </span>
      <span className="bib-name">{item.name}</span>
      <span className="bib-when">{when(item.at)}</span>
    </button>
  );
}

function Player({ item, onClose, onForget }: { item: LibraryItem; onClose: () => void; onForget: () => void }) {
  const v = useRef<HTMLVideoElement>(null);
  const last = useRef(0);
  const [note, setNote] = useState('');
  const save = () => {
    const el = v.current;
    if (el) void window.ec.libraryProgress(item.path, el.currentTime, el.duration || item.duration || 0);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });
  const close = () => {
    save();
    onClose();
  };
  const toTimeline = async () => {
    const r = await importPaths([item.path]);
    const m = r?.media?.[0];
    if (m) S().addClip(m.id, { start: S().playhead });
    setNote(m ? 'Posto na timeline, na cabeça de leitura.' : 'Não consegui importar.');
  };
  return (
    <div className="bib-player" role="dialog" aria-modal="true" aria-label={item.name} onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="bib-player-box">
        <video
          ref={v}
          src={mediaUrl(item.path)}
          controls
          autoPlay
          onLoadedMetadata={(e) => {
            if (item.progress) e.currentTarget.currentTime = item.progress;
          }}
          onPause={save}
          onEnded={save}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            if (Math.abs(t - last.current) > 5) {
              last.current = t;
              save();
            }
          }}
        />
        <div className="bib-player-bar">
          <b>{item.name}</b>
          <span className="panel-sub">{when(item.at)}</span>
          <span className="bib-grow" />
          <button className="btn sm" onClick={() => void toTimeline()}>
            <Icon name="plus" /> Pôr na timeline
          </button>
          <button className="btn sm" onClick={() => void window.ec.reveal(item.path)}>
            <Icon name="folder" /> Mostrar na pasta
          </button>
          <button className="btn sm ghost danger" title="Tira da biblioteca. O ficheiro fica onde está." onClick={onForget}>
            Tirar da lista
          </button>
          <button className="btn sm icon" aria-label="Fechar" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        {note && <p className="vg-note">{note}</p>}
      </div>
    </div>
  );
}

export function LibraryPage() {
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<LibraryItem | null>(null);
  const [error, setError] = useState('');
  const load = () =>
    window.ec
      .libraryList()
      .then(setItems)
      .catch((e: Error) => setError(e.message));
  useEffect(() => void load(), []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (items ?? []).filter((x) => !q || x.name.toLowerCase().includes(q));
    return ROWS.map((r) => ({ ...r, list: list.filter(r.pick).slice(0, r.id === 'continuar' ? 12 : 60) })).filter((r) => r.list.length);
  }, [items, query]);

  const onOpen = async (x: LibraryItem) => {
    if (x.kind !== 'project') return setOpen(x);
    try {
      if (S().dirty && !confirm('O projeto atual tem alterações por guardar. Abrir mesmo assim?')) return;
      await openProject(x.path);
      S().setPage('edit');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="bib-page">
      <div className="bib-top">
        <h2>Biblioteca</h2>
        <input className="input" type="search" placeholder="Procurar vídeos e projetos…" value={query} aria-label="Procurar na biblioteca" onChange={(e) => setQuery(e.target.value)} />
        <button className="btn sm ghost" onClick={() => void load()} title="Procura vídeos novos nas pastas do Cinemex">
          Atualizar
        </button>
      </div>
      {error && <p className="bib-error">{error}</p>}
      {items === null ? (
        <p className="panel-sub">A carregar…</p>
      ) : !rows.length ? (
        <div className="bib-empty">
          <Icon name="play" />
          <p>{query ? 'Nada com esse nome.' : 'Ainda não há vídeos. Tudo o que exportares, os shorts e os projetos que guardares aparecem aqui.'}</p>
        </div>
      ) : (
        <div className="bib-rows">
          {rows.map((r) => (
            <section key={r.id} className="bib-row-sec" aria-label={r.title}>
              <h3>
                {r.title} <span>{r.list.length}</span>
              </h3>
              <div className="bib-strip">
                {r.list.map((x) => (
                  <Poster key={`${r.id}:${x.id}`} item={x} onOpen={(i) => void onOpen(i)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {open && (
        <Player
          item={open}
          onClose={() => {
            setOpen(null);
            void load();
          }}
          onForget={() => {
            void window.ec.libraryForget(open.path).then(load);
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}
