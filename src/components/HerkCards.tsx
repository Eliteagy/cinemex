// "Cartões" tab of the Motion page: the 406 Herk Edit Kit motion cards (MIT, motion/herk).
// Pick a card -> edit its texts (*palavra* = accent colour) and numbers -> Pôr na timeline.
// Thumbnails are rendered once on demand (hidden window, electron/cards.cjs) and cached.
import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store';
import { addHerkCard, cardAccent, herkCards } from '../cardActions';
import { mediaUrl } from '../lib/project';
import type { HerkCard } from '../types';

const STYLE: [string, string][] = [
  ['all', 'Todos'],
  ['kallaway', 'Kallaway (escuro)'],
  ['vox', 'Vox (papel)'],
];
const PURPOSE: [string, string][] = [
  ['all', 'Todos'],
  ['section', 'Títulos'],
  ['stat', 'Números'],
  ['overview', 'Resumos'],
  ['overlay', 'Sobre o vídeo'],
];
const PAGE = 24;

function Thumb({ card }: { card: HerkCard }) {
  const [src, setSrc] = useState<string | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let done = false;
    const io = new IntersectionObserver((e) => {
      if (done || !e.some((x) => x.isIntersecting)) return;
      done = true;
      io.disconnect();
      void window.ec
        .cardsStill(card.id, { accent: cardAccent() }, 0.7)
        .then((f) => setSrc(mediaUrl(f)))
        .catch(() => setSrc(''));
    });
    io.observe(el);
    return () => io.disconnect();
  }, [card.id]);
  return (
    <span ref={box} className={`mo-thumb hc-thumb${card.transparent ? ' alpha' : ''}`}>
      {src ? <img src={src} alt="" /> : <i>{src === '' ? 'sem pré-visualização' : '…'}</i>}
    </span>
  );
}

export function HerkCards() {
  const [cards, setCards] = useState<HerkCard[]>([]);
  const [style, setStyle] = useState('all');
  const [purpose, setPurpose] = useState('all');
  const [count, setCount] = useState(PAGE);
  const [sel, setSel] = useState<HerkCard | null>(null);
  const [slots, setSlots] = useState<Record<string, string>>({});
  const [knobs, setKnobs] = useState<Record<string, number>>({});
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<'pre' | 'por' | null>(null);
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState('');
  const canvas = useEditor((s) => s.project.canvas);

  useEffect(() => void herkCards().then(setCards).catch((e) => setErr((e as Error).message)), []);
  useEffect(() => window.ec.onCardsProgress((p) => setProg(p.p)), []);
  const list = cards.filter((c) => (style === 'all' || c.style === style) && (purpose === 'all' || c.purpose === purpose || (purpose === 'overview' && c.purpose === 'timeline')));

  const pick = (c: HerkCard) => {
    setSel(c);
    setSlots(Object.fromEntries(c.slots.map((s) => [s.name, s.text])));
    setKnobs(Object.fromEntries(c.knobs.map((k) => [k.attr, k.def])));
    setPreview(null);
    setErr('');
  };
  const run = async (kind: 'pre' | 'por') => {
    if (!sel) return;
    setBusy(kind);
    setErr('');
    setProg(0);
    try {
      if (kind === 'pre') setPreview(mediaUrl(await window.ec.cardsStill(sel.id, { slots, knobs, accent: cardAccent(), width: 960 }, 0.8)));
      else await addHerkCard(sel.id, { slots, knobs });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (sel)
    return (
      <div className="mo-lib hc-edit">
        <button className="btn ghost small" onClick={() => setSel(null)}>
          ← Todos os cartões
        </button>
        <h5 className="hc-title">
          {sel.name} <span>{sel.style === 'vox' ? 'Vox' : 'Kallaway'} · {sel.transparent ? 'sobre o vídeo (transparente)' : 'ecrã inteiro'}</span>
        </h5>
        <span className={`mo-thumb hc-thumb big${sel.transparent ? ' alpha' : ''}`}>{preview ? <img src={preview} alt="" /> : <Thumb card={sel} />}</span>
        {sel.about && <p className="hc-about">{sel.about}</p>}
        {sel.slots.map((s) => (
          <label key={s.name} className="hc-field">
            <span>
              {s.name}
              {s.hint ? <em> · {s.hint}</em> : null}
            </span>
            <input value={slots[s.name] ?? ''} onChange={(e) => setSlots({ ...slots, [s.name]: e.target.value })} />
          </label>
        ))}
        {sel.knobs.map((k) => (
          <label key={k.attr} className="hc-field">
            <span>
              {k.attr.replace(/^data-/, '')}
              {k.range ? <em> · {k.range}</em> : null}
            </span>
            <input type="number" step="any" value={knobs[k.attr] ?? k.def} onChange={(e) => setKnobs({ ...knobs, [k.attr]: Number(e.target.value) })} />
          </label>
        ))}
        <p className="hc-about">*palavra* fica na cor de destaque (a cor principal do kit de marca do projeto).{Math.abs(canvas.w / canvas.h - 16 / 9) > 0.02 ? ' O cartão é 16:9: num reel entra inteiro, dentro do quadro.' : ''} Alguns cartões têm pequenos textos fixos em inglês.</p>
        {err && <p className="yt-note err">{err}</p>}
        <div className="row">
          <button className="btn" disabled={busy !== null} onClick={() => void run('pre')}>
            {busy === 'pre' ? 'A ver…' : 'Pré-visualizar'}
          </button>
          {busy === 'por' ? (
            <button className="btn" onClick={() => void window.ec.cardsCancel()}>
              Parar ({Math.round(prog * 100)} %)
            </button>
          ) : (
            <button className="btn primary" disabled={busy !== null} onClick={() => void run('por')}>
              Pôr na timeline
            </button>
          )}
        </div>
      </div>
    );

  return (
    <div className="mo-lib">
      <div className="mo-chips" role="tablist" aria-label="Estilo">
        {STYLE.map(([k, l]) => (
          <button key={k} className={style === k ? 'on' : ''} onClick={() => (setStyle(k), setCount(PAGE))}>
            {l}
          </button>
        ))}
      </div>
      <div className="mo-chips" role="tablist" aria-label="Tipo">
        {PURPOSE.map(([k, l]) => (
          <button key={k} className={purpose === k ? 'on' : ''} onClick={() => (setPurpose(k), setCount(PAGE))}>
            {l}
          </button>
        ))}
      </div>
      {err && <p className="yt-note err">{err}</p>}
      <div className="mo-grid">
        {list.slice(0, count).map((c) => (
          <button key={c.id} className="mo-card" onClick={() => pick(c)} title={c.about}>
            <Thumb card={c} />
            <span className="mo-name">{c.name}</span>
          </button>
        ))}
      </div>
      {count < list.length && (
        <button className="btn ghost" onClick={() => setCount(count + PAGE)}>
          Mais cartões ({list.length - count})
        </button>
      )}
      <p className="hc-about">Cartões do Herk Edit Kit (MIT, Nate Herk).</p>
    </div>
  );
}
