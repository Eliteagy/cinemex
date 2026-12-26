import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AI_NAMES, projectKey, useChat, type ChatMsg } from '../chat';
import { useG1 } from '../g1';
import { ORDER, doneLines } from '../lib/g1/engines.js';
import { useEditor } from '../store';
import { G1Ball, G1Mic, PHASE_LABEL } from './G1';
import { Icon } from './Icon';
import { TeamCard } from './TeamCursors';
import { useTeam } from '../team';

const SUGGESTIONS = ['Edita a página 1', 'Põe legendas no estilo Felipe', 'Mete música emotiva baixinha', 'Corta as pausas', 'Exporta em 9:16'];
const EMPTY: ChatMsg[] = [];

/** "claude-opus-5-5" → "Opus 5.5" */
export function modelName(id: string) {
  const m = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-|$)/i.exec(id);
  if (!m) return id;
  return `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}${m[3] ? '.' + m[3] : ''}`;
}

// ------------------------------------------------------------------ markdown-lite (no HTML injection)
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
  let last = 0;
  let i = 0;
  for (let m; (m = re.exec(text)); ) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    out.push(t.startsWith('**') ? <strong key={`${key}b${i++}`}>{t.slice(2, -2)}</strong> : <code key={`${key}c${i++}`}>{t.slice(1, -1)}</code>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, '').split('\n');
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push(<p key={`p${blocks.length}`}>{para.map((l, i) => <Fragment key={i}>{i > 0 && <br />}{inline(l, `p${blocks.length}-${i}`)}</Fragment>)}</p>);
    para = [];
  };
  const flushList = () => {
    if (list) {
      const items = list.items.map((it, i) => <li key={i}>{inline(it, `l${blocks.length}-${i}`)}</li>);
      blocks.push(list.ordered ? <ol key={`o${blocks.length}`}>{items}</ol> : <ul key={`u${blocks.length}`}>{items}</ul>);
    }
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.startsWith('```')) {
      flushPara();
      flushList();
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i]!.startsWith('```'); i++) code.push(lines[i]!);
      blocks.push(<pre key={`c${blocks.length}`}><code>{code.join('\n')}</code></pre>);
      continue;
    }
    const li = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (li) {
      flushPara();
      const ordered = Boolean(li[2]);
      if (list && list.ordered !== ordered) flushList();
      (list ??= { ordered, items: [] }).items.push(li[3]!);
      continue;
    }
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    flushList();
    para.push(line.replace(/^#{1,4}\s+/, ''));
  }
  flushPara();
  flushList();
  return <>{blocks}</>;
}

// ------------------------------------------------------------------ pieces
function Bubble({ m }: { m: ChatMsg }) {
  const project = useEditor((s) => s.project);
  if (m.role === 'user') return <div className="cl-msg user"><div className="cl-bubble">{m.text}</div></div>;
  const cancelled = m.code === 'cancelled';
  const lines = doneLines(m.tools);
  const canUndo = !m.team && !m.pending && m.before && m.after === project && m.before !== project;
  return (
    <div className="cl-msg bot">
      {lines.length > 0 && (
        <ul className="g1-done" aria-label="O que a G1 fez">
          {lines.map((l) => (
            <li key={l.id} className={l.ok === undefined ? 'run' : l.ok ? 'ok' : 'bad'}>{l.text}</li>
          ))}
        </ul>
      )}
      {m.text && <div className="cl-text"><Markdown text={m.text} /></div>}
      {m.pending && !m.text && m.team !== 'work' && <div className="cl-typing" role="status" aria-label="A escrever"><i /><i /><i /></div>}
      {m.error && <div className={`cl-note${cancelled ? '' : ' err'}`} role={cancelled ? undefined : 'alert'}>{m.error}</div>}
      {m.note && <div className="g1-note">{m.note}</div>}
      {m.team && <TeamCard m={m} />}
      {canUndo && <button className="btn sm g1-undo" onClick={() => useChat.getState().undoAnswer(m.id)}>Desfazer tudo</button>}
    </div>
  );
}

function Elapsed({ since }: { since: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return <span className="cl-elapsed">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

/** Which AI works behind G1. */
function Engine() {
  const engine = useChat((s) => s.engine);
  const installed = useChat((s) => s.installed);
  const down = useChat((s) => s.down);
  const running = useChat((s) => s.running);
  const [open, setOpen] = useState(() => localStorage.getItem('cinemex.g1.engines') !== '0');
  const pick = (e: typeof engine) => !running && useChat.getState().setEngine(e);
  return (
    <details className="g1-eng" open={open} onToggle={(e) => (setOpen(e.currentTarget.open), localStorage.setItem('cinemex.g1.engines', e.currentTarget.open ? '1' : '0'))}>
      <summary>Motor da G1{!open && <em>{engine === 'auto' ? 'Automático' : AI_NAMES[engine]}</em>}</summary>
      <div role="radiogroup" aria-label="Motor da G1">
        <button role="radio" aria-checked={engine === 'auto'} disabled={running} onClick={() => pick('auto')}>
          Automático <em>usa o que estiver disponível</em>
        </button>
        {ORDER.map((p) => (
          <button key={p} role="radio" aria-checked={engine === p} disabled={running} onClick={() => pick(p)}>
            {AI_NAMES[p]} <em>{installed[p] === false ? 'não instalado' : down[p] ? 'sem resposta há pouco' : installed[p] ? 'instalado' : ''}</em>
          </button>
        ))}
      </div>
    </details>
  );
}

// ------------------------------------------------------------------ panel
export function G1Panel() {
  const open = useChat((s) => s.open);
  const running = useChat((s) => s.running);
  const startedAt = useChat((s) => s.startedAt);
  const model = useChat((s) => s.model);
  const installed = useChat((s) => s.installed);
  const phase = useG1((s) => s.phase);
  const line = useG1((s) => s.line);
  const micError = useG1((s) => s.error);
  const threads = useChat((s) => s.threads);
  const filePath = useEditor((s) => s.filePath);
  const projName = useEditor((s) => s.project.name);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const key = useMemo(() => projectKey(), [filePath, projName]);
  const msgs = threads[key] ?? EMPTY;
  const none = ORDER.every((p) => installed[p] === false);
  const [draft, setDraft] = useState('');
  // While the team works the panel ends above the timeline, so the mice are seen.
  const team = useTeam((s) => s.stage === 'work' || s.stage === 'stopping');
  const changing = useTeam((s) => s.stage === 'ask' && s.changing);
  const [bottom, setBottom] = useState<number | undefined>();
  useLayoutEffect(() => {
    if (!team) return setBottom(undefined);
    const fit = () => {
      const top = document.querySelector('.timeline')?.getBoundingClientRect().top;
      setBottom(top && top > 420 ? innerHeight - top + 8 : undefined);
    };
    const t = setTimeout(fit, 400);
    addEventListener('resize', fit);
    return () => (clearTimeout(t), removeEventListener('resize', fit));
  }, [team]);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);
  // keep the newest message in view while it streams
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, bottom, team]);
  // grow the input with its text (up to ~6 lines)
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [draft]);

  const send = (text: string) => {
    if (!text.trim() || running) return;
    void useChat.getState().send(text);
    setDraft('');
  };
  const stateLabel = none ? 'Sem nenhum motor' : running ? 'A trabalhar' : phase !== 'off' ? PHASE_LABEL[phase] : 'Pronta';

  return (
    <aside className={`claude-panel g1-panel${open ? ' open' : ''}`} aria-label="Conversa com a G1" aria-hidden={!open} inert={!open} style={bottom === undefined ? undefined : { bottom }}>
      <header className="cl-head" title={model ? `Modelo: ${modelName(model)}` : undefined}>
        {open && <G1Ball size={64} />}
        <div className="cl-title">
          <b>G1</b>
          <span className="cl-status">
            {stateLabel}
            {running && <> · <Elapsed since={startedAt} /></>}
          </span>
        </div>
        <button className="btn ghost sm" onClick={() => useChat.getState().reset()} disabled={!msgs.length && !running} title="Começar uma conversa nova (esquece o contexto)">
          <Icon name="plus" /> Nova conversa
        </button>
        <button className="btn ghost icon sm" onClick={() => useChat.getState().toggle(false)} title="Fechar (Ctrl+K)" aria-label="Fechar o chat">
          <Icon name="close" />
        </button>
      </header>

      <div className="cl-list" ref={listRef} aria-live="polite">
        {msgs.length === 0 ? (
          <div className="cl-empty">
            <strong>O que queres fazer neste vídeo?</strong>
            <span>A G1 edita o projeto aberto: cortes, legendas, música, cor, efeitos e exportação. Tudo se desfaz com Ctrl+Z.</span>
            {none ? (
              <div className="cl-note err">Não encontrei nenhum motor neste PC. Instala o Claude Code e corre <code>claude</code> uma vez num terminal para fazer login, ou o Codex com <code>npm i -g @openai/codex</code> e <code>codex login</code>.</div>
            ) : (
              <div className="cl-sugs">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="cl-sug" onClick={() => send(s)} disabled={running}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          msgs.map((m) => <Bubble key={m.id} m={m} />)
        )}
      </div>

      {(micError || (phase !== 'off' && !running)) && <div className={`g1-voice${micError ? ' err' : ''}`} role="status">{micError ?? (line || 'Diz o que queres fazer neste vídeo.')}</div>}
      {!team && <Engine />}
      <form
        className="cl-input"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          placeholder={changing ? 'O que mudo no plano?' : 'Pede uma edição à G1'}
          title="Enter envia · Shift+Enter nova linha"
          aria-label="Mensagem para a G1"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(draft);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              useChat.getState().toggle(false);
            }
          }}
        />
        <G1Mic />
        {running ? (
          <button type="button" className="cl-send stop" onClick={() => useChat.getState().cancel()} title="Parar" aria-label="Parar a G1">
            <Icon name="stop" />
          </button>
        ) : (
          <button type="submit" className="cl-send" disabled={!draft.trim()} title="Enviar (Enter)" aria-label="Enviar">
            <Icon name="send" />
          </button>
        )}
      </form>
    </aside>
  );
}
