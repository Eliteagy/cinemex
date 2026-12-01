// "Ferramentas de imagem" (Média page; ideas from ArtCraft, storytold/artcraft): remove the background,
// edit by text, relight, make a cover, animate a photo. AI edits use GPT Image through Codex
// (electron/imagetools.cjs); "Animar" is a local camera move. Results go to Imagens\Cinemex and into
// the project.
import { useMemo, useState } from 'react';
import { useEditor } from '../store';
import { importDialog } from '../actions';
import { mediaUrl } from '../lib/project';
import { Icon } from './Icon';
import type { Media } from '../types';

const st = useEditor.getState;
type Op = 'fundo' | 'editar' | 'luz' | 'capa' | 'animar';
const OPS: [Op, string, string][] = [
  ['fundo', 'Remover fundo', 'Fica só o sujeito (pessoa, logo, casa), com fundo transparente.'],
  ['editar', 'Editar com texto', 'Descreve a mudança: "tira o carro da frente da casa".'],
  ['luz', 'Reiluminar', 'Muda a luz: hora dourada, noite com luzes, dia de sol…'],
  ['capa', 'Capa / thumbnail', 'Foto + título + cores da marca → capa para Reels ou YouTube.'],
  ['animar', 'Animar foto', 'Movimento de câmara suave (sem IA, no teu PC) para B-roll.'],
];
const LIGHTS: [string, string][] = [
  ['dourada', 'Hora dourada'],
  ['tarde', 'Fim de tarde'],
  ['noite', 'Noite com luzes'],
  ['sol', 'Dia de sol'],
  ['interior', 'Interior luminoso'],
  ['estudio', 'Estúdio'],
];
const ANIMS: [string, string][] = [
  ['aproximar', 'Aproximar'],
  ['afastar', 'Afastar'],
  ['esquerda', 'Da esquerda'],
  ['direita', 'Da direita'],
  ['subir', 'Subir'],
];

export function ImageTools() {
  const media = useEditor((s) => s.project.media);
  const canvas = useEditor((s) => s.project.canvas);
  const brand = useEditor((s) => s.project.brand);
  const images = useMemo(() => media.filter((m) => m.kind === 'image'), [media]);
  const [src, setSrc] = useState<string>('');
  const [op, setOp] = useState<Op>('fundo');
  const [text, setText] = useState('');
  const [light, setLight] = useState('dourada');
  const [title, setTitle] = useState('');
  const [ratio, setRatio] = useState<'9:16' | '16:9'>(canvas.h > canvas.w ? '9:16' : '16:9');
  const [anim, setAnim] = useState('aproximar');
  const [secs, setSecs] = useState(5);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<{ file: string; kind: 'image' | 'video'; media: Media | null } | null>(null);
  const source = images.find((m) => m.id === src) ?? images[images.length - 1];

  const frame = async () => {
    const c = document.querySelector<HTMLCanvasElement>('.viewer .stage canvas');
    if (!c) return setErr('Abre o Editar com o vídeo no frame que queres e volta aqui (ou importa uma imagem).');
    try {
      const m = await window.ec.saveFrame(c.toDataURL('image/png'));
      if (m) {
        st().addMedia([m]);
        setSrc(m.id);
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const run = async () => {
    if (!source) return;
    setBusy(true);
    setErr(null);
    setOut(null);
    try {
      const r = await window.ec.imageTool(op, source.path, { text, light, title, ratio, brand, anim, seconds: secs, w: canvas.w, h: canvas.h });
      if (r.media) st().addMedia([r.media]);
      setOut(r);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const place = () => {
    const m = out?.media && st().project.media.find((x) => x.path === out.media!.path);
    if (!m) return;
    const s = st();
    const id = s.addTrack('video', undefined);
    s.addClip(m.id, { trackId: id, start: s.playhead, in: 0, out: m.kind === 'image' ? 4 : m.duration });
    s.setStatus('Posto na timeline, numa pista nova por cima.');
  };

  const ready = Boolean(source) && !busy && (op !== 'editar' || text.trim()) && (op !== 'capa' || title.trim());
  return (
    <div className="it">
      <div className="it-tools" role="tablist">
        {OPS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={op === id} className={op === id ? 'on' : ''} onClick={() => (setOp(id), setOut(null))}>
            {label}
          </button>
        ))}
      </div>
      <p className="panel-sub">{OPS.find((o) => o[0] === op)![2]}</p>
      <div className="it-src">
        <label className="mo-field">
          <span>Imagem</span>
          <select value={source?.id ?? ''} onChange={(e) => setSrc(e.target.value)}>
            {!images.length && <option value="">— sem imagens no projeto —</option>}
            {images.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn ghost small" onClick={() => void importDialog()}>
          <Icon name="import" /> Importar
        </button>
        <button className="btn ghost small" onClick={() => void frame()} title="O frame que o visor mostra agora">
          Frame do vídeo
        </button>
      </div>
      {op === 'editar' && <textarea className="it-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex.: tira o carro da frente da casa e põe relva no passeio" />}
      {op === 'luz' && (
        <div className="mo-chips">
          {LIGHTS.map(([id, l]) => (
            <button key={id} className={light === id ? 'on' : ''} onClick={() => setLight(id)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {op === 'capa' && (
        <>
          <input className="fx-search" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título da capa (ex.: T3 com vista rio por 350 mil)" />
          <div className="mo-chips">
            {(['9:16', '16:9'] as const).map((r) => (
              <button key={r} className={ratio === r ? 'on' : ''} onClick={() => setRatio(r)}>
                {r === '9:16' ? 'Reels / TikTok 9:16' : 'YouTube 16:9'}
              </button>
            ))}
          </div>
          <p className="panel-sub">{brand ? `Cores e fonte do kit ${brand.name}.` : 'Sem kit de marca: escolhe um na página Motion para usar as cores do cliente.'}</p>
        </>
      )}
      {op === 'animar' && (
        <div className="mo-chips">
          {ANIMS.map(([id, l]) => (
            <button key={id} className={anim === id ? 'on' : ''} onClick={() => setAnim(id)}>
              {l}
            </button>
          ))}
          <label className="yt-opt">
            Segundos
            <select value={secs} onChange={(e) => setSecs(Number(e.target.value))}>
              {[3, 4, 5, 6, 8, 10].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="mo-row2">
        <button className="btn primary" disabled={!ready} onClick={() => void run()}>
          <Icon name="spark" /> {busy ? (op === 'animar' ? 'A animar…' : 'A gerar com IA… (até 1-2 min)') : OPS.find((o) => o[0] === op)![1]}
        </button>
        {busy && (
          <button className="btn ghost" onClick={() => void window.ec.imageCancel()}>
            Cancelar
          </button>
        )}
      </div>
      {err && <p className="panel-sub err">{err}</p>}
      <div className="it-compare">
        <figure>
          <figcaption>Antes</figcaption>
          {source ? <img src={mediaUrl(source.path)} alt="" /> : <div className="it-empty">Importa uma imagem ou usa o frame do vídeo.</div>}
        </figure>
        <figure className={out?.kind === 'image' && op === 'fundo' ? 'checker' : ''}>
          <figcaption>Depois</figcaption>
          {out ? out.kind === 'video' ? <video src={mediaUrl(out.file)} autoPlay loop muted controls /> : <img src={mediaUrl(out.file)} alt="" /> : <div className="it-empty">{busy ? 'A trabalhar…' : 'O resultado aparece aqui.'}</div>}
        </figure>
      </div>
      {out && (
        <div className="mo-row2">
          <button className="btn primary" onClick={place}>
            <Icon name="plus" /> Pôr na timeline
          </button>
          <button className="btn ghost" onClick={() => void window.ec.reveal(out.file)}>
            <Icon name="folder" /> Abrir pasta
          </button>
        </div>
      )}
      <p className="panel-sub">Edições com IA: GPT Image pela tua conta ChatGPT (Codex). Ideias do ArtCraft (Apache 2.0 / MIT).</p>
    </div>
  );
}
