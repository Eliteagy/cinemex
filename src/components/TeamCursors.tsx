// G1's team on screen: the mice over the timeline, the red flash of what is being cut, the reviewer's notes,
// and the pieces of the conversation (plan buttons, list of agents). Logic in src/team.ts.
import { useEffect, useRef } from 'react';
import { useChat, type ChatMsg } from '../chat';
import { TEAM } from '../lib/g1/team.js';
import { useEditor } from '../store';
import { cutTracks, stopTeam, useTeam } from '../team';
import { mice, place, step } from '../teamCursors';

function Arrow({ color, size }: { color: string; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 2l7.2 19 2.9-8 8-2.9z" fill={color} stroke="#08080a" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function TeamCursors() {
  const on = useTeam((s) => s.stage === 'work');
  return on ? <Layer /> : null;
}

function Layer() {
  const agents = useTeam((s) => s.agents);
  const notes = useTeam((s) => s.notes);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const root = box.current;
      if (!root) return;
      for (const a of TEAM) {
        const el = root.querySelector<HTMLElement>(`[data-mouse="${a.id}"]`);
        const m = mice[a.id];
        if (!el) continue;
        el.style.opacity = m.seen ? '1' : '0';
        if (!m.seen) continue;
        step(m, now);
        el.style.transform = `translate(${m.x - 3}px, ${m.y - 2}px)`;
        // Near the right edge the label goes to the left of the arrow; near the bottom, above it.
        const tag = el.querySelector<HTMLElement>('.tm-tag')!;
        el.classList.toggle('left', m.x + tag.offsetWidth + 30 > innerWidth);
        el.classList.toggle('up', m.y + tag.offsetHeight + 30 > innerHeight);
        const k = (now - m.click) / 400;
        const rip = el.querySelector<HTMLElement>('.tm-rip')!;
        rip.style.opacity = k < 1 ? String(1 - k) : '0';
        rip.style.transform = `scale(${0.4 + Math.min(1, k)})`;
      }
      const st = useTeam.getState();
      const flash = root.querySelector<HTMLElement>('.tm-flash')!;
      const tracks = cutTracks(useEditor.getState().project);
      const r = st.flash ? place.range(tracks, st.flash.from, st.flash.to) : null;
      flash.style.opacity = r ? '1' : '0';
      if (r) Object.assign(flash.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      for (const n of st.notes) {
        const el = root.querySelector<HTMLElement>(`[data-note="${n.id}"]`);
        const at = (n.clip && place.clip(n.clip, 0.1)()) || (tracks[0] && place.time(tracks[0], n.t, 0)());
        if (el && at) el.style.transform = `translate(${Math.min(at.x, innerWidth - el.offsetWidth - 12)}px, ${at.y - 46}px)`;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="tm-layer" ref={box} aria-hidden="true">
      <i className="tm-flash" />
      {notes.map((n) => (
        <span key={n.id} data-note={n.id} className={`tm-note${n.ok ? ' ok' : ''}`}>{n.ok ? 'Corrigido' : n.text}</span>
      ))}
      {TEAM.map((a) => (
        <div key={a.id} data-mouse={a.id} className="tm-mouse" style={{ opacity: 0 }}>
          <i className="tm-rip" style={{ borderColor: a.color }} />
          <Arrow color={a.color} size={26} />
          <div className="tm-tag" style={{ background: a.color }}>
            {a.name}
            <small>{agents[a.id].say}</small>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Under a plan or a job in the conversation. */
export function TeamCard({ m }: { m: ChatMsg }) {
  const { stage, askMsg, workMsg, changing, agents } = useTeam();
  const project = useEditor((s) => s.project);
  if (m.team === 'plan') {
    if (m.pending) return <div className="g1-note">{stage === 'plan' ? 'A ouvir a fala e a fazer o plano. Pode demorar um ou dois minutos.' : ''}</div>;
    if (askMsg !== m.id || stage !== 'ask') return null;
    return changing ? (
      <div className="g1-note">Escreve em baixo o que queres mudar.</div>
    ) : (
      <div className="tm-acts">
        <button className="btn primary" onClick={() => void useChat.getState().send('Avançar')}>Avançar</button>
        <button
          className="btn"
          onClick={() => {
            useTeam.setState({ changing: true });
            document.querySelector<HTMLTextAreaElement>('.g1-panel .cl-input textarea')?.focus();
          }}
        >
          Mudar
        </button>
      </div>
    );
  }
  if (m.team !== 'work' || workMsg !== m.id) return null;
  return (
    <>
      <ul className="tm-team" aria-label="Equipa da G1">
        {TEAM.map((a) => (
          <li key={a.id}>
            <Arrow color={a.color} size={20} />
            <div>
              <b>{a.name}</b>
              <small>{agents[a.id].say}</small>
            </div>
            {agents[a.id].state === 'done' && <span className="ok" aria-label="Feito">✓</span>}
            {agents[a.id].state === 'fail' && <span className="bad" aria-label="Falhou">!</span>}
          </li>
        ))}
      </ul>
      {m.pending ? (
        <div className="tm-acts">
          <button className="btn" onClick={stopTeam} disabled={stage === 'stopping'}>{stage === 'stopping' ? 'A parar' : 'Parar tudo'}</button>
        </div>
      ) : (
        <div className="tm-acts">
          {!m.error && (
            <button
              className="btn primary"
              onClick={() => {
                useEditor.getState().seek(0);
                useEditor.getState().setPlaying(true);
              }}
            >
              Ver o vídeo
            </button>
          )}
          {m.after === project && m.before !== project && <button className="btn" onClick={() => useChat.getState().undoAnswer(m.id)}>Desfazer tudo</button>}
        </div>
      )}
    </>
  );
}
