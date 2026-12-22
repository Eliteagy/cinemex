// "OpenMontage" page (mocks: docs/design/openmontage-mock-v2-*.png): one question per screen.
// 1. "Que vídeo queres fazer?": one box, one button, four kinds of video.
// 2. "Gostas destas cenas?": the scene big on the left, all of them in a row, yes or change.
// 3. The finished video and "Pôr na timeline".
// The work is done by a separate engine (electron/openmontage.cjs, src/openmontageActions.ts).
import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store';
import { importDialog } from '../actions';
import { installOm, openOm, placeOm, refreshOm, replyOm, startOm, tryOm, useOm } from '../openmontageActions';
import { mediaUrl } from '../lib/project';
import { Icon } from './Icon';
import type { OmItem, OmRatio, OmScene, OmState } from '../types';

const KINDS = [
  { id: 'explicar', name: 'Explicar um tema', about: 'Texto e gráficos animados', styles: [['animated-explainer', 'Com voz'], ['animation', 'Só gráficos']] },
  { id: 'montar', name: 'Montar com imagens', about: 'Vídeos reais, grátis', styles: [['documentary-montage', '']] },
  { id: 'trailer', name: 'Trailer ou anúncio', about: 'Imagens feitas por IA', styles: [['cinematic', '']] },
  {
    id: 'editar',
    name: 'Editar os meus vídeos',
    about: 'Cortes, legendas e música',
    styles: [['talking-head', 'Pessoa a falar'], ['clip-factory', 'Vídeo longo em shorts'], ['podcast-repurpose', 'Podcast em clips'], ['screen-demo', 'Gravação de ecrã'], ['hybrid', 'Vídeo com gráficos']],
  },
] as const;
type KindId = (typeof KINDS)[number]['id'];
const SECONDS = [15, 20, 30, 45, 60, 90, 180];
const BUDGET = 5;
const isVideo = (f: string) => /\.(mp4|mov|webm|mkv|m4v)$/i.test(f);
const usd = (v: number) => `${v.toFixed(2).replace('.', ',')} $`;
const base = (f: string) => f.split(/[\\/]/).pop() ?? f;

function KindCard({ kind, on, onPick }: { kind: (typeof KINDS)[number]; on: boolean; onPick: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const play = () => void video.current?.play().catch(() => {});
  // The chosen card moves; the others move under the mouse or with keyboard focus.
  useEffect(() => (on ? play() : video.current?.pause()), [on]);
  const rest = () => !on && video.current?.pause();
  return (
    <button className={`om-kind${on ? ' on' : ''}`} aria-pressed={on} onClick={onPick} onMouseEnter={play} onMouseLeave={rest} onFocus={play} onBlur={rest}>
      <span className="om-kind-pic">
        <video ref={video} src={`om/${kind.id}.mp4`} poster={`om/${kind.id}.jpg`} muted loop playsInline preload="metadata" tabIndex={-1} aria-hidden="true" />
        {!on && <Icon name="play" />}
      </span>
      <b>{kind.name}</b>
      <span>{kind.about}</span>
    </button>
  );
}

function Sources({ picked, setPicked, onClose }: { picked: string[]; setPicked: (v: string[]) => void; onClose: () => void }) {
  const media = useEditor((s) => s.project.media);
  const videos = media.filter((m) => m.kind === 'video');
  const toggle = (p: string) => setPicked(picked.includes(p) ? picked.filter((x) => x !== p) : [...picked, p]);
  return (
    <div className="om-sources" role="dialog" aria-label="Os meus vídeos" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="om-sources-list">
        {!videos.length && <p>Ainda não tens vídeos neste projeto.</p>}
        {videos.map((m) => (
          <label key={m.id}>
            <input type="checkbox" checked={picked.includes(m.path)} onChange={() => toggle(m.path)} />
            <span title={m.path}>{base(m.path)}</span>
          </label>
        ))}
      </div>
      <div className="om-sources-foot">
        <button className="btn sm" onClick={() => void importDialog().then((l) => setPicked([...new Set([...picked, ...l.filter((m) => m.kind === 'video').map((m) => m.path)])]))}>
          Escolher do computador
        </button>
        <button className="btn sm primary" onClick={onClose}>
          Pronto
        </button>
      </div>
    </div>
  );
}

const itemState = (x: OmItem) => (x.running ? 'a trabalhar' : x.waiting ? 'à tua espera' : x.error ? 'parou' : x.ready ? 'pronto' : 'por acabar');

function Ask() {
  const { status, list, installing, installText } = useOm();
  const [brief, setBrief] = useState('');
  const [kind, setKind] = useState<KindId>('explicar');
  const [style, setStyle] = useState<string>('animated-explainer');
  const [ratio, setRatio] = useState<OmRatio>('9:16');
  const [seconds, setSeconds] = useState(20);
  const [sources, setSources] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [paid, setPaid] = useState(false);
  const [starting, setStarting] = useState(false);
  const [all, setAll] = useState(false);
  const K = KINDS.find((k) => k.id === kind)!;
  const pick = (id: KindId) => {
    setKind(id);
    setStyle(KINDS.find((k) => k.id === id)!.styles[0][0]);
    setPaid(false);
    setPicking(id === 'editar' && !sources.length);
  };
  const busy = status?.busy?.kind === 'run' ? list.find((x) => x.id === status.busy?.id) : undefined;
  const needSource = kind === 'editar' && !sources.length;
  const go = async () => {
    setStarting(true);
    await tryOm(() => startOm({ brief, pipeline: style, ratio, seconds, sources, paid, budget: BUDGET }));
    setStarting(false);
  };
  const shown = all ? list : list.slice(0, 3);
  return (
    <div className="om-ask">
      <h1>Que vídeo queres fazer?</h1>
      <div className="om-box">
        <textarea
          value={brief}
          rows={1}
          autoFocus
          aria-label="Descreve o vídeo"
          placeholder="Escreve o tema. Exemplo: 3 erros ao vender casa sem consultor"
          onChange={(e) => setBrief(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && brief.trim() && !busy && !needSource && !starting && status?.installed) void go();
          }}
        />
        <div className="om-box-row">
          <select value={ratio} aria-label="Formato" onChange={(e) => setRatio(e.target.value as OmRatio)}>
            <option value="9:16">Vertical 9:16</option>
            <option value="16:9">Horizontal 16:9</option>
            <option value="1:1">Quadrado 1:1</option>
          </select>
          <select value={seconds} aria-label="Duração" onChange={(e) => setSeconds(Number(e.target.value))}>
            {SECONDS.map((s) => (
              <option key={s} value={s}>
                {s < 60 ? `${s} segundos` : s === 60 ? '1 minuto' : s === 90 ? '1 minuto e meio' : `${s / 60} minutos`}
              </option>
            ))}
          </select>
          {K.styles.length > 1 && (
            <select value={style} aria-label="Estilo" onChange={(e) => setStyle(e.target.value)}>
              {K.styles.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}
          <button className={`om-pill${sources.length ? ' on' : ''}`} aria-expanded={picking} onClick={() => setPicking(!picking)}>
            {sources.length ? `${sources.length} ${sources.length === 1 ? 'vídeo meu' : 'vídeos meus'}` : '+ Os meus vídeos'}
          </button>
          {kind === 'trailer' && (
            <button className={`om-pill${paid ? ' on' : ''}`} aria-pressed={paid} disabled={!status?.paidReady} title={status?.paidReady ? 'Antes de gastar, a app pergunta-te outra vez' : 'Falta a chave da Replicate (Média > Vídeo IA)'} onClick={() => setPaid(!paid)}>
              {paid ? `IA paga: até ${BUDGET} $` : 'IA paga: desligada'}
            </button>
          )}
          {status && !status.installed ? (
            <button className="om-go" disabled={installing} onClick={() => void installOm()}>
              {installing ? 'A instalar…' : 'Instalar motor'}
            </button>
          ) : (
            <button className="om-go" disabled={!brief.trim() || Boolean(status?.busy) || needSource || starting || !status} onClick={() => void go()}>
              Criar vídeo
            </button>
          )}
        </div>
        {picking && <Sources picked={sources} setPicked={setSources} onClose={() => setPicking(false)} />}
      </div>
      <p className="om-hint" aria-live="polite">
        {installing
          ? installText
          : status && !status.installed
            ? 'Falta instalar o OpenMontage neste computador. Precisa de cerca de 10 GB livres.'
            : status && !status.claude
              ? 'Falta o Claude Code neste computador: é ele que faz o trabalho.'
              : busy
                ? `Espera que "${busy.title}" acabe este passo.`
                : needSource
                  ? 'Escolhe primeiro os teus vídeos.'
                  : kind === 'trailer' && !paid
                    ? 'Com a IA paga desligada, uso vídeos e imagens grátis.'
                    : ''}
      </p>
      <div className="om-kinds" role="group" aria-label="Tipo de vídeo">
        {KINDS.map((k) => (
          <KindCard key={k.id} kind={k} on={k.id === kind} onPick={() => pick(k.id)} />
        ))}
      </div>
      {shown.length > 0 && (
        <div className="om-recent">
          <span>Continuar:</span>
          {shown.map((x) => (
            <button key={x.id} onClick={() => openOm(x.id)}>
              {x.title} <i className={x.waiting && !x.running ? 'you' : ''}>{itemState(x)}</i>
            </button>
          ))}
          {list.length > 3 && <button onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Ver todos (${list.length})`}</button>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ one production
const STEP: Record<string, number> = { research: 1, proposal: 1, idea: 1, script: 1, scene_plan: 2, assets: 2, edit: 2, compose: 3, publish: 3 };
const QUESTION: Record<string, string> = { proposal: 'Gostas desta ideia?', idea: 'Gostas desta ideia?', script: 'Gostas deste texto?', scene_plan: 'Gostas destas cenas?', assets: 'Gostas destas cenas?', edit: 'Gostas desta montagem?', compose: 'Gostas deste vídeo?' };
const WORKING: Record<string, string> = { research: 'A pesquisar o tema…', proposal: 'A preparar a ideia…', idea: 'A preparar a ideia…', script: 'A escrever o guião…', scene_plan: 'A planear as cenas…', assets: 'A criar as imagens e a voz…', edit: 'A montar o vídeo…', compose: 'A acabar o vídeo…', publish: 'A acabar o vídeo…' };

/** The engine answers in markdown: shown as plain text. */
const plain = (t: string) =>
  t
    .replace(/^#{1,6} +/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/^\s*[-*] +/gm, '• ')
    .trim();

function Pic({ scene, big }: { scene: OmScene; big?: boolean }) {
  if (!scene.thumb) return <span className={`om-words${big ? ' big' : ''}`}>{scene.text || scene.about}</span>;
  const src = mediaUrl(scene.thumb);
  return isVideo(scene.thumb) ? <video key={src} src={src} muted loop playsInline preload="metadata" controls={big} autoPlay={big} /> : <img src={src} alt="" />;
}

function Production({ st }: { st: OmState }) {
  const { activity, warnings, status } = useOm();
  const [sel, setSel] = useState(0);
  const [text, setText] = useState('');
  const [spend, setSpend] = useState(false);
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  // A new approval point starts clean.
  useEffect(() => {
    setSpend(false);
    setText('');
  }, [st.waiting, st.running]);
  const done = st.renders.length > 0 && st.stages.some((s) => s.id === 'compose' && s.status === 'completed') && (!st.waiting || st.waiting === 'publish');
  const next = st.stages.find((s) => s.status !== 'completed');
  const stage = st.waiting ?? next?.id ?? 'publish';
  const step = done ? 3 : (STEP[stage] ?? 2);
  const scene = st.scenes[Math.min(sel, st.scenes.length - 1)];
  const asking = Boolean(st.waiting) && !st.running && !done;
  // Before there are scenes: the sample clip of this kind of video.
  const kind = KINDS.find((k) => k.styles.some(([id]) => id === st.pipeline))?.id ?? 'explicar';
  const locked = sending || Boolean(status?.busy);
  const send = async (a: { approve?: boolean; text?: string; spend?: boolean }) => {
    setSending(true);
    await tryOm(() => replyOm(st.id, a));
    setSending(false);
  };
  const change = () => (text.trim() ? void send({ text }) : field.current?.focus());
  const place = async (mode: 'video' | 'assets') => {
    setSending(true);
    const ok = await tryOm(() => placeOm(st.id, mode));
    setSending(false);
    if (ok && !useOm.getState().warnings.length) useEditor.getState().setPage('edit');
  };
  const title = done ? 'O teu vídeo está pronto' : st.running ? (WORKING[stage] ?? 'A trabalhar…') : asking ? (QUESTION[stage] ?? 'Está bem assim?') : 'Parou a meio';
  const facts = [st.scenes.length ? `${st.scenes.length} cenas` : '', `${st.seconds} segundos`, usd(st.spent)].filter(Boolean).join(', ');
  const showText = asking && (stage === 'proposal' || stage === 'idea' || !st.scenes.length) && stage !== 'script';
  return (
    <div className={`om-prod r${st.ratio.replace(':', '')}`}>
      <button className="om-back" onClick={() => openOm(null)}>
        ‹ Novo vídeo
      </button>
      <div className="om-stage">
        {done ? (
          <video key={st.renders[0]} src={mediaUrl(st.renders[0]!)} controls playsInline />
        ) : scene ? (
          <Pic scene={scene} big />
        ) : (
          <>
            <video key={kind} src={`om/${kind}.mp4`} poster={`om/${kind}.jpg`} muted loop autoPlay playsInline aria-hidden="true" />
            <span className="om-example">Exemplo do estilo</span>
          </>
        )}
        {st.running && <i className="om-busy" aria-hidden="true" />}
      </div>
      <div className="om-side">
        <p className="om-step">Passo {step} de 3</p>
        <h1 aria-live="polite">{title}</h1>
        <p className="om-facts">{facts}</p>

        {st.scenes.length > 0 && !showText && stage !== 'script' && (
          <>
            <div className="om-strip" role="group" aria-label="Cenas">
              {st.scenes.map((s, i) => (
                <button key={s.id} className={s === scene && !done ? 'on' : ''} aria-pressed={s === scene} aria-label={`Cena ${i + 1}: ${s.text || s.about}`} disabled={done} onClick={() => setSel(i)}>
                  <span className="om-thumb">
                    <Pic scene={s} />
                  </span>
                  {i + 1}
                </button>
              ))}
            </div>
            {!done && scene && (
              <div className="om-line">
                <p>
                  {scene.text || scene.about}
                  {scene.cost > 0 && <small> {usd(scene.cost)}</small>}
                </p>
                {asking && (
                  <button
                    onClick={() => {
                      setText((t) => `${t.trim() ? `${t.trim()}\n` : ''}Cena ${st.scenes.indexOf(scene) + 1}: `);
                      field.current?.focus();
                    }}
                  >
                    Trocar esta cena
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {asking && stage === 'script' && st.script.length > 0 && (
          <ol className="om-script">
            {st.script.map((s, i) => (
              <li key={i}>{s.text}</li>
            ))}
          </ol>
        )}
        {showText && st.text && <div className="om-text">{plain(st.text)}</div>}
        {!showText && asking && st.text && (
          <details className="om-more">
            <summary>Ver a explicação</summary>
            <div className="om-text">{plain(st.text)}</div>
          </details>
        )}

        {st.running && (
          <div className="om-running">
            <p>{activity || 'Isto demora alguns minutos. Podes continuar noutra página: aviso-te quando for preciso.'}</p>
            <button className="om-second" onClick={() => void window.ec.omCancel()}>
              Parar
            </button>
          </div>
        )}
        {!st.running && !asking && !done && (
          <>
            <p className="om-note">{st.error || 'Ficou por acabar.'}</p>
            <div className="om-actions">
              <button className="om-main" disabled={locked} onClick={() => void send({})}>
                Continuar
              </button>
            </div>
          </>
        )}
        {asking && !spend && (
          <>
            <textarea ref={field} className="om-change" rows={2} value={text} placeholder="Queres mudar alguma coisa? Escreve aqui." aria-label="O que queres mudar" onChange={(e) => setText(e.target.value)} />
            {st.error && <p className="om-note">{st.error}</p>}
            <div className="om-actions">
              <button className="om-main" disabled={locked} onClick={() => (st.needsSpend ? setSpend(true) : void send({ approve: true, text }))}>
                {step === 1 ? 'Sim, continuar' : stage === 'scene_plan' ? 'Sim, criar as imagens' : 'Sim, fazer o vídeo'}
              </button>
              <button className="om-second" disabled={locked} onClick={change}>
                Mudar
              </button>
            </div>
          </>
        )}
        {asking && spend && (
          <div className="om-spend" role="alertdialog" aria-label="Confirmar gasto">
            <p>
              O próximo passo cria imagens com IA paga. Limite que defini para este vídeo: <b>{usd(st.budget)}</b>. A estimativa está em "Ver a explicação".
            </p>
            <div className="om-actions">
              <button className="om-main" disabled={locked} onClick={() => void send({ approve: true, text, spend: true })}>
                Sim, gastar até {usd(st.budget)}
              </button>
              <button className="om-second" onClick={() => setSpend(false)}>
                Voltar
              </button>
            </div>
          </div>
        )}
        {done && !st.running && (
          <>
            <div className="om-actions">
              <button className="om-main" disabled={sending} onClick={() => void place('video')}>
                Pôr na timeline
              </button>
              <button className="om-second" disabled={sending} title="Planos, voz e música em pistas separadas, para mexeres em cada um" onClick={() => void place('assets')}>
                Peças separadas
              </button>
            </div>
            <textarea ref={field} className="om-change" rows={2} value={text} placeholder="Queres mudar alguma coisa? Escreve aqui." aria-label="O que queres mudar" onChange={(e) => setText(e.target.value)} />
            {text.trim() && (
              <div className="om-actions">
                <button className="om-second" disabled={locked} onClick={change}>
                  Mudar o vídeo
                </button>
              </div>
            )}
          </>
        )}
        {warnings.length > 0 && (
          <details className="om-more" open>
            <summary>Não passou para a timeline ({warnings.length})</summary>
            <ul>
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </details>
        )}
        {st.denials.length > 0 && !st.running && (
          <details className="om-more">
            <summary>O motor pediu autorização e foi recusado ({st.denials.length})</summary>
            <ul>
              {st.denials.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}

export function OpenMontagePage() {
  const { open, state, error } = useOm();
  useEffect(() => void refreshOm(), []);
  return (
    <div className="om-page">
      {error && (
        <p className="om-error" role="alert">
          {error}
          <button onClick={() => useOm.setState({ error: '' })} aria-label="Fechar aviso">
            ×
          </button>
        </p>
      )}
      {open ? state ? <Production key={state.id} st={state} /> : <p className="om-hint">A abrir…</p> : <Ask />}
    </div>
  );
}
