// The 12 motion templates of the Motion page (Remotion components). Each one is a pure function of the
// frame and its props; the registry at the end describes their editable fields for the Properties panel.
import type { ComponentType, ReactNode } from 'react';
import { AbsoluteFill, interpolate, random, useCurrentFrame, useVideoConfig } from 'remotion';
import { CUSTOM_EXAMPLE, CustomMotion } from './custom';
import { Base, EASES, EaseName, Stage, glass, metal, rgba, shade, useProgress, useUnit, withBase } from './kit';

// ---------- Título cinema ----------
export interface TituloProps extends Base { title?: string; subtitle?: string }
export function TituloCinema(raw: TituloProps) {
  const p = withBase({ title: 'TÍTULO CINEMA', subtitle: '', ...raw });
  const { u, W } = useUnit();
  const sweep = useProgress(0.3, 1.2, 'apple');
  const track = interpolate(useProgress(0, 2.5, 'apple_out'), [0, 1], [1.2, 0.35]);
  const line = useProgress(0.4, 0.8);
  const subA = useProgress(0.7, 0.6);
  return (
    <Stage p={p}>
      <div style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
        <div style={{ position: 'relative', fontSize: Math.min(9 * u, (W * 0.86) / Math.max(4, p.title.length * (0.72 + track))), fontWeight: 800, letterSpacing: `${track}em`, ...metal(p.color) }}>
          {p.title}
          <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(100deg, transparent ${sweep * 120 - 30}%, rgba(255,255,255,0.75) ${sweep * 120 - 15}%, transparent ${sweep * 120}%)`, mixBlendMode: 'overlay', WebkitBackgroundClip: 'text', backgroundClip: 'text' }} />
        </div>
        <div style={{ height: 0.3 * u, width: `${line * 100}%`, margin: `${1.4 * u}px auto`, background: `linear-gradient(90deg, transparent, ${p.color}, transparent)` }} />
        {p.subtitle ? <div style={{ fontSize: 3.4 * u, fontWeight: 500, letterSpacing: '0.3em', opacity: subA }}>{p.subtitle}</div> : null}
      </div>
    </Stage>
  );
}

// ---------- Lower third ----------
export interface LowerProps extends Base { name?: string; role?: string }
export function LowerThird(raw: LowerProps) {
  const p = withBase({ name: 'Nome Apelido', role: 'Consultora imobiliária', y: 0.78, entrance: 'esquerda', ...raw });
  const { u } = useUnit();
  const bar = useProgress(0, 0.5);
  const txt = useProgress(0.25, 0.6);
  return (
    <Stage p={p}>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 1.4 * u }}>
        <div style={{ width: 0.9 * u, borderRadius: u, background: p.color, transform: `scaleY(${bar})`, boxShadow: `0 0 ${2 * u}px ${rgba(p.color, 0.7)}` }} />
        <div style={{ ...glass(u, p.color), padding: `${1.6 * u}px ${3 * u}px`, clipPath: `inset(0 ${(1 - bar) * 100}% 0 0 round ${2.4 * u}px)` }}>
          <div style={{ fontSize: 5 * u, fontWeight: 700, whiteSpace: 'nowrap', opacity: txt, transform: `translateY(${(1 - txt) * 2 * u}px)` }}>{p.name}</div>
          <div style={{ fontSize: 3 * u, fontWeight: 500, color: shade(p.color, 0.2), whiteSpace: 'nowrap', opacity: useProgress(0.4, 0.6) }}>{p.role}</div>
        </div>
      </div>
    </Stage>
  );
}

// ---------- Contador de preço ----------
export interface ContadorProps extends Base { value?: number; prefix?: string; suffix?: string; subtitle?: string; countDur?: number }
export function ContadorPreco(raw: ContadorProps) {
  const p = withBase({ value: 350000, prefix: '', suffix: ' €', subtitle: 'T3 · 120 m² · Setúbal', countDur: 1.6, ...raw });
  const { u } = useUnit();
  const k = useProgress(0.15, p.countDur, 'apple_out');
  const n = Math.round(p.value * k);
  const shown = n.toLocaleString('pt-PT').replace(/ | /g, ' ');
  const subA = useProgress(0.8, 0.6);
  const glow = 0.35 + 0.35 * Math.sin(useCurrentFrame() / 9);
  return (
    <Stage p={p}>
      <div style={{ ...glass(u, p.color), padding: `${2.2 * u}px ${5 * u}px`, textAlign: 'center', boxShadow: `0 0 ${6 * u}px ${rgba(p.color, glow)}, 0 ${u}px ${4 * u}px rgba(0,0,0,0.5)` }}>
        <div style={{ fontSize: 11 * u, fontWeight: 800, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', ...metal(p.color) }}>{p.prefix}{shown}{p.suffix}</div>
        {p.subtitle ? <div style={{ fontSize: 3.8 * u, fontWeight: 500, marginTop: 0.4 * u, opacity: subA }}>{p.subtitle}</div> : null}
      </div>
    </Stage>
  );
}

// ---------- Cartão de imóvel ----------
export interface CartaoProps extends Base { price?: string; typology?: string; area?: string; place?: string }
export function CartaoImovel(raw: CartaoProps) {
  const p = withBase({ price: '350 000 €', typology: 'T3', area: '120 m²', place: 'Setúbal', y: 0.72, ...raw });
  const { u } = useUnit();
  const items = [p.typology, p.area, p.place].filter(Boolean);
  return (
    <Stage p={p}>
      <div style={{ ...glass(u, p.color), padding: `${2.4 * u}px ${3.6 * u}px`, minWidth: 52 * u }}>
        <div style={{ fontSize: 3 * u, fontWeight: 600, letterSpacing: '0.25em', color: shade(p.color, 0.15), opacity: useProgress(0.2, 0.5) }}>À VENDA</div>
        <div style={{ fontSize: 9 * u, fontWeight: 800, whiteSpace: 'nowrap', ...metal(p.color) }}>{p.price}</div>
        <div style={{ display: 'flex', gap: 1.2 * u, marginTop: 1.2 * u }}>
          {items.map((it, i) => (
            <Chip key={i} u={u} accent={p.color} delay={0.45 + i * 0.12}>{it}</Chip>
          ))}
        </div>
      </div>
    </Stage>
  );
}
function Chip({ u, accent, delay, children }: { u: number; accent: string; delay: number; children: React.ReactNode }) {
  const a = useProgress(delay, 0.45, 'apple_pop');
  return (
    <div style={{ fontSize: 3.3 * u, fontWeight: 600, padding: `${0.6 * u}px ${1.6 * u}px`, borderRadius: 4 * u, border: `${0.15 * u}px solid ${rgba(accent, 0.6)}`, background: rgba(accent, 0.12), opacity: Math.min(1, a * 1.5), transform: `scale(${0.7 + 0.3 * a})`, whiteSpace: 'nowrap' }}>{children}</div>
  );
}

// ---------- Lista 1-2-3 ----------
export interface ListaProps extends Base { title?: string; items?: string }
export function Lista(raw: ListaProps) {
  const p = withBase({ title: '', items: 'Visitar o imóvel\nAnalisar a proposta\nFechar negócio', entrance: 'desvanecer', ...raw });
  const { u } = useUnit();
  const { fps, durationInFrames } = useVideoConfig();
  const list = p.items.split('\n').map((s) => s.trim()).filter(Boolean);
  const step = Math.min(0.7, (durationInFrames / fps - 1.2) / Math.max(1, list.length));
  return (
    <Stage p={p}>
      <div style={{ ...glass(u, p.color), padding: `${2.4 * u}px ${3.6 * u}px`, minWidth: 56 * u }}>
        {p.title ? <div style={{ fontSize: 4.6 * u, fontWeight: 800, marginBottom: 1.4 * u, ...metal(p.color) }}>{p.title}</div> : null}
        {list.map((it, i) => <ListRow key={i} u={u} n={i + 1} text={it} accent={p.color} delay={0.3 + i * step} />)}
      </div>
    </Stage>
  );
}
function ListRow({ u, n, text, accent, delay }: { u: number; n: number; text: string; accent: string; delay: number }) {
  const a = useProgress(delay, 0.5);
  const c = useProgress(delay + 0.1, 0.4, 'apple_pop');
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2 * u, margin: `${0.9 * u}px 0`, opacity: a, transform: `translateX(${(1 - a) * -4 * u}px)` }}>
      <div style={{ width: 6.4 * u, height: 6.4 * u, borderRadius: '50%', border: `${0.3 * u}px solid ${accent}`, display: 'grid', placeItems: 'center', fontSize: 3.6 * u, fontWeight: 800, color: accent, transform: `scale(${c})`, boxShadow: `0 0 ${2 * u}px ${rgba(accent, 0.5)}` }}>{n}</div>
      <div style={{ fontSize: 4.2 * u, fontWeight: 600, whiteSpace: 'nowrap' }}>{text}</div>
    </div>
  );
}

// ---------- Ícones animados ----------
const ICONS: Record<string, string> = {
  casa: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5',
  chave: 'M14.5 4a5.5 5.5 0 1 1-4.9 8L4 17.6V20h3v-2h2v-2h2l1.1-1.1A5.5 5.5 0 0 1 14.5 4zM16.5 7.5h.01',
  euro: 'M17 6.5A7 7 0 1 0 17 17.5M4 10.5h9M4 13.5h9',
  check: 'M4 12.5l5 5L20 6.5',
  pin: 'M12 21s-7-6.3-7-11.5A7 7 0 0 1 19 9.5C19 14.7 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  calendario: 'M4 6.5h16V20H4zM4 10.5h16M8.5 4v4M15.5 4v4',
  grafico: 'M4 20h16M7 16v-4M11 16V9M15 16v-6M19 16V5',
  coracao: 'M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10z',
};
export interface IconesProps extends Base { icons?: string; labels?: string }
export function Icones(raw: IconesProps) {
  const p = withBase({ icons: 'casa,pin,calendario,grafico', labels: '', entrance: 'nenhuma', ...raw });
  const { u } = useUnit();
  const names = p.icons.split(',').map((s) => s.trim()).filter((s) => ICONS[s]);
  const labels = p.labels.split(',').map((s) => s.trim());
  return (
    <Stage p={p}>
      <div style={{ display: 'flex', gap: 5 * u }}>
        {names.map((n, i) => <IconDraw key={n + i} u={u} d={ICONS[n]!} label={labels[i] || ''} accent={p.color} delay={0.1 + i * 0.18} />)}
      </div>
    </Stage>
  );
}
function IconDraw({ u, d, label, accent, delay }: { u: number; d: string; label: string; accent: string; delay: number }) {
  const draw = useProgress(delay, 0.9, 'apple');
  const pop = useProgress(delay, 0.5, 'apple_pop');
  const float = Math.sin((useCurrentFrame() / 30 + delay) * 2.2) * 0.5 * u;
  return (
    <div style={{ textAlign: 'center', transform: `translateY(${float}px) scale(${0.6 + 0.4 * pop})`, opacity: Math.min(1, pop * 2) }}>
      <svg width={14 * u} height={14 * u} viewBox="0 0 24 24" fill="none" style={{ filter: `drop-shadow(0 0 ${1.2 * u}px ${rgba(accent, 0.7)})` }}>
        <path d={d} stroke={accent} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
      </svg>
      {label ? <div style={{ fontSize: 3.2 * u, fontWeight: 600, marginTop: 0.6 * u }}>{label}</div> : null}
    </div>
  );
}

// ---------- Seta a apontar ----------
export interface SetaProps extends Base { label?: string; angle?: number; circle?: boolean }
export function Seta(raw: SetaProps) {
  const p = withBase({ label: 'Olha aqui', angle: 0, circle: true, entrance: 'nenhuma', exit: 'desvanecer', ...raw });
  const { u } = useUnit();
  const draw = useProgress(0.05, 0.7, 'apple');
  const ring = useProgress(0.6, 0.7, 'apple');
  const head = useProgress(0.6, 0.3, 'apple_pop');
  const labelA = useProgress(0.2, 0.5);
  const pulse = 1 + 0.04 * Math.sin(useCurrentFrame() / 5);
  return (
    <Stage p={p}>
      <div style={{ position: 'relative', width: 40 * u, height: 24 * u, transform: `rotate(${p.angle}deg)` }}>
        <svg width={40 * u} height={24 * u} viewBox="0 0 100 60" fill="none" style={{ overflow: 'visible', filter: `drop-shadow(0 0 ${u}px ${rgba(p.color, 0.8)})` }}>
          <path d="M4 52 C 30 50, 55 40, 80 14" stroke={p.color} strokeWidth={4} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
          <path d="M66 12 L82 12 L80 28" stroke={p.color} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" opacity={head} transform={`translate(${(1 - head) * -4} ${(1 - head) * 4})`} />
          {p.circle ? <ellipse cx="88" cy="6" rx={14 * pulse} ry={10 * pulse} stroke={p.color} strokeWidth={2.5} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - ring} /> : null}
        </svg>
        {p.label ? <div style={{ position: 'absolute', left: 0, top: 24 * u, transform: `rotate(${-p.angle}deg)`, fontSize: 4.4 * u, fontWeight: 700, whiteSpace: 'nowrap', opacity: labelA, textShadow: '0 2px 10px rgba(0,0,0,0.6)' }}>{p.label}</div> : null}
      </div>
    </Stage>
  );
}

// ---------- CTA comenta VENDER ----------
export interface CtaProps extends Base { lead?: string; word?: string }
export function Cta(raw: CtaProps) {
  const p = withBase({ lead: 'COMENTA', word: 'VENDER', color: '#2F7CF6', y: 0.7, entrance: 'escala', ...raw });
  const { u } = useUnit();
  const f = useCurrentFrame();
  const bounce = useProgress(0.35, 0.5, 'apple_pop');
  const wob = Math.sin(f / 4) * 3 * Math.max(0, 1 - f / 45);
  return (
    <Stage p={p}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 2 * u }}>
        <svg width={12 * u} height={12 * u} viewBox="0 0 24 24" fill="none" style={{ transform: `rotate(${wob}deg)` }}>
          <path d="M4 5.5h16v10H10l-5 4v-4H4z" fill={rgba(p.color, 0.18)} stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" />
          {[8.5, 12, 15.5].map((cx, i) => <circle key={i} cx={cx} cy={10.5} r={1.1} fill="#fff" opacity={0.4 + 0.6 * Math.max(0, Math.sin(f / 5 - i))} />)}
        </svg>
        <div>
          <div style={{ fontSize: 4.6 * u, fontWeight: 700, letterSpacing: '0.12em' }}>{p.lead}</div>
          <div style={{ marginTop: 0.6 * u, fontSize: 7.4 * u, fontWeight: 900, padding: `${0.4 * u}px ${2.6 * u}px`, borderRadius: 1.6 * u, background: `linear-gradient(180deg, ${shade(p.color, 0.25)}, ${p.color})`, boxShadow: `0 ${0.6 * u}px ${3 * u}px ${rgba(p.color, 0.6)}`, transform: `scale(${0.5 + 0.5 * bounce}) rotate(${-2 * (1 - bounce)}deg)`, color: '#fff', whiteSpace: 'nowrap' }}>{p.word}</div>
        </div>
      </div>
    </Stage>
  );
}

// ---------- Barra de progresso ----------
export interface ProgressoProps extends Base { height?: number }
export function Progresso(raw: ProgressoProps) {
  const p = withBase({ height: 0.8, entrance: 'nenhuma', exit: 'nenhuma', ...raw });
  const { W, u } = useUnit();
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const k = f / Math.max(1, durationInFrames - 1);
  return (
    <AbsoluteFill style={{ background: p.bg || 'transparent' }}>
      <div style={{ position: 'absolute', left: 0, top: `${p.y * 100}%`, width: W, height: p.height * u, background: 'rgba(255,255,255,0.18)' }}>
        <div style={{ width: `${k * 100}%`, height: '100%', background: `linear-gradient(90deg, ${shade(p.color, -0.2)}, ${p.color})`, boxShadow: `0 0 ${1.5 * u}px ${rgba(p.color, 0.8)}` }} />
      </div>
    </AbsoluteFill>
  );
}

// ---------- Logo reveal ----------
export interface LogoProps extends Base { text?: string; tagline?: string }
export function LogoReveal(raw: LogoProps) {
  const p = withBase({ text: 'ELITE', tagline: 'AGENCY', entrance: 'nenhuma', ...raw });
  const { u } = useUnit();
  const f = useCurrentFrame();
  const ring = useProgress(0, 0.9, 'apple');
  const letters = p.text.split('');
  const flare = useProgress(0.9, 0.7, 'apple');
  return (
    <Stage p={p}>
      <div style={{ position: 'relative', textAlign: 'center' }}>
        <div style={{ position: 'absolute', left: '50%', top: '42%', width: 60 * u, height: 60 * u, transform: `translate(-50%,-50%) scale(${0.4 + ring * 0.8}) rotate(${f * 0.6}deg)`, borderRadius: '50%', border: `${0.25 * u}px solid ${rgba(p.color, 0.6 * (1 - flare * 0.7))}`, boxShadow: `0 0 ${4 * u}px ${rgba(p.color, 0.4)}` }} />
        <div style={{ display: 'flex', justifyContent: 'center', fontSize: 13 * u, fontWeight: 900, letterSpacing: '0.08em' }}>
          {letters.map((ch, i) => <Letter key={i} ch={ch} i={i} u={u} accent={p.color} />)}
        </div>
        <div style={{ fontSize: 3.6 * u, fontWeight: 500, letterSpacing: `${0.2 + 0.4 * flare}em`, opacity: flare }}>{p.tagline}</div>
        <div style={{ position: 'absolute', left: `${-20 + flare * 140}%`, top: 0, bottom: 0, width: 10 * u, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)', filter: `blur(${u}px)`, opacity: flare < 1 ? 1 : 0, mixBlendMode: 'overlay' }} />
      </div>
    </Stage>
  );
}
function Letter({ ch, i, u, accent }: { ch: string; i: number; u: number; accent: string }) {
  const a = useProgress(0.25 + i * 0.07, 0.6, 'apple_out');
  return <span style={{ display: 'inline-block', opacity: a, transform: `translateY(${(1 - a) * 5 * u}px)`, filter: `blur(${(1 - a) * u}px)`, ...metal(accent) }}>{ch === ' ' ? ' ' : ch}</span>;
}

// ---------- Transição (light leak / whip) ----------
export interface TransicaoProps extends Base { kind?: 'luz' | 'whip' | 'flash' }
export function Transicao(raw: TransicaoProps) {
  const p = withBase({ kind: 'luz', entrance: 'nenhuma', exit: 'nenhuma', ...raw });
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { W, H } = useUnit();
  const k = f / Math.max(1, durationInFrames - 1);
  const peak = Math.sin(Math.PI * k);
  if (p.kind === 'flash') return <AbsoluteFill style={{ background: rgba('#FFFFFF', Math.pow(peak, 3)) }} />;
  if (p.kind === 'whip') {
    return (
      <AbsoluteFill style={{ overflow: 'hidden' }}>
        {Array.from({ length: 14 }, (_, i) => (
          <div key={i} style={{ position: 'absolute', top: (i / 14) * H, height: H / 14 + 2, left: interpolate(k, [0, 1], [-W * 1.5, W * 1.5]) + random(`w${i}`) * W * 0.4, width: W * (0.8 + random(`l${i}`) * 0.6), background: `linear-gradient(90deg, transparent, ${rgba(p.color, 0.35 + 0.4 * random(`a${i}`))}, rgba(255,255,255,0.7), transparent)`, filter: 'blur(6px)' }} />
        ))}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ mixBlendMode: 'screen' }}>
      <div style={{ position: 'absolute', inset: '-20%', background: `radial-gradient(ellipse at ${20 + k * 60}% ${30 + 20 * Math.sin(k * 3)}%, ${rgba(p.color, 0.95 * peak)}, transparent 45%), radial-gradient(ellipse at ${80 - k * 50}% 70%, ${rgba('#FF6A3D', 0.7 * peak)}, transparent 40%), radial-gradient(circle at 50% 50%, rgba(255,255,255,${0.5 * Math.pow(peak, 4)}), transparent 60%)`, filter: 'blur(30px)' }} />
    </AbsoluteFill>
  );
}

// ---------- Mapa com pin ----------
export interface MapaProps extends Base { place?: string; detail?: string }
export function MapaPin(raw: MapaProps) {
  const p = withBase({ place: 'Setúbal', detail: 'a 40 min de Lisboa', entrance: 'desvanecer', ...raw });
  const { u } = useUnit();
  const f = useCurrentFrame();
  const drop = useProgress(0.3, 0.6, 'apple_pop');
  const ripple = (f % 45) / 45;
  const grid = Array.from({ length: 9 }, (_, i) => i);
  return (
    <Stage p={p}>
      <div style={{ ...glass(u, p.color), width: 60 * u, height: 42 * u, position: 'relative', overflow: 'hidden' }}>
        <svg width="100%" height="100%" viewBox="0 0 100 70" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, opacity: 0.5 }}>
          {grid.map((i) => <line key={`h${i}`} x1="0" x2="100" y1={i * 9} y2={i * 9 + 4} stroke="rgba(255,255,255,0.12)" strokeWidth="0.3" />)}
          {grid.map((i) => <line key={`v${i}`} y1="0" y2="70" x1={i * 12} x2={i * 12 + 6} stroke="rgba(255,255,255,0.12)" strokeWidth="0.3" />)}
          <path d="M-5 50 C 20 40, 35 55, 55 38 S 85 20, 110 28" stroke={rgba(p.color, 0.6)} strokeWidth="1.2" fill="none" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - useProgress(0, 1, 'apple')} />
          <path d="M-5 20 C 25 25, 40 10, 70 18 S 95 45, 110 50" stroke="rgba(255,255,255,0.25)" strokeWidth="0.8" fill="none" />
        </svg>
        <div style={{ position: 'absolute', left: '50%', top: '46%', transform: 'translate(-50%,-50%)' }}>
          <div style={{ position: 'absolute', left: '50%', top: '100%', width: 10 * u * (1 + ripple * 2), height: 4 * u * (1 + ripple * 2), transform: 'translate(-50%,-50%)', borderRadius: '50%', border: `${0.2 * u}px solid ${rgba(p.color, 1 - ripple)}` }} />
          <svg width={9 * u} height={11 * u} viewBox="0 0 24 30" style={{ transform: `translateY(${(1 - drop) * -14 * u}px)`, opacity: Math.min(1, drop * 3), filter: `drop-shadow(0 ${0.6 * u}px ${u}px rgba(0,0,0,0.6))` }}>
            <path d="M12 29s-10-9.3-10-17A10 10 0 0 1 22 12c0 7.7-10 17-10 17z" fill={p.color} />
            <circle cx="12" cy="12" r="4" fill="#111" />
          </svg>
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 3 * u, textAlign: 'center', opacity: useProgress(0.7, 0.5) }}>
          <div style={{ fontSize: 5 * u, fontWeight: 800 }}>{p.place}</div>
          {p.detail ? <div style={{ fontSize: 2.8 * u, color: shade(p.color, 0.2) }}>{p.detail}</div> : null}
        </div>
      </div>
    </Stage>
  );
}

// ---------- Néon (cursive neon sign: tubes switch on with a flicker, then a soft buzz) ----------
export interface NeonProps extends Base { text?: string; text2?: string; tilt?: number; flicker?: boolean; size?: number }
export function Neon(raw: NeonProps) {
  const p = withBase({ text: 'Dale!', text2: '', color: '#FF4FD8', font: 'Neonderthaw', tilt: -6, flicker: true, size: 1, entrance: 'nenhuma', exit: 'desvanecer', ...raw });
  const { u } = useUnit();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  // Switching on: a few hard blinks in the first 0.45 s, then on; afterwards rare short dips (buzz).
  const blinks = [0.06, 0.12, 0.2, 0.27, 0.36];
  let on = t > 0.45 ? 1 : blinks.filter((b) => t > b).length % 2 ? 1 : 0.15;
  if (p.flicker && t > 0.45) {
    const k = Math.floor(t * 12);
    if (random(`n${k}`) > 0.94) on = 0.55 + 0.3 * random(`m${k}`);
  }
  const c = p.color;
  const glow = (a: number) =>
    [`0 0 ${0.25 * u}px rgba(255,255,255,${0.9 * a})`, `0 0 ${0.9 * u}px ${rgba(c, a)}`, `0 0 ${2.2 * u}px ${rgba(c, 0.9 * a)}`, `0 0 ${4.5 * u}px ${rgba(c, 0.7 * a)}`, `0 0 ${9 * u}px ${rgba(c, 0.5 * a)}`].join(', ');
  const line = (txt: string, size: number, i: number) => (
    <div key={i} style={{ position: 'relative', fontFamily: `'${p.font}', 'Great Vibes', cursive`, fontSize: size * u * p.size, lineHeight: 1.05, whiteSpace: 'nowrap' }}>
      <span style={{ position: 'absolute', inset: 0, color: shade(c, -0.55), opacity: 0.5 }}>{txt}</span>
      <span style={{ position: 'relative', color: shade(c, 0.75), opacity: on, textShadow: glow(on) }}>{txt}</span>
    </div>
  );
  return (
    <Stage p={p} style={{ textAlign: 'center' }}>
      <div style={{ transform: `rotate(${p.tilt}deg)`, filter: `drop-shadow(0 0 ${3 * u}px ${rgba(c, 0.35 * on)})` }}>
        {line(p.text, 22, 0)}
        {p.text2 ? line(p.text2, 15, 1) : null}
      </div>
    </Stage>
  );
}

// ---------- Retro anos 80 (outrun: striped chrome number + a line over it) ----------
export interface RetroProps extends Base { big?: string; top?: string; color2?: string; topFont?: string }
export function Retro(raw: RetroProps) {
  const p = withBase({ big: '305', top: 'Welcome to the', color: '#FF2BD6', color2: '#7B2BFF', font: 'Kanit', topFont: 'Georgia', entrance: 'nenhuma', ...raw });
  const { u, W } = useUnit();
  const a = useProgress(0, 0.55, 'apple_out');
  const top = useProgress(0.35, 0.5, 'apple_out');
  const f = useCurrentFrame();
  const slide = (f * 0.6) % 100;
  const size = Math.min(34 * u, (W * 0.9) / Math.max(2, p.big.length * 0.62));
  return (
    <Stage p={p} style={{ textAlign: 'center' }}>
      <div style={{ position: 'relative', transform: `scale(${1.35 - 0.35 * a})`, opacity: a, filter: `blur(${(1 - a) * 1.5 * u}px)` }}>
        <div
          style={{
            fontFamily: `'${p.font}', 'Arial Black', sans-serif`,
            fontStyle: 'italic',
            fontWeight: 900,
            fontSize: size,
            lineHeight: 0.95,
            letterSpacing: '-0.02em',
            backgroundImage: `repeating-linear-gradient(180deg, rgba(0,0,0,0) 0 ${0.95 * u}px, rgba(10,0,30,0.55) ${0.95 * u}px ${1.5 * u}px), linear-gradient(180deg, ${shade(p.color, 0.45)} 0%, ${p.color} 48%, ${p.color2} 100%)`,
            backgroundSize: `100% ${30 * u}px, 100% 100%`,
            backgroundPosition: `0 ${slide}%, 0 0`,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            WebkitTextStroke: `${0.25 * u}px ${shade(p.color, 0.5)}`,
            filter: `drop-shadow(0 0 ${1.5 * u}px ${rgba(p.color, 0.8)}) drop-shadow(0 0 ${4 * u}px ${rgba(p.color2, 0.6)})`,
            whiteSpace: 'nowrap',
          }}
        >
          {p.big}
        </div>
        {p.top ? (
          <div style={{ position: 'absolute', left: '50%', top: '38%', transform: `translate(-50%, -50%) translateY(${(1 - top) * 2 * u}px)`, opacity: top, fontFamily: `'${p.topFont}', 'Cormorant Garamond', serif`, fontSize: 7 * u, fontWeight: 600, color: p.textColor, whiteSpace: 'nowrap', textShadow: `0 ${0.3 * u}px ${1.2 * u}px rgba(0,0,0,0.6)` }}>
            {p.top}
          </div>
        ) : null}
      </div>
    </Stage>
  );
}

// ---------- Fundos escuros animados (idea from Eight Senses' dark backgrounds; drawn in code, loop-friendly) ----------
export interface FundoProps extends Base { kind?: 'gradiente' | 'luz' | 'bokeh' | 'grelha' | 'grao' | 'aurora'; base?: string; color2?: string }
export function Fundo(raw: FundoProps) {
  const p = withBase({ kind: 'gradiente', base: '#07070A', color: '#D4AF37', color2: '#3B4BFF', entrance: 'nenhuma', exit: 'nenhuma', ...raw });
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { W, H, u } = useUnit();
  const t = f / fps;
  const loop = (f / Math.max(1, durationInFrames)) * Math.PI * 2;
  const vignette = <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 45%, transparent 35%, rgba(0,0,0,0.75) 100%)' }} />;
  const grain = (
    <AbsoluteFill style={{ opacity: 0.08, mixBlendMode: 'overlay', backgroundImage: `repeating-radial-gradient(circle at ${(f * 37) % 100}% ${(f * 53) % 100}%, #fff 0 1px, transparent 1px 3px)` }} />
  );
  let layer: ReactNode = null;
  if (p.kind === 'gradiente') {
    layer = (
      <AbsoluteFill
        style={{
          background: `radial-gradient(60% 45% at ${50 + 22 * Math.cos(loop)}% ${40 + 15 * Math.sin(loop)}%, ${rgba(p.color, 0.32)}, transparent 70%), radial-gradient(55% 40% at ${50 - 25 * Math.sin(loop)}% ${65 + 12 * Math.cos(loop)}%, ${rgba(p.color2, 0.28)}, transparent 70%)`,
          filter: `blur(${3 * u}px)`,
        }}
      />
    );
  } else if (p.kind === 'luz') {
    layer = (
      <AbsoluteFill style={{ overflow: 'hidden' }}>
        {[0, 1, 2].map((i) => {
          const x = ((t * 0.12 + i / 3) % 1) * 160 - 30;
          return <div key={i} style={{ position: 'absolute', top: '-20%', left: `${x}%`, width: 18 * u, height: '140%', transform: 'rotate(18deg)', background: `linear-gradient(90deg, transparent, ${rgba(p.color, 0.22)}, transparent)`, filter: `blur(${2 * u}px)` }} />;
        })}
      </AbsoluteFill>
    );
  } else if (p.kind === 'bokeh') {
    layer = (
      <AbsoluteFill>
        {Array.from({ length: 22 }, (_, i) => {
          const r = (4 + random(`r${i}`) * 14) * u;
          const x = random(`x${i}`) * W + Math.sin(loop + i) * 3 * u;
          const y = ((random(`y${i}`) * H - t * (8 + 20 * random(`s${i}`)) * u) % H + H) % H;
          const c = random(`c${i}`) > 0.5 ? p.color : p.color2;
          return <div key={i} style={{ position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: '50%', background: `radial-gradient(circle, ${rgba(c, 0.35)}, ${rgba(c, 0.05)} 60%, transparent 70%)`, filter: `blur(${0.4 * u}px)` }} />;
        })}
      </AbsoluteFill>
    );
  } else if (p.kind === 'grelha') {
    const off = (t * 6 * u) % (8 * u);
    layer = (
      <AbsoluteFill style={{ perspective: 60 * u }}>
        <div style={{ position: 'absolute', left: '-50%', right: '-50%', bottom: '-10%', height: '70%', transform: 'rotateX(68deg)', transformOrigin: '50% 100%', backgroundImage: `linear-gradient(${rgba(p.color, 0.5)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(p.color, 0.5)} 1px, transparent 1px)`, backgroundSize: `${8 * u}px ${8 * u}px`, backgroundPosition: `0 ${off}px`, maskImage: 'linear-gradient(transparent, #000 60%)', WebkitMaskImage: 'linear-gradient(transparent, #000 60%)' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, top: '40%', height: 0.3 * u, background: rgba(p.color, 0.8), boxShadow: `0 0 ${4 * u}px ${rgba(p.color, 0.9)}` }} />
      </AbsoluteFill>
    );
  } else if (p.kind === 'aurora') {
    layer = (
      <AbsoluteFill style={{ filter: `blur(${5 * u}px)` }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ position: 'absolute', left: '-20%', right: '-20%', top: `${25 + i * 14 + 6 * Math.sin(loop + i * 2)}%`, height: 14 * u, borderRadius: '50%', transform: `rotate(${-8 + 6 * Math.sin(loop * 0.5 + i)}deg)`, background: `linear-gradient(90deg, transparent, ${rgba(i % 2 ? p.color2 : p.color, 0.35)}, transparent)` }} />
        ))}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: p.bg || p.base }}>
      {layer}
      {p.kind === 'grao' ? <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 40%, ${rgba(p.color, 0.12)}, transparent 70%)` }} /> : null}
      {grain}
      {vignette}
    </AbsoluteFill>
  );
}

// ---------- Infografias animadas (bars, line, ring, comparison) ----------
function parseData(s: string): { k: string; v: number }[] {
  return String(s || '')
    .split(/[,;\n]/)
    .map((x) => x.split(':'))
    .map(([k, v]) => ({ k: String(k ?? '').trim(), v: Number(String(v ?? '').replace(',', '.')) }))
    .filter((d) => d.k && Number.isFinite(d.v))
    .slice(0, 12);
}
const fmt = (n: number, dec = 0) => n.toLocaleString('pt-PT', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace(/ | /g, ' ');

export interface GraficoProps extends Base { kind?: 'barras' | 'linha' | 'anel' | 'comparar'; title?: string; data?: string; suffix?: string; percent?: number; color2?: string }
export function Grafico(raw: GraficoProps) {
  const p = withBase({ kind: 'barras', title: 'Preço médio por m²', data: '2022:2100, 2023:2350, 2024:2600, 2025:2900, 2026:3150', suffix: ' €', percent: 72, color2: '#FFFFFF', entrance: 'subir', ...raw });
  const { u } = useUnit();
  const data = parseData(p.data);
  const max = Math.max(1, ...data.map((d) => d.v));
  const head = useProgress(0.1, 0.5);
  const draw = useProgress(0.35, 1.4, 'apple_out');
  const panel = { ...glass(u, p.color), padding: `${3 * u}px ${3.5 * u}px`, width: 74 * u } as const;
  const title = p.title ? <div style={{ fontSize: 4.4 * u, fontWeight: 700, marginBottom: 2.2 * u, opacity: head }}>{p.title}</div> : null;
  if (p.kind === 'anel') {
    const pct = Math.max(0, Math.min(100, Number(p.percent) || 0));
    const R = 40;
    const C = 2 * Math.PI * R;
    return (
      <Stage p={p}>
        <div style={{ ...panel, width: 56 * u, textAlign: 'center' }}>
          {title}
          <div style={{ position: 'relative', width: 40 * u, height: 40 * u, margin: '0 auto' }}>
            <svg viewBox="0 0 100 100" width="100%" height="100%" style={{ transform: 'rotate(-90deg)' }}>
              <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="9" />
              <circle cx="50" cy="50" r={R} fill="none" stroke={p.color} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${C * (pct / 100) * draw} ${C}`} style={{ filter: `drop-shadow(0 0 ${0.8 * u}px ${rgba(p.color, 0.8)})` }} />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 10 * u, fontWeight: 800, ...metal(p.color) }}>{fmt(pct * draw)}%</div>
          </div>
        </div>
      </Stage>
    );
  }
  if (p.kind === 'comparar') {
    const [a, b] = data;
    return (
      <Stage p={p}>
        <div style={{ ...panel, width: 'auto', minWidth: 60 * u, display: 'flex', flexDirection: 'column', gap: 2 * u }}>
          {title}
          <div style={{ display: 'flex', gap: 3 * u, alignItems: 'flex-end', justifyContent: 'space-around' }}>
            {[a, b].filter(Boolean).map((d, i) => (
              <div key={i} style={{ textAlign: 'center', flex: 1 }}>
                <div style={{ fontSize: 6.2 * u, fontWeight: 800, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', ...(i === 0 ? metal(p.color) : { color: p.color2 }) }}>
                  {fmt(d!.v * draw)}
                  {p.suffix}
                </div>
                <div style={{ fontSize: 3.6 * u, opacity: 0.85 }}>{d!.k}</div>
              </div>
            ))}
          </div>
        </div>
      </Stage>
    );
  }
  if (p.kind === 'linha') {
    const n = Math.max(2, data.length);
    const pts = data.map((d, i) => [5 + (90 * i) / (n - 1), 92 - (d.v / max) * 80] as const);
    const path = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
    const shown = Math.floor(draw * (data.length - 1) + 1e-6);
    return (
      <Stage p={p}>
        <div style={panel}>
          {title}
          <svg viewBox="0 0 100 100" width="100%" height={40 * u} preserveAspectRatio="none" style={{ overflow: 'visible' }}>
            <path d={path} fill="none" stroke={p.color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} style={{ filter: `drop-shadow(0 0 ${0.6 * u}px ${rgba(p.color, 0.9)})` }} />
            {pts.map(([x, y], i) => (i <= shown ? <circle key={i} cx={x} cy={y} r="1.8" fill={p.color2} /> : null))}
          </svg>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 3 * u, opacity: 0.8, marginTop: u }}>
            {data.map((d, i) => (
              <span key={i}>{d.k}</span>
            ))}
          </div>
          {data.length ? (
            <div style={{ fontSize: 7 * u, fontWeight: 800, marginTop: 1.4 * u, ...metal(p.color) }}>
              {fmt(data[Math.min(shown, data.length - 1)]!.v)}
              {p.suffix}
            </div>
          ) : null}
        </div>
      </Stage>
    );
  }
  return (
    <Stage p={p}>
      <div style={panel}>
        {title}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2 * u, height: 42 * u }}>
          {data.map((d, i) => {
            const k = Math.max(0, Math.min(1, draw * data.length - i * 0.6));
            return (
              <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                <div style={{ fontSize: 2.8 * u, fontWeight: 700, marginBottom: 0.6 * u, opacity: k }}>{fmt(d.v * k)}</div>
                <div style={{ width: '100%', height: `${(d.v / max) * 80 * k}%`, borderRadius: `${u}px ${u}px 0 0`, background: `linear-gradient(180deg, ${shade(p.color, 0.3)}, ${p.color})`, boxShadow: `0 0 ${1.5 * u}px ${rgba(p.color, 0.5)}` }} />
                <div style={{ fontSize: 3 * u, opacity: 0.8, marginTop: 0.8 * u }}>{d.k}</div>
              </div>
            );
          })}
        </div>
      </div>
    </Stage>
  );
}

// ---------- Anel 3D à volta da pessoa (idea from Eight Senses' 3D text around the speaker) ----------
// The text runs around a tilted ring that turns. half: 'frente' = only the letters on the near side,
// 'tras' = only the far side (the page puts the far side behind the person and the near side in front).
export interface Anel3dProps extends Base { text?: string; radius?: number; tilt?: number; speed?: number; half?: 'tudo' | 'frente' | 'tras'; size?: number; repeat?: number }
export function Anel3d(raw: Anel3dProps) {
  const p = withBase({ text: 'VENDA A SUA CASA', radius: 1, tilt: 14, speed: 0.25, half: 'tudo', size: 1, repeat: 2, y: 0.42, entrance: 'desvanecer', exit: 'desvanecer', ...raw });
  const { u } = useUnit();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const turn = (f / fps) * 360 * p.speed;
  const chars = Array.from(`${p.text} · `.repeat(Math.max(1, Math.round(p.repeat))));
  const R = 30 * u * p.radius;
  const step = 360 / chars.length;
  const fs = 6.5 * u * p.size;
  return (
    <Stage p={p}>
      <div style={{ position: 'relative', width: 2 * R, height: 2 * R, perspective: 140 * u }}>
        <div style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d', transform: `rotateX(${-p.tilt}deg)` }}>
          {chars.map((ch, i) => {
            const a = i * step + turn;
            const z = Math.cos((a * Math.PI) / 180);
            const near = z > 0;
            if ((p.half === 'frente' && !near) || (p.half === 'tras' && near)) return null;
            return (
              <span
                key={i}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: fs,
                  marginLeft: -fs / 2,
                  marginTop: -fs / 2,
                  fontSize: fs,
                  fontWeight: 900,
                  lineHeight: 1,
                  textAlign: 'center',
                  color: near ? p.textColor : shade(p.textColor, -0.35),
                  textShadow: near ? `0 0 ${1.2 * u}px ${rgba(p.color, 0.8)}` : 'none',
                  transform: `rotateY(${a}deg) translateZ(${R}px)`,
                  backfaceVisibility: 'visible',
                  opacity: near ? 1 : 0.75,
                }}
              >
                {ch === ' ' ? ' ' : ch}
              </span>
            );
          })}
        </div>
      </div>
    </Stage>
  );
}

// ---------- Fita de vidro (a glass ribbon waving across the frame, text running along it) ----------
export interface FitaProps extends Base { text?: string; thick?: number; wave?: number; speed?: number; color2?: string }
export function Fita(raw: FitaProps) {
  const p = withBase({ text: 'A SUA CASA · O SEU FUTURO · ', thick: 1, wave: 1, speed: 1, color: '#9B7BFF', color2: '#D9FF5B', y: 0.45, entrance: 'nenhuma', exit: 'desvanecer', ...raw });
  const { W, H, u } = useUnit();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  const draw = useProgress(0, 0.9, 'apple_out');
  const cy = p.y * H;
  const amp = 9 * u * p.wave;
  const pts = Array.from({ length: 9 }, (_, i) => {
    const x = -0.1 * W + (i / 8) * 1.2 * W;
    const y = cy + amp * Math.sin(i * 0.9 + t * 1.6) + (i - 4) * 1.2 * u;
    return [x, y] as const;
  });
  const d = pts.map(([x, y], i) => (i === 0 ? `M${x},${y}` : `S${x - 0.07 * W},${y} ${x},${y}`)).join(' ');
  const th = 9 * u * p.thick;
  const id = `fita-${Math.round(p.y * 1000)}`;
  const text = Array(6).fill(p.text).join('');
  return (
    <AbsoluteFill style={{ background: p.bg || 'transparent' }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <defs>
          <linearGradient id={`${id}-g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor={p.color} stopOpacity="0.85" />
            <stop offset="0.5" stopColor={p.color2} stopOpacity="0.85" />
            <stop offset="1" stopColor={p.color} stopOpacity="0.85" />
          </linearGradient>
          <path id={id} d={d} />
        </defs>
        <use href={`#${id}`} fill="none" stroke={`url(#${id}-g)`} strokeWidth={th} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} style={{ filter: `drop-shadow(0 ${u}px ${3 * u}px rgba(0,0,0,0.45))` }} />
        <use href={`#${id}`} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={th * 0.12} transform={`translate(0 ${-th * 0.28})`} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
        <text fontFamily={`'${p.font}', sans-serif`} fontWeight={800} fontSize={th * 0.5} fill={p.textColor} dominantBaseline="middle" opacity={draw}>
          <textPath href={`#${id}`} startOffset={`${-((t * 6 * p.speed) % 50)}%`}>
            {text}
          </textPath>
        </text>
      </svg>
    </AbsoluteFill>
  );
}

// ---------- Colagem estilo explicador (idea from Eight Senses' Vox-style collage) ----------
// Paper, torn strips, cut-out letters, tape and a red marker, moving on 12 fps "stop-motion" steps.
export interface ColagemProps extends Base { kind?: 'manchete' | 'recortes' | 'citacao'; title?: string; sub?: string; paper?: boolean; marker?: string }
export function Colagem(raw: ColagemProps) {
  const p = withBase({ kind: 'manchete', title: 'O preço das casas subiu 40 %', sub: 'Em 5 anos, em Setúbal', paper: true, marker: '#E0352B', color: '#E9DFC8', textColor: '#1B1A17', font: 'Georgia', entrance: 'nenhuma', exit: 'nenhuma', ...raw });
  const { W, H, u } = useUnit();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  // Stop-motion: everything moves on 12 fps steps with a little hand jitter.
  const step = Math.floor((f / fps) * 12);
  const jit = (k: string, a = 1) => (random(`${k}${step}`) - 0.5) * a * 0.35 * u;
  const tStep = step / 12;
  const appear = (from: number) => (tStep >= from ? 1 : 0);
  const paperBg = p.paper ? (
    <AbsoluteFill style={{ background: `radial-gradient(120% 90% at 30% 20%, ${shade(p.color, 0.25)}, ${p.color} 55%, ${shade(p.color, -0.18)})` }}>
      <AbsoluteFill style={{ opacity: 0.25, mixBlendMode: 'multiply', backgroundImage: `repeating-radial-gradient(circle at ${(step * 13) % 100}% ${(step * 29) % 100}%, rgba(80,60,30,0.5) 0 1px, transparent 1px 4px)` }} />
      <AbsoluteFill style={{ opacity: 0.18, backgroundImage: 'radial-gradient(rgba(0,0,0,0.6) 1px, transparent 1.4px)', backgroundSize: `${1.6 * u}px ${1.6 * u}px`, maskImage: 'linear-gradient(135deg, transparent 55%, #000)', WebkitMaskImage: 'linear-gradient(135deg, transparent 55%, #000)' }} />
    </AbsoluteFill>
  ) : null;
  const torn = (top: number, h: number, color: string, rot: number, key: string) => (
    <div
      style={{
        position: 'absolute',
        left: -0.05 * W,
        width: 1.1 * W,
        top: top * H,
        height: h * H,
        background: color,
        transform: `rotate(${rot}deg) translate(${jit(key)}px, ${jit(key + 'y')}px)`,
        clipPath: `polygon(${Array.from({ length: 24 }, (_, i) => `${(i / 23) * 100}% ${random(`${key}t${i}`) * 9}%`).join(',')}, ${Array.from({ length: 24 }, (_, i) => `${100 - (i / 23) * 100}% ${100 - random(`${key}b${i}`) * 9}%`).join(',')})`,
        boxShadow: '0 6px 18px rgba(0,0,0,0.25)',
      }}
    />
  );
  const tape = (x: number, y: number, rot: number) => <div style={{ position: 'absolute', left: x, top: y, width: 16 * u, height: 4.5 * u, background: 'rgba(255,248,220,0.6)', transform: `rotate(${rot}deg)`, boxShadow: '0 1px 3px rgba(0,0,0,0.15)' }} />;
  let body: ReactNode = null;
  if (p.kind === 'recortes') {
    // Ransom-note words: each letter cut from a different paper.
    const papers = ['#FFFFFF', '#F2E3B3', '#1B1A17', '#E0352B', '#D9D2C3', '#F7C948'];
    const fonts = ['Georgia', 'Arial Black', 'Courier New', 'Times New Roman', 'Impact', 'Verdana'];
    const letters = Array.from(p.title);
    body = (
      <div style={{ position: 'absolute', left: '50%', top: `${p.y * 100}%`, transform: 'translate(-50%,-50%)', width: 0.86 * W, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 0.8 * u }}>
        {letters.map((ch, i) => {
          if (ch === ' ') return <span key={i} style={{ width: 3 * u }} />;
          const bg = papers[Math.floor(random(`p${i}`) * papers.length)]!;
          const dark = bg === '#1B1A17' || bg === '#E0352B';
          return (
            <span key={i} style={{ opacity: appear(i * 0.05), padding: `${0.4 * u}px ${0.9 * u}px`, background: bg, color: dark ? '#FFFFFF' : '#1B1A17', fontFamily: fonts[Math.floor(random(`f${i}`) * fonts.length)], fontWeight: 900, fontSize: (7 + random(`s${i}`) * 4) * u, transform: `rotate(${(random(`r${i}`) - 0.5) * 14}deg) translate(${jit(`l${i}`)}px, ${jit(`m${i}`)}px)`, boxShadow: '0 3px 8px rgba(0,0,0,0.3)' }}>
              {ch}
            </span>
          );
        })}
      </div>
    );
  } else if (p.kind === 'citacao') {
    body = (
      <div style={{ position: 'absolute', left: '50%', top: `${p.y * 100}%`, width: 0.78 * W, transform: `translate(-50%,-50%) rotate(-2deg) translate(${jit('q')}px, ${jit('qy')}px)`, background: '#FFFDF6', padding: `${5 * u}px ${5 * u}px`, boxShadow: '0 10px 30px rgba(0,0,0,0.3)', opacity: appear(0.1) }}>
        {tape(-3 * u, -2 * u, -28)}
        {tape(0.78 * W - 12 * u, -2 * u, 24)}
        <div style={{ fontFamily: `'${p.font}', serif`, fontSize: 6.5 * u, lineHeight: 1.25, color: p.textColor, fontStyle: 'italic' }}>“{p.title}”</div>
        {p.sub ? <div style={{ marginTop: 2.5 * u, fontFamily: 'Courier New, monospace', fontSize: 3.6 * u, color: shade(p.textColor, 0.3), opacity: appear(0.5) }}>— {p.sub}</div> : null}
      </div>
    );
  } else {
    const draw = Math.min(1, Math.max(0, (tStep - 0.6) / 0.7));
    body = (
      <>
        {torn(p.y - 0.11, 0.2, '#FFFDF6', -2.5, 'a')}
        <div style={{ position: 'absolute', left: '50%', top: `${(p.y - 0.01) * 100}%`, width: 0.84 * W, transform: `translate(-50%,-50%) translate(${jit('h')}px, ${jit('hy')}px)`, textAlign: 'center', opacity: appear(0.15) }}>
          <div style={{ fontFamily: `'${p.font}', serif`, fontWeight: 700, fontSize: 8.4 * u, lineHeight: 1.08, color: p.textColor }}>{p.title}</div>
          <svg viewBox="0 0 100 30" preserveAspectRatio="none" style={{ position: 'absolute', left: '-4%', top: '-25%', width: '108%', height: '150%', overflow: 'visible' }}>
            <ellipse cx="50" cy="15" rx="49" ry="14" fill="none" stroke={p.marker} strokeWidth="1.1" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} transform="rotate(-3 50 15)" />
          </svg>
        </div>
        {p.sub ? (
          <div style={{ position: 'absolute', left: '50%', top: `${(p.y + 0.13) * 100}%`, transform: `translate(-50%,-50%) rotate(1.5deg) translate(${jit('s')}px, 0)`, background: p.textColor, color: p.color, padding: `${1 * u}px ${3 * u}px`, fontFamily: 'Courier New, monospace', fontWeight: 700, fontSize: 4.2 * u, opacity: appear(0.9), whiteSpace: 'nowrap' }}>
            {p.sub}
          </div>
        ) : null}
      </>
    );
  }
  return (
    <AbsoluteFill style={{ background: p.bg && !p.paper ? p.bg : 'transparent' }}>
      {paperBg}
      {body}
    </AbsoluteFill>
  );
}

// Pure 0..1 progress (no hook), for items inside loops whose count can change while editing.
const prog = (t: number, from: number, len: number, ease: EaseName = 'apple_out'): number =>
  interpolate(t, [from, from + Math.max(0.01, len)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASES[ease] });

// ---------- Cartão com ícones a orbitar (idea from edita.visuals' template card) ----------
// A glossy card in the middle; badges pop out of it on a spring and then orbit slowly around it.
export interface OrbitaProps extends Base { title?: string; sub?: string; badges?: string; color2?: string }
export function Orbita(raw: OrbitaProps) {
  const p = withBase({ title: 'use', sub: 'Modelos prontos', badges: 'casa,chave,euro,pin,calendario,grafico', color: '#2F5BFF', color2: '#0B1A6B', entrance: 'escala', ...raw });
  const { u } = useUnit();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  const card = useProgress(0, 0.6, 'apple_pop');
  const items = p.badges.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8);
  const R = 30 * u;
  return (
    <Stage p={p}>
      <div style={{ position: 'relative', width: 44 * u, height: 40 * u }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 4 * u, background: `linear-gradient(155deg, ${shade(p.color, 0.15)}, ${p.color2})`, boxShadow: `0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.45), inset 0 ${0.3 * u}px 0 rgba(255,255,255,0.35), 0 0 ${5 * u}px ${rgba(p.color, 0.45)}`, transform: `scale(${0.5 + 0.5 * card}) rotateX(${(1 - card) * 25}deg)`, opacity: Math.min(1, card * 2), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 3 * u }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: 4 * u, background: 'linear-gradient(180deg, rgba(255,255,255,0.22), transparent 45%)' }} />
          <div style={{ fontSize: 9 * u, fontWeight: 700, lineHeight: 1 }}>{p.title}</div>
          <div style={{ fontSize: 5.4 * u, fontWeight: 800, lineHeight: 1.1, color: '#7CFFB2', marginTop: 0.6 * u }}>{p.sub}</div>
        </div>
        {items.map((b, i) => {
          const pop = prog(t, 0.5 + i * 0.12, 0.7, 'apple_pop');
          const a = (i / items.length) * Math.PI * 2 + t * 0.6;
          const x = Math.cos(a) * R * pop;
          const y = Math.sin(a) * R * 0.85 * pop;
          const icon = ICONS[b];
          return (
            <div key={b + i} style={{ position: 'absolute', left: '50%', top: '50%', width: 10 * u, height: 10 * u, marginLeft: -5 * u, marginTop: -5 * u, transform: `translate(${x}px, ${y}px) scale(${pop}) rotate(${Math.sin(t * 2 + i) * 6}deg)`, borderRadius: 2.4 * u, background: 'linear-gradient(160deg, #26262C, #0E0E12)', border: `${0.18 * u}px solid rgba(255,255,255,0.18)`, boxShadow: '0 6px 16px rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 4 * u, fontWeight: 800, color: p.textColor, zIndex: Math.sin(a) > 0 ? 2 : 0 }}>
              {icon ? (
                <svg width={6 * u} height={6 * u} viewBox="0 0 24 24" fill="none"><path d={icon} stroke={shade(p.color, 0.45)} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></svg>
              ) : (
                b.slice(0, 3)
              )}
            </div>
          );
        })}
      </div>
    </Stage>
  );
}

// ---------- Capítulos com barra (idea from merekvb's 'Black hat strategy' header) ----------
// Small caps label, a bar split in N parts with a dot on the current one, and "lead + highlighted word".
export interface CapitulosProps extends Base { label?: string; lead?: string; word?: string; total?: number; current?: number }
export function Capitulos(raw: CapitulosProps) {
  const p = withBase({ label: 'ESTRATÉGIA', lead: 'Estuda', word: 'a escassez', total: 4, current: 1, color: '#2F6BFF', textColor: '#121214', y: 0.1, entrance: 'desvanecer', ...raw });
  const { u, W } = useUnit();
  const n = Math.max(1, Math.min(10, Math.round(p.total)));
  const cur = Math.max(1, Math.min(n, Math.round(p.current)));
  const fill = useProgress(0.15, 0.9, 'apple_out');
  const word = useProgress(0.35, 0.5);
  const w = 0.8 * W;
  const seg = (w - (n - 1) * 1.2 * u) / n;
  return (
    <Stage p={p}>
      <div style={{ width: w }}>
        <div style={{ fontSize: 2.4 * u, letterSpacing: '0.25em', fontWeight: 600, opacity: 0.55, marginBottom: 1.4 * u }}>{p.label}</div>
        <div style={{ display: 'flex', gap: 1.2 * u, alignItems: 'center', height: 2 * u }}>
          {Array.from({ length: n }, (_, i) => {
            const k = i + 1 < cur ? 1 : i + 1 === cur ? fill * 0.5 : 0;
            return (
              <div key={i} style={{ position: 'relative', width: seg, height: 0.6 * u, borderRadius: u, background: rgba(p.textColor, 0.15) }}>
                <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${k * 100}%`, borderRadius: u, background: p.color }} />
                {i + 1 === cur ? <div style={{ position: 'absolute', left: `${k * 100}%`, top: '50%', width: 2 * u, height: 2 * u, marginLeft: -u, marginTop: -u, borderRadius: '50%', background: p.color, boxShadow: `0 0 0 ${0.5 * u}px ${rgba(p.color, 0.25)}` }} /> : null}
              </div>
            );
          })}
        </div>
        <div style={{ fontSize: 4.6 * u, fontWeight: 700, marginTop: 1.8 * u, whiteSpace: 'nowrap' }}>
          {p.lead} <span style={{ color: p.color, opacity: word, display: 'inline-block', transform: `translateY(${(1 - word) * 1.5 * u}px)` }}>{p.word}</span>
        </div>
      </div>
    </Stage>
  );
}

// ---------- Perfil a crescer (idea from merekvb's Instagram stats) ----------
export interface PerfilProps extends Base { posts?: number; from?: number; to?: number; tabs?: string; countDur?: number }
export function Perfil(raw: PerfilProps) {
  const p = withBase({ posts: 48, from: 2362, to: 48500, tabs: 'Ano 1,Ano 3,Ano 5', countDur: 2.2, color: '#E1306C', textColor: '#121214', y: 0.16, entrance: 'desvanecer', ...raw });
  const { u } = useUnit();
  const tabs = p.tabs.split(',').map((s) => s.trim()).filter(Boolean);
  const k = useProgress(0.4, p.countDur, 'apple');
  const val = Math.round(p.from + (p.to - p.from) * k);
  const fmt = (n: number) => n.toLocaleString('en-US');
  const tab = Math.min(tabs.length - 1, Math.floor(k * tabs.length * 0.999));
  return (
    <Stage p={p}>
      <div style={{ width: 70 * u }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 * u }}>
          <div style={{ width: 13 * u, height: 13 * u, borderRadius: '50%', padding: 0.5 * u, background: `conic-gradient(from ${k * 360}deg, #FEDA75, #FA7E1E, ${p.color}, #962FBF, #4F5BD5, #FEDA75)` }}>
            <div style={{ width: '100%', height: '100%', borderRadius: '50%', background: '#D9D9DE', border: `${0.6 * u}px solid #fff` }} />
          </div>
          {[[p.posts, 'publicações'], [val, 'seguidores']].map(([n, l]) => (
            <div key={String(l)} style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 5.4 * u, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{fmt(Number(n))}</div>
              <div style={{ fontSize: 2.6 * u, opacity: 0.7 }}>{l}</div>
            </div>
          ))}
        </div>
        {tabs.length ? (
          <div style={{ position: 'relative', display: 'flex', marginTop: 3 * u, borderBottom: `${0.15 * u}px solid ${rgba(p.textColor, 0.15)}` }}>
            {tabs.map((t, i) => <div key={t + i} style={{ flex: 1, textAlign: 'center', fontSize: 2.8 * u, fontWeight: i === tab ? 800 : 500, opacity: i === tab ? 1 : 0.5, paddingBottom: 1.2 * u }}>{t}</div>)}
            <div style={{ position: 'absolute', bottom: -0.2 * u, height: 0.4 * u, width: `${100 / tabs.length}%`, left: `${(tab * 100) / tabs.length}%`, background: p.textColor }} />
          </div>
        ) : null}
      </div>
    </Stage>
  );
}

// ---------- Holograma de casa (idea from pires.visuals' 'Este terreno' reel) ----------
// A wireframe house draws itself over an empty plot, with scan rings pulsing on the ground.
export interface HologramaProps extends Base { label?: string; floors?: number }
export function Holograma(raw: HologramaProps) {
  const p = withBase({ label: 'Moradia T4 · 320 m²', floors: 2, color: '#5FD4FF', y: 0.55, entrance: 'nenhuma', ...raw });
  const { u } = useUnit();
  const f = useCurrentFrame();
  const draw = useProgress(0.3, 1.8, 'apple');
  const fillA = useProgress(1.6, 0.8);
  const lab = useProgress(1.9, 0.6);
  const floors = Math.max(1, Math.min(3, Math.round(p.floors)));
  // Isometric box helper: x right-down, z right-up, y up.
  const S = 2.5;
  const iso = (x: number, y: number, z: number): [number, number] => [50 + (x - z) * 0.87 * S, 58 + (x + z) * 0.5 * S - y * S];
  const lines: [number, number, number, number, number, number][] = [];
  const box = (x0: number, z0: number, y0: number, w: number, d: number, h: number) => {
    const c = [[x0, z0], [x0 + w, z0], [x0 + w, z0 + d], [x0, z0 + d]] as const;
    for (let i = 0; i < 4; i++) {
      const [ax, az] = c[i]!;
      const [bx, bz] = c[(i + 1) % 4]!;
      lines.push([ax, y0, az, bx, y0, bz], [ax, y0 + h, az, bx, y0 + h, bz], [ax, y0, az, ax, y0 + h, az]);
    }
  };
  for (let i = 0; i < floors; i++) box(i === floors - 1 && floors > 1 ? -2 : 0, 0, i * 7, i === floors - 1 && floors > 1 ? 18 : 14, 12, 7);
  // Windows on the front face.
  for (let i = 0; i < floors; i++) for (let w = 0; w < 3; w++) lines.push([2 + w * 4, i * 7 + 2, 12, 4 + w * 4, i * 7 + 2, 12], [2 + w * 4, i * 7 + 5, 12, 4 + w * 4, i * 7 + 5, 12]);
  const ring = (k: number) => {
    const ph = ((f / 30) * 0.6 + k / 3) % 1;
    const [cx, cy] = iso(7, 0, 6);
    return <ellipse key={k} cx={cx} cy={cy} rx={14 + ph * 34} ry={(14 + ph * 34) * 0.5} fill="none" stroke={p.color} strokeWidth={0.6} opacity={(1 - ph) * 0.8} />;
  };
  return (
    <Stage p={p}>
      <div style={{ position: 'relative', width: 70 * u, height: 70 * u }}>
        <svg viewBox="0 0 100 100" width="100%" height="100%" style={{ overflow: 'visible', filter: `drop-shadow(0 0 ${0.8 * u}px ${p.color})` }}>
          {[0, 1, 2].map(ring)}
          <polygon points={[iso(0, 0, 0), iso(14, 0, 0), iso(14, floors * 7, 0), iso(0, floors * 7, 0)].map((q) => q.join(',')).join(' ')} fill={rgba(p.color, 0.12 * fillA)} />
          <polygon points={[iso(0, 0, 0), iso(0, 0, 12), iso(0, floors * 7, 12), iso(0, floors * 7, 0)].map((q) => q.join(',')).join(' ')} fill={rgba(p.color, 0.2 * fillA)} />
          {lines.map(([x1, y1, z1, x2, y2, z2], i) => {
            const [a, b] = iso(x1, y1, z1);
            const [c, d] = iso(x2, y2, z2);
            const k = Math.max(0, Math.min(1, draw * 1.6 - (i / lines.length) * 0.6));
            return <line key={i} x1={a} y1={b} x2={a + (c - a) * k} y2={b + (d - b) * k} stroke={p.color} strokeWidth={0.45} strokeLinecap="round" />;
          })}
        </svg>
        {p.label ? <div style={{ position: 'absolute', left: '50%', bottom: -5 * u, transform: `translate(-50%, ${(1 - lab) * 2 * u}px)`, opacity: lab, whiteSpace: 'nowrap', fontSize: 3.6 * u, fontWeight: 700, padding: `${0.8 * u}px ${2.4 * u}px`, borderRadius: 4 * u, background: 'rgba(5,20,30,0.55)', border: `${0.15 * u}px solid ${rgba(p.color, 0.7)}`, color: '#E8FAFF' }}>{p.label}</div> : null}
      </div>
    </Stage>
  );
}

// ---------- Checklist com carimbo (idea from lowcodepedro's skills reel) ----------
export interface ChecklistProps extends Base { items?: string; stamp?: string }
export function Checklist(raw: ChecklistProps) {
  const p = withBase({ items: 'CORTE\nLEGENDA\nROSTO LIVRE', stamp: 'EDITADO', color: '#C8FF3D', entrance: 'nenhuma', ...raw });
  const { u } = useUnit();
  const t = useCurrentFrame() / useVideoConfig().fps;
  const items = p.items.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6);
  const stampA = prog(t, 0.4 + items.length * 0.45, 0.45, 'apple_pop');
  return (
    <Stage p={p}>
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 1.6 * u }}>
        {items.map((it, i) => {
          const a = prog(t, 0.15 + i * 0.45, 0.45, 'apple_out');
          const tick = prog(t, 0.4 + i * 0.45, 0.35, 'apple');
          return (
            <div key={it + i} style={{ display: 'flex', alignItems: 'center', gap: 2 * u, padding: `${1.4 * u}px ${2.4 * u}px`, borderRadius: 1.4 * u, background: 'rgba(12,14,16,0.82)', border: `${0.25 * u}px solid ${p.color}`, boxShadow: `0 0 ${2 * u}px ${rgba(p.color, 0.35)}`, opacity: a, transform: `translateX(${(1 - a) * 8 * u}px)`, minWidth: 34 * u }}>
              <div style={{ width: 3.4 * u, height: 3.4 * u, border: `${0.3 * u}px solid ${p.textColor}`, borderRadius: 0.6 * u }} />
              <div style={{ flex: 1, fontSize: 4.2 * u, fontWeight: 900, letterSpacing: '0.02em', whiteSpace: 'nowrap' }}>{it}</div>
              <svg width={4 * u} height={4 * u} viewBox="0 0 24 24" fill="none"><path d="M4 12.5 9.5 18 20 6.5" stroke={p.color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - tick} /></svg>
            </div>
          );
        })}
        {p.stamp ? (
          <div style={{ position: 'absolute', right: -6 * u, bottom: -7 * u, transform: `rotate(-8deg) scale(${0.4 + 0.6 * stampA})`, opacity: Math.min(1, stampA * 2), background: p.color, color: '#0B0B0B', fontSize: 5 * u, fontWeight: 900, padding: `${0.6 * u}px ${2.2 * u}px`, borderRadius: 0.8 * u, boxShadow: `0 0 ${3 * u}px ${rgba(p.color, 0.6)}`, whiteSpace: 'nowrap' }}>{p.stamp} ✓</div>
        ) : null}
      </div>
    </Stage>
  );
}

// ---------- Terminal / comando a escrever (idea from lowcodepedro's '/build' prompt) ----------
export interface TerminalProps extends Base { kind?: 'janela' | 'comando'; title?: string; lines?: string; bar?: boolean; cps?: number }
export function Terminal(raw: TerminalProps) {
  const p = withBase({ kind: 'janela', title: 'Claude Code', lines: 'github.com/elite/skills\ninstala estas skills', bar: true, cps: 22, color: '#C8FF3D', entrance: 'escala', ...raw });
  const { u } = useUnit();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = Math.max(0, f / fps - 0.35);
  const lines = p.lines.split('\n');
  let left = Math.floor(t * p.cps);
  const shown = lines.map((l) => {
    const s = l.slice(0, Math.max(0, left));
    left -= l.length + 3;
    return s;
  });
  const typedAll = left > 0;
  const caretOn = Math.floor(f / (fps * 0.5)) % 2 === 0;
  const lastIdx = Math.max(0, shown.findIndex((s, i) => s.length < (lines[i] ?? '').length));
  const curLine = typedAll ? lines.length - 1 : lastIdx;
  const barK = typedAll ? Math.min(1, (left / p.cps) / 1.5) : 0;
  const caret = <span style={{ display: 'inline-block', width: 0.4 * u, height: '1em', marginLeft: 0.2 * u, verticalAlign: '-0.15em', background: caretOn ? p.textColor : 'transparent' }} />;
  if (p.kind === 'comando') {
    const txt = lines.join(' ');
    const m = /^(\/\S+)(.*)$/.exec(shown.join(' '));
    return (
      <Stage p={p}>
        <div style={{ minWidth: 70 * u, maxWidth: 86 * u, padding: `${1.8 * u}px ${3 * u}px`, borderRadius: 3 * u, background: 'rgba(10,10,14,0.88)', border: `${0.25 * u}px solid ${rgba(p.color, 0.8)}`, boxShadow: `0 0 ${3 * u}px ${rgba(p.color, 0.35)}`, fontFamily: "'Cascadia Code', Consolas, monospace", fontSize: 4 * u, fontWeight: 600, lineHeight: 1.3 }}>
          {m ? <><span style={{ color: p.color }}>{m[1]}</span>{m[2]}</> : shown.join(' ')}
          {shown.join(' ').length < txt.length || caretOn ? caret : null}
        </div>
      </Stage>
    );
  }
  return (
    <Stage p={p}>
      <div style={{ width: 78 * u, borderRadius: 2 * u, background: 'linear-gradient(180deg, #232327, #161619)', border: `${0.15 * u}px solid rgba(255,255,255,0.12)`, boxShadow: `0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.55)`, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 0.9 * u, padding: `${1.2 * u}px ${2 * u}px`, background: 'rgba(255,255,255,0.04)', borderBottom: `${0.12 * u}px solid rgba(255,255,255,0.08)` }}>
          {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => <div key={c} style={{ width: 1.5 * u, height: 1.5 * u, borderRadius: '50%', background: c }} />)}
          <div style={{ marginLeft: 1.2 * u, fontSize: 2.6 * u, fontWeight: 700, opacity: 0.85 }}>{p.title}</div>
        </div>
        <div style={{ padding: `${2 * u}px ${2.6 * u}px ${2.6 * u}px`, fontFamily: "'Cascadia Code', Consolas, monospace", fontSize: 3.2 * u, lineHeight: 1.55 }}>
          {shown.map((s, i) => (s || i === curLine ? <div key={i}><span style={{ opacity: 0.5 }}>{'> '}</span>{s}{i === curLine ? caret : null}</div> : null))}
          {p.bar ? <div style={{ marginTop: 1.6 * u, height: 0.9 * u, borderRadius: u, background: 'rgba(255,255,255,0.1)', opacity: typedAll ? 1 : 0 }}><div style={{ height: '100%', width: `${barK * 100}%`, borderRadius: u, background: p.color, boxShadow: `0 0 ${1.5 * u}px ${p.color}` }} /></div> : null}
        </div>
      </div>
    </Stage>
  );
}

// ---------- Notificação com onda de voz (idea from lowcodepedro's 'Ideia nova' card) ----------
export interface NotificacaoProps extends Base { header?: string; text?: string; voice?: string }
export function Notificacao(raw: NotificacaoProps) {
  const p = withBase({ header: 'IDEIA NOVA', text: 'O teu editor, estratega e programador num só sítio.', voice: 'NA TUA VOZ', color: '#FF3D7F', textColor: '#141416', entrance: 'subir', ...raw });
  const { u } = useUnit();
  const f = useCurrentFrame();
  const txt = useProgress(0.35, 0.5);
  const voiceA = useProgress(0.6, 0.4);
  const bars = 28;
  return (
    <Stage p={p}>
      <div style={{ width: 72 * u, borderRadius: 2.6 * u, background: 'linear-gradient(180deg, #FFFFFF, #F1F1F4)', boxShadow: `0 ${1.6 * u}px ${5 * u}px rgba(0,0,0,0.35)`, padding: `${2.4 * u}px ${3 * u}px` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 1.2 * u, color: p.color, fontSize: 4.4 * u, fontWeight: 900 }}>
          <svg width={4.4 * u} height={4.4 * u} viewBox="0 0 24 24" fill="none"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" stroke={p.color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></svg>
          {p.header}
        </div>
        <div style={{ marginTop: 1.4 * u, fontSize: 3.8 * u, fontWeight: 800, lineHeight: 1.2, opacity: txt, transform: `translateY(${(1 - txt) * u}px)` }}>{p.text}</div>
        {p.voice ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 1.4 * u, marginTop: 1.8 * u, opacity: voiceA }}>
            <div style={{ fontSize: 2.2 * u, fontWeight: 800, opacity: 0.7, whiteSpace: 'nowrap' }}>◀︎ {p.voice}</div>
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 0.35 * u, height: 4 * u }}>
              {Array.from({ length: bars }, (_, i) => {
                const h = 0.25 + 0.75 * Math.abs(Math.sin(f / 4 + i * 0.9) * Math.sin(f / 11 + i * 0.37));
                return <div key={i} style={{ flex: 1, height: `${h * 100}%`, borderRadius: u, background: p.color }} />;
              })}
            </div>
          </div>
        ) : null}
      </div>
    </Stage>
  );
}

// ---------- Breaking news (idea from zachwusstig_realtor's comedy home tour) ----------
export interface NoticiaProps extends Base { tag?: string; headline?: string; ticker?: string }
export function Noticia(raw: NoticiaProps) {
  const p = withBase({ tag: 'ÚLTIMA HORA', headline: 'CASA VENDIDA EM 48 HORAS ACIMA DO PREÇO', ticker: 'Setúbal · T3 · 120 m² · 3 propostas · ', color: '#C8102E', y: 0.82, entrance: 'nenhuma', ...raw });
  const { u, W } = useUnit();
  const f = useCurrentFrame();
  const tagA = useProgress(0, 0.4, 'apple_out');
  const barA = useProgress(0.2, 0.5, 'apple_out');
  const txtA = useProgress(0.45, 0.5);
  const tick = p.ticker ? p.ticker.repeat(6) : '';
  return (
    <Stage p={p}>
      <div style={{ width: W, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        <div style={{ marginLeft: 0.06 * W, background: `linear-gradient(180deg, ${shade(p.color, 0.15)}, ${shade(p.color, -0.25)})`, color: '#fff', fontWeight: 900, fontSize: 3.6 * u, letterSpacing: '0.06em', padding: `${0.7 * u}px ${2.4 * u}px`, clipPath: `inset(0 ${(1 - tagA) * 100}% 0 0)`, whiteSpace: 'nowrap' }}>{p.tag}</div>
        <div style={{ width: 0.94 * W, marginLeft: 0.03 * W, background: '#FFFFFF', borderLeft: `${1.2 * u}px solid ${p.color}`, padding: `${1.4 * u}px ${2.4 * u}px`, clipPath: `inset(0 ${(1 - barA) * 100}% 0 0)`, boxShadow: '0 6px 20px rgba(0,0,0,0.35)' }}>
          <div style={{ color: shade(p.color, -0.15), fontWeight: 900, fontSize: 4.2 * u, lineHeight: 1.1, opacity: txtA, textTransform: 'uppercase' }}>{p.headline}</div>
        </div>
        {p.ticker ? (
          <div style={{ width: 0.94 * W, marginLeft: 0.03 * W, background: '#111', color: '#fff', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: 2.8 * u, fontWeight: 700, padding: `${0.6 * u}px 0`, opacity: barA }}>
            <span style={{ display: 'inline-block', transform: `translateX(${-((f * 0.25 * u) % (W * 1.5))}px)` }}>{tick}</span>
          </div>
        ) : null}
      </div>
    </Stage>
  );
}

// ---------- Registry ----------
export type FieldType = 'text' | 'longtext' | 'color' | 'number' | 'select' | 'bool';
export interface Field { k: string; label: string; type: FieldType; options?: [string, string][]; min?: number; max?: number; step?: number }
export type MotionCategory = 'IA' | 'Néon e retro' | 'Gráficos' | 'Fundos' | 'Colagem' | 'Interface' | 'Títulos' | 'Lower thirds' | 'Números' | 'Imobiliário' | 'Ícones' | 'Setas' | 'CTA' | 'Transições';
export interface MotionTemplate {
  id: string;
  label: string;
  category: MotionCategory;
  component: ComponentType<Record<string, unknown>>;
  /** Default length in seconds. */
  dur: number;
  defaults: Record<string, unknown>;
  fields: Field[];
}

const ENTRANCES: [string, string][] = [['subir', 'Subir + desfoque'], ['escala', 'Escala'], ['desvanecer', 'Desvanecer'], ['mascara', 'Máscara'], ['esquerda', 'Da esquerda'], ['nenhuma', 'Nenhuma']];
const EXITS: [string, string][] = [['desvanecer', 'Desvanecer'], ['descer', 'Descer'], ['escala', 'Escala'], ['nenhuma', 'Nenhuma']];
const EASE_OPTS: [string, string][] = [['apple_out', 'Apple'], ['apple', 'Apple suave'], ['apple_pop', 'Apple pop'], ['suave', 'Suave'], ['linear', 'Linear']];
export const COMMON: Field[] = [
  { k: 'color', label: 'Cor principal', type: 'color' },
  { k: 'textColor', label: 'Cor do texto', type: 'color' },
  { k: 'font', label: 'Fonte', type: 'select', options: [['Montserrat', 'Montserrat'], ['Segoe UI Variable Display', 'Segoe UI'], ['Bahnschrift', 'Bahnschrift'], ['Georgia', 'Georgia'], ['Great Vibes', 'Great Vibes'], ['Neonderthaw', 'Néon (Neonderthaw)'], ['Monoton', 'Retro (Monoton)'], ['Kanit', 'Kanit Black Italic']] },
  { k: 'entrance', label: 'Entrada', type: 'select', options: ENTRANCES },
  { k: 'exit', label: 'Saída', type: 'select', options: EXITS },
  { k: 'ease', label: 'Ease', type: 'select', options: EASE_OPTS },
  { k: 'x', label: 'Posição X', type: 'number', min: 0, max: 1, step: 0.01 },
  { k: 'y', label: 'Posição Y', type: 'number', min: 0, max: 1, step: 0.01 },
  { k: 'scale', label: 'Escala', type: 'number', min: 0.2, max: 3, step: 0.05 },
];
const T = (k: string, label: string): Field => ({ k, label, type: 'text' });

export const TEMPLATES: MotionTemplate[] = [
  { id: 'titulo', label: 'Título cinema', category: 'Títulos', component: TituloCinema as never, dur: 3.5, defaults: { title: 'TÍTULO CINEMA', subtitle: 'SUBTÍTULO' }, fields: [T('title', 'Texto'), T('subtitle', 'Subtítulo')] },
  { id: 'lower', label: 'Lower third', category: 'Lower thirds', component: LowerThird as never, dur: 4, defaults: { name: 'Nome Apelido', role: 'Consultora imobiliária', y: 0.78, entrance: 'esquerda' }, fields: [T('name', 'Nome'), T('role', 'Cargo')] },
  { id: 'contador', label: 'Contador de preço', category: 'Números', component: ContadorPreco as never, dur: 3, defaults: { value: 350000, prefix: '', suffix: ' €', subtitle: 'T3 · 120 m² · Setúbal', countDur: 1.6 }, fields: [{ k: 'value', label: 'Valor', type: 'number', min: 0, step: 1000 }, T('prefix', 'Antes'), T('suffix', 'Depois'), T('subtitle', 'Subtítulo'), { k: 'countDur', label: 'Tempo a contar (s)', type: 'number', min: 0.2, max: 6, step: 0.1 }] },
  { id: 'cartao', label: 'Cartão de imóvel', category: 'Imobiliário', component: CartaoImovel as never, dur: 4, defaults: { price: '350 000 €', typology: 'T3', area: '120 m²', place: 'Setúbal', y: 0.72 }, fields: [T('price', 'Preço'), T('typology', 'Tipologia'), T('area', 'Área'), T('place', 'Local')] },
  { id: 'lista', label: 'Lista 1-2-3', category: 'Títulos', component: Lista as never, dur: 4, defaults: { title: '', items: 'Visitar o imóvel\nAnalisar a proposta\nFechar negócio', entrance: 'desvanecer' }, fields: [T('title', 'Título'), { k: 'items', label: 'Pontos (um por linha)', type: 'longtext' }] },
  { id: 'icones', label: 'Ícones animados', category: 'Ícones', component: Icones as never, dur: 3, defaults: { icons: 'casa,pin,calendario,grafico', labels: '', entrance: 'nenhuma' }, fields: [{ k: 'icons', label: 'Ícones (casa, chave, euro, check, pin, calendario, grafico, coracao)', type: 'text' }, T('labels', 'Legendas (vírgulas)')] },
  { id: 'seta', label: 'Seta a apontar', category: 'Setas', component: Seta as never, dur: 2.5, defaults: { label: 'Olha aqui', angle: 0, circle: true, entrance: 'nenhuma', exit: 'desvanecer' }, fields: [T('label', 'Texto'), { k: 'angle', label: 'Ângulo', type: 'number', min: -180, max: 180, step: 5 }, { k: 'circle', label: 'Círculo no fim', type: 'bool' }] },
  { id: 'cta', label: 'CTA comenta VENDER', category: 'CTA', component: Cta as never, dur: 3, defaults: { lead: 'COMENTA', word: 'VENDER', color: '#2F7CF6', y: 0.7, entrance: 'escala' }, fields: [T('lead', 'Texto'), T('word', 'Palavra')] },
  { id: 'progresso', label: 'Barra de progresso', category: 'Títulos', component: Progresso as never, dur: 30, defaults: { y: 0.985, height: 0.8, entrance: 'nenhuma', exit: 'nenhuma' }, fields: [{ k: 'height', label: 'Espessura', type: 'number', min: 0.2, max: 3, step: 0.1 }] },
  { id: 'logo', label: 'Logo reveal', category: 'Títulos', component: LogoReveal as never, dur: 3, defaults: { text: 'ELITE', tagline: 'AGENCY', entrance: 'nenhuma' }, fields: [T('text', 'Marca'), T('tagline', 'Assinatura')] },
  { id: 'transicao', label: 'Transição de luz', category: 'Transições', component: Transicao as never, dur: 1, defaults: { kind: 'luz', entrance: 'nenhuma', exit: 'nenhuma' }, fields: [{ k: 'kind', label: 'Tipo', type: 'select', options: [['luz', 'Light leak'], ['whip', 'Whip'], ['flash', 'Flash']] }] },
  { id: 'custom', label: 'Motion em código', category: 'IA', component: CustomMotion as never, dur: 3, defaults: { code: CUSTOM_EXAMPLE, text: 'Olá' }, fields: [{ k: 'text', label: 'Texto', type: 'text' }] },
  { id: 'neon', label: 'Néon', category: 'Néon e retro', component: Neon as never, dur: 3, defaults: { text: 'Dale!', text2: '', color: '#FF4FD8', font: 'Neonderthaw', tilt: -6, flicker: true, size: 1, entrance: 'nenhuma', exit: 'desvanecer' }, fields: [T('text', 'Texto'), T('text2', 'Segunda linha'), { k: 'tilt', label: 'Inclinação', type: 'number', min: -30, max: 30, step: 1 }, { k: 'size', label: 'Tamanho', type: 'number', min: 0.3, max: 3, step: 0.05 }, { k: 'flicker', label: 'Tremeluzir', type: 'bool' }] },
  { id: 'retro', label: 'Retro anos 80', category: 'Néon e retro', component: Retro as never, dur: 3, defaults: { big: '305', top: 'Welcome to the', color: '#FF2BD6', color2: '#7B2BFF', font: 'Kanit', topFont: 'Georgia', entrance: 'nenhuma' }, fields: [T('big', 'Texto grande'), T('top', 'Linha por cima'), { k: 'color2', label: 'Cor 2 (gradiente)', type: 'color' }, { k: 'topFont', label: 'Fonte da linha', type: 'select', options: [['Georgia', 'Georgia'], ['Cormorant Garamond Medium', 'Cormorant'], ['Great Vibes', 'Great Vibes'], ['Neonderthaw', 'Néon']] }] },
  { id: 'grafico', label: 'Gráfico animado', category: 'Gráficos', component: Grafico as never, dur: 4, defaults: { kind: 'barras', title: 'Preço médio por m²', data: '2022:2100, 2023:2350, 2024:2600, 2025:2900, 2026:3150', suffix: ' €', percent: 72, color2: '#FFFFFF', entrance: 'subir' }, fields: [{ k: 'kind', label: 'Tipo', type: 'select', options: [['barras', 'Barras'], ['linha', 'Linha'], ['anel', 'Anel (%)'], ['comparar', 'Comparar 2 valores']] }, T('title', 'Título'), { k: 'data', label: 'Dados (nome:valor, …)', type: 'longtext' }, T('suffix', 'Unidade'), { k: 'percent', label: 'Percentagem (anel)', type: 'number', min: 0, max: 100, step: 1 }, { k: 'color2', label: 'Cor 2', type: 'color' }] },
  { id: 'fundo', label: 'Fundo escuro animado', category: 'Fundos', component: Fundo as never, dur: 8, defaults: { kind: 'gradiente', base: '#07070A', color: '#D4AF37', color2: '#3B4BFF', entrance: 'nenhuma', exit: 'nenhuma' }, fields: [{ k: 'kind', label: 'Tipo', type: 'select', options: [['gradiente', 'Gradiente a mexer'], ['luz', 'Raios de luz'], ['bokeh', 'Bokeh'], ['grelha', 'Grelha retro'], ['grao', 'Grão + vinheta'], ['aurora', 'Aurora']] }, { k: 'base', label: 'Cor de base', type: 'color' }, { k: 'color2', label: 'Cor 2', type: 'color' }] },
  { id: 'anel3d', label: 'Anel 3D à volta', category: 'Títulos', component: Anel3d as never, dur: 4, defaults: { text: 'VENDA A SUA CASA', radius: 1, tilt: 14, speed: 0.25, half: 'tudo', size: 1, repeat: 2, y: 0.42, entrance: 'desvanecer', exit: 'desvanecer' }, fields: [T('text', 'Texto'), { k: 'radius', label: 'Raio', type: 'number', min: 0.3, max: 2.5, step: 0.05 }, { k: 'tilt', label: 'Inclinação', type: 'number', min: -40, max: 40, step: 1 }, { k: 'speed', label: 'Voltas por segundo', type: 'number', min: -2, max: 2, step: 0.05 }, { k: 'repeat', label: 'Repetir texto', type: 'number', min: 1, max: 5, step: 1 }, { k: 'size', label: 'Tamanho das letras', type: 'number', min: 0.3, max: 3, step: 0.05 }, { k: 'half', label: 'Metade', type: 'select', options: [['tudo', 'Anel inteiro'], ['tras', 'Só a de trás'], ['frente', 'Só a da frente']] }] },
  { id: 'fita', label: 'Fita de vidro', category: 'Títulos', component: Fita as never, dur: 4, defaults: { text: 'A SUA CASA · O SEU FUTURO · ', thick: 1, wave: 1, speed: 1, color: '#9B7BFF', color2: '#D9FF5B', y: 0.45, entrance: 'nenhuma', exit: 'desvanecer' }, fields: [T('text', 'Texto na fita'), { k: 'thick', label: 'Espessura', type: 'number', min: 0.3, max: 3, step: 0.05 }, { k: 'wave', label: 'Ondulação', type: 'number', min: 0, max: 3, step: 0.05 }, { k: 'speed', label: 'Velocidade do texto', type: 'number', min: -4, max: 4, step: 0.1 }, { k: 'color2', label: 'Cor 2', type: 'color' }] },
  { id: 'colagem', label: 'Colagem (explicador)', category: 'Colagem', component: Colagem as never, dur: 4, defaults: { kind: 'manchete', title: 'O preço das casas subiu 40 %', sub: 'Em 5 anos, em Setúbal', paper: true, marker: '#E0352B', color: '#E9DFC8', textColor: '#1B1A17', font: 'Georgia', entrance: 'nenhuma', exit: 'nenhuma' }, fields: [{ k: 'kind', label: 'Tipo', type: 'select', options: [['manchete', 'Manchete em papel rasgado'], ['recortes', 'Letras recortadas'], ['citacao', 'Citação com fita-cola']] }, T('title', 'Texto'), T('sub', 'Linha de baixo'), { k: 'paper', label: 'Fundo de papel', type: 'bool' }, { k: 'marker', label: 'Cor do marcador', type: 'color' }] },
  { id: 'orbita', label: 'Cartão com ícones a orbitar', category: 'Ícones', component: Orbita as never, dur: 4, defaults: { title: 'use', sub: 'Modelos prontos', badges: 'casa,chave,euro,pin,calendario,grafico', color: '#2F5BFF', color2: '#0B1A6B', entrance: 'escala' }, fields: [T('title', 'Texto de cima'), T('sub', 'Texto de baixo'), { k: 'badges', label: 'Ícones (nomes: casa, chave, euro, pin… ou letras: Ps, Ai)', type: 'text' }, { k: 'color2', label: 'Cor 2', type: 'color' }] },
  { id: 'capitulos', label: 'Capítulos com barra', category: 'Títulos', component: Capitulos as never, dur: 4, defaults: { label: 'ESTRATÉGIA', lead: 'Estuda', word: 'a escassez', total: 4, current: 1, color: '#2F6BFF', textColor: '#121214', y: 0.1, entrance: 'desvanecer' }, fields: [T('label', 'Etiqueta'), T('lead', 'Texto'), T('word', 'Palavra em destaque'), { k: 'total', label: 'Nº de capítulos', type: 'number', min: 1, max: 10, step: 1 }, { k: 'current', label: 'Capítulo atual', type: 'number', min: 1, max: 10, step: 1 }] },
  { id: 'perfil', label: 'Perfil a crescer', category: 'Números', component: Perfil as never, dur: 4, defaults: { posts: 48, from: 2362, to: 48500, tabs: 'Ano 1,Ano 3,Ano 5', countDur: 2.2, color: '#E1306C', textColor: '#121214', y: 0.16, entrance: 'desvanecer' }, fields: [{ k: 'posts', label: 'Publicações', type: 'number', min: 0, max: 100000, step: 1 }, { k: 'from', label: 'Seguidores (de)', type: 'number', min: 0, max: 100000000, step: 1 }, { k: 'to', label: 'Seguidores (até)', type: 'number', min: 0, max: 100000000, step: 1 }, T('tabs', 'Separadores (vírgulas)'), { k: 'countDur', label: 'Duração da contagem (s)', type: 'number', min: 0.3, max: 10, step: 0.1 }] },
  { id: 'holograma', label: 'Holograma de casa', category: 'Imobiliário', component: Holograma as never, dur: 4, defaults: { label: 'Moradia T4 · 320 m²', floors: 2, color: '#5FD4FF', y: 0.55, entrance: 'nenhuma' }, fields: [T('label', 'Etiqueta'), { k: 'floors', label: 'Pisos', type: 'number', min: 1, max: 3, step: 1 }] },
  { id: 'checklist', label: 'Checklist com carimbo', category: 'Interface', component: Checklist as never, dur: 3.5, defaults: { items: 'CORTE\nLEGENDA\nROSTO LIVRE', stamp: 'EDITADO', color: '#C8FF3D', entrance: 'nenhuma' }, fields: [{ k: 'items', label: 'Itens (um por linha)', type: 'longtext' }, T('stamp', 'Carimbo')] },
  { id: 'terminal', label: 'Terminal / comando', category: 'Interface', component: Terminal as never, dur: 4, defaults: { kind: 'janela', title: 'Claude Code', lines: 'github.com/elite/skills\ninstala estas skills', bar: true, cps: 22, color: '#C8FF3D', entrance: 'escala' }, fields: [{ k: 'kind', label: 'Tipo', type: 'select', options: [['janela', 'Janela de terminal'], ['comando', 'Caixa de comando (/build …)']] }, T('title', 'Título da janela'), { k: 'lines', label: 'Linhas (uma por linha)', type: 'longtext' }, { k: 'bar', label: 'Barra de progresso no fim', type: 'bool' }, { k: 'cps', label: 'Letras por segundo', type: 'number', min: 4, max: 80, step: 1 }] },
  { id: 'notificacao', label: 'Notificação com voz', category: 'Interface', component: Notificacao as never, dur: 3.5, defaults: { header: 'IDEIA NOVA', text: 'O teu editor, estratega e programador num só sítio.', voice: 'NA TUA VOZ', color: '#FF3D7F', textColor: '#141416', entrance: 'subir' }, fields: [T('header', 'Cabeçalho'), { k: 'text', label: 'Texto', type: 'longtext' }, T('voice', 'Etiqueta da onda (vazio = sem onda)')] },
  { id: 'noticia', label: 'Última hora (notícia)', category: 'Lower thirds', component: Noticia as never, dur: 4, defaults: { tag: 'ÚLTIMA HORA', headline: 'CASA VENDIDA EM 48 HORAS ACIMA DO PREÇO', ticker: 'Setúbal · T3 · 120 m² · 3 propostas · ', color: '#C8102E', y: 0.82, entrance: 'nenhuma' }, fields: [T('tag', 'Etiqueta'), T('headline', 'Manchete'), T('ticker', 'Rodapé a correr (vazio = sem)')] },
  { id: 'mapa', label: 'Mapa com pin', category: 'Imobiliário', component: MapaPin as never, dur: 3.5, defaults: { place: 'Setúbal', detail: 'a 40 min de Lisboa', entrance: 'desvanecer' }, fields: [T('place', 'Local'), T('detail', 'Detalhe')] },
];

export const templateById = (id: string): MotionTemplate | undefined => TEMPLATES.find((t) => t.id === id);
