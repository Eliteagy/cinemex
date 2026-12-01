// "Efeitos" tab of the left panel: sound effects, graphics templates and beat tools.
import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store';
import { SFX_DRAG, addSfx, autoSfx, detectBeats, lyricCaptions, sfxLibrary } from '../actions';
import { SFX_CATS, sfxCategory, sfxPack } from '../lib/sfxcats.js';
import { useFavs } from '../libfavs';
import { MiniWave } from './MiniWave';
import { GRAPHICS, GRAPHIC_KINDS } from '../lib/graphics.js';
import { mediaUrl, projectDuration } from '../lib/project';
import { Icon } from './Icon';
import { GENERATORS, GEN_KINDS } from '../lib/generators.js';
import type { SfxItem } from '../types';
import { SHAKES, SHAKE_IDS } from '../lib/shakes.js';
import { applyShake } from '../shakeActions';

const st = useEditor.getState;
const fail = (e: unknown) => st().setStatus((e as Error).message);

function Sounds() {
  const [list, setList] = useState<SfxItem[]>([]);
  const [cat, setCat] = useState('Todos');
  const [q, setQ] = useState('');
  const audio = useRef<HTMLAudioElement | null>(null);
  const favs = useFavs((s) => s.sfx);
  useEffect(() => {
    void sfxLibrary().then(setList).catch(fail);
    void useFavs.getState().load();
  }, []);
  const play = (path: string) => {
    audio.current?.pause();
    audio.current = new Audio(mediaUrl(path));
    void audio.current.play().catch(() => {});
  };
  const cats = ['Todos', ...(favs.length ? ['fav'] : []), ...Object.keys(SFX_CATS).filter((c) => list.some((x) => sfxCategory(x) === c))];
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const inCat = (x: SfxItem) => cat === 'Todos' || (cat === 'fav' ? favs.includes(x.id) : sfxCategory(x) === cat);
  const shown = list.filter((x) => inCat(x) && words.every((w) => [x.label, x.description, ...(x.tags ?? []), ...(x.useFor ?? []), SFX_CATS[sfxCategory(x)], sfxPack(x)].join(' ').toLowerCase().includes(w)));
  return (
    <div className="card">
      <h4>Efeitos sonoros</h4>
      <p>{list.length} sons. Ouve com ▶, carrega no nome para pôr na cabeça de leitura (pista SFX) ou arrasta para a timeline: cada som cai no seu ponto de sincronia.</p>
      <input className="fx-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar (whoosh, dinheiro, glitch, notificação…)" />
      <div className="fx-cats">
        {cats.map((c) => (
          <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>
            {c === 'Todos' ? 'Todos' : c === 'fav' ? `★ Favoritos (${favs.length})` : SFX_CATS[c]}
          </button>
        ))}
      </div>
      <div className="fx-list">
        {shown.slice(0, 200).map((x) => {
          const fav = favs.includes(x.id);
          return (
            <div
              className="fx-row lib-row"
              key={x.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(SFX_DRAG, x.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              title={[x.description, x.useFor?.length ? `Para: ${x.useFor.join(', ')}` : '', x.avoidFor?.length ? `Evitar: ${x.avoidFor.join(', ')}` : '', `Pack: ${sfxPack(x)}`].filter(Boolean).join(' · ')}
            >
              <button className="btn icon sm" title="Ouvir" aria-label={`Ouvir ${x.label}`} onClick={() => play(x.path)}>
                <Icon name="play" />
              </button>
              <button className="btn sm fx-name" onClick={() => void addSfx(x.id).catch(fail)} title="Pôr na timeline (ou arrasta)">
                <MiniWave file={x.path} width={44} height={16} />
                <span className="lib-label">{x.label}</span>
                <span className="panel-sub">{x.duration.toFixed(1)} s</span>
              </button>
              <button className={`btn icon sm lib-star${fav ? ' on' : ''}`} title={fav ? 'Tirar dos favoritos' : 'Favorito'} aria-label={fav ? `Tirar ${x.label} dos favoritos` : `Pôr ${x.label} nos favoritos`} aria-pressed={fav} onClick={() => useFavs.getState().toggle('sfx', x.id)}>
                {fav ? '★' : '☆'}
              </button>
            </div>
          );
        })}
        {!shown.length && <p className="panel-sub">{cat === 'fav' ? 'Ainda sem favoritos: carrega na ☆ de um som.' : 'Nada com esse nome.'}</p>}
        {shown.length > 200 && <p className="panel-sub">A mostrar 200 de {shown.length}: escolhe uma categoria ou procura.</p>}
      </div>
      <button className="btn sm primary" style={{ width: '100%', marginTop: 8 }} onClick={() => void autoSfx(['transitions', 'graphics']).catch(fail)}>
        <Icon name="sound" /> SFX automáticos (transições e grafismos)
      </button>
      <button className="btn sm" style={{ width: '100%', marginTop: 6 }} onClick={() => void autoSfx(['cuts']).catch(fail)}>
        Swoosh em todos os cortes
      </button>
      <p className="panel-sub">SFX Kit (wyzowl, CC0) e banco earshot (sintetizado, MIT): livres para uso comercial, sem créditos.</p>
    </div>
  );
}

/** Camera shakes at a cut (src/lib/shakes.js): on the selected clip / the one under the playhead, or every cut. */
function Shakes() {
  const [blur, setBlur] = useState(true);
  const [all, setAll] = useState(false);
  return (
    <div className="card">
      <h4>Tremores de câmara</h4>
      <p>O tremor entra no início do clip (no corte). {all ? 'Em todos os cortes da pista principal.' : 'No clip selecionado ou debaixo da cabeça de leitura.'}</p>
      <div className="fx-cats shakes">
        {SHAKE_IDS.map((id) => (
          <button key={id} onClick={() => void applyShake(id, { allCuts: all, blur }).catch(fail)}>
            {SHAKES[id]!.label}
          </button>
        ))}
      </div>
      <label className="row-label">
        <span>Desfoque de movimento</span>
        <input type="checkbox" checked={blur} onChange={(e) => setBlur(e.target.checked)} />
      </label>
      <label className="row-label">
        <span>Em todos os cortes</span>
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
      </label>
    </div>
  );
}

function Graphics() {
  const add = (kind: (typeof GRAPHIC_KINDS)[number]) => {
    const s = st();
    const start = kind === 'progress' ? 0 : s.playhead;
    const len = kind === 'progress' ? Math.max(1, projectDuration(s.project)) : 3;
    s.addGraphic(kind, start, len);
  };
  return (
    <div className="card">
      <h4>Grafismos</h4>
      <p>Títulos e etiquetas animados. Ficam na pista Grafismos; muda o texto e as cores no inspetor.</p>
      <div className="seg grid" style={{ gridAutoFlow: 'row', gridTemplateColumns: '1fr 1fr' }}>
        {GRAPHIC_KINDS.map((k) => (
          <button key={k} onClick={() => add(k)}>
            {GRAPHICS[k].label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Beats() {
  const beats = useEditor((s) => (s.project.markers ?? []).filter((m) => m.beat).length);
  const [amount, setAmount] = useState(0.08);
  return (
    <div className="card">
      <h4>Batidas da música</h4>
      <p>{beats ? `${beats} batidas marcadas na régua.` : 'Deteta as batidas da música da pista de áudio e marca-as na régua.'}</p>
      <button className="btn sm" style={{ width: '100%' }} onClick={() => void detectBeats().catch(fail)}>
        Detetar batidas
      </button>
      <button className="btn sm" style={{ width: '100%', marginTop: 6 }} title="Transcreve a música cantada e põe a letra como legendas karaoke (pista Letra)" onClick={() => void lyricCaptions().catch(fail)}>
        Letra da música no ecrã
      </button>
      {beats > 0 && (
        <>
          <div className="field">
            <label className="row-label">
              <span>Zoom por batida</span>
              <b className="val">{Math.round(amount * 100)}%</b>
            </label>
            <input className="range" type="range" min={0.02} max={0.25} step={0.01} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          </div>
          <div className="row" style={{ marginTop: 0 }}>
            <button className="btn sm" onClick={() => {
              try {
                st().setStatus(`${st().beatPulse(st().selected ? [st().selected!] : 'all', amount)} clips a pulsar`);
              } catch (e) {
                fail(e);
              }
            }}>
              Pulsar no beat
            </button>
            <button className="btn sm" onClick={() => {
              try {
                st().setStatus(`${st().snapCutsToBeats()} cortes encostados ao beat`);
              } catch (e) {
                fail(e);
              }
            }}>
              Cortes no beat
            </button>
          </div>
          <button className="btn sm ghost" style={{ width: '100%', marginTop: 6 }} onClick={() => st().clearMarkers(true)}>
            Tirar as batidas
          </button>
        </>
      )}
    </div>
  );
}

/** Generators, as in Resolve's Effects: dragged to the timeline (or double-clicked to land on the playhead). */
function Generators() {
  return (
    <div className="card">
      <h4>Geradores</h4>
      <p>Arrasta para a timeline. Duplo clique põe na cabeça de leitura.</p>
      <div className="gen-list">
        {GEN_KINDS.map((k) => (
          <div
            key={k}
            className={`gen-tile gk-${k}`}
            role="button"
            tabIndex={0}
            draggable
            title={GENERATORS[k].hint}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-ec-gen', k);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onDoubleClick={() => st().addGenerator(k)}
            onKeyDown={(e) => e.key === 'Enter' && st().addGenerator(k)}
          >
            <i />
            <span>
              <b>{GENERATORS[k].label}</b>
              <small>{GENERATORS[k].hint}</small>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FxLibrary() {
  return (
    <>
      <Generators />
      <Shakes />
      <Graphics />
      <Sounds />
      <Beats />
    </>
  );
}
