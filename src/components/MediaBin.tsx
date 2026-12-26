import { useEditor } from '../store';
import { useProxies } from '../proxies';
import { fmtShort } from '../lib/project';
import { importDialog } from '../actions';
import { Icon } from './Icon';
import { useState } from 'react';
import { FxLibrary } from './FxLibrary';
import { MusicLibrary } from './MusicLibrary';

export function MediaBin() {
  const media = useEditor((s) => s.project.media);
  const source = useEditor((s) => s.source);
  const [tab, setTab] = useState<'media' | 'fx' | 'music'>('media');

  return (
    <aside className="panel" aria-label="Média">
      <div className="bin-bar">
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === 'media'} className={tab === 'media' ? 'on' : ''} onClick={() => setTab('media')}>
            Média
          </button>
          <button role="tab" aria-selected={tab === 'fx'} className={tab === 'fx' ? 'on' : ''} onClick={() => setTab('fx')}>
            Efeitos
          </button>
          <button role="tab" aria-selected={tab === 'music'} className={tab === 'music' ? 'on' : ''} onClick={() => setTab('music')}>
            Música
          </button>
        </div>
        <button className="btn icon round" onClick={() => void importDialog()} title="Importar ficheiros (Ctrl+I)" aria-label="Importar ficheiros">
          <Icon name="plus" />
        </button>
      </div>
      <div className="panel-body">
        {tab === 'fx' ? (
          <FxLibrary />
        ) : tab === 'music' ? (
          <MusicLibrary />
        ) : !media.length ? (
          <div className="drop-hint empty-state">
            <span className="orb">
              <Icon name="import" />
            </span>
            <strong>Sem média</strong>
            Vídeos, música e imagens.
            <br />
            Arrasta para aqui ou carrega em Importar.
          </div>
        ) : (
          <div className="media-grid">
            {media.map((m) => (
              <div
                key={m.id}
                className={`media-card${source === m.id ? ' src' : ''}`}
                draggable
                aria-pressed={source === m.id}
                title={`${m.name}\nClique: fonte do F9 insert, F10 overwrite, F11 replace, F12 place on top\nDuplo clique: pôr no fim da timeline`}
                onClick={() => useEditor.getState().setSource(source === m.id ? null : m.id)}
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-ec-media', m.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onDoubleClick={() => useEditor.getState().addClip(m.id)}
              >
                <div className={`media-thumb ${m.kind}${m.kind === 'audio' && m.duration < 8 ? ' fx' : ''}`} style={m.thumb ? { backgroundImage: `url(${m.thumb})` } : undefined}>
                  {m.kind === 'audio' && <Icon name="sound" className="icon" />}
                  {m.kind === 'video' && !m.thumb && <Icon name="play" className="icon" />}
                  {m.kind !== 'image' && <span className="badge">{fmtShort(m.duration)}</span>}
                  {m.kind === 'video' && <ProxyBadge path={m.path} />}
                </div>
                <div className={`media-name${m.kind === 'audio' ? '' : ' pic'}`}>{m.name}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

/** "Proxy" when the light copy plays in the viewer, the progress while it is being made. */
function ProxyBadge({ path }: { path: string }) {
  const f = useProxies((p) => (p.enabled ? p.files[path] : undefined));
  if (!f || f.status === 'cancelled') return null;
  if (f.status === 'ready') return <span className="proxy-badge" title="O visor usa uma cópia leve deste vídeo; o export usa o original">Proxy</span>;
  if (f.status === 'failed') return <span className="proxy-badge bad" title={f.error ?? 'Falhou'}>Proxy ✕</span>;
  return <span className="proxy-badge busy" title="A preparar a cópia leve para o visor">{f.status === 'queued' ? 'Proxy…' : `Proxy ${Math.round(f.progress * 100)} %`}</span>;
}
