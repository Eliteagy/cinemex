// "Fazer vídeo" tab of the Cut page (docs/design/herk-openmontage-PLAN.md, phase 4): pick a pipeline,
// give it the video or the brief, then follow the stages. Gates (pauses) show what was found and wait
// for the OK; any stage can be sent back. Paid stages show the cost before spending.
import { useState } from 'react';
import { useEditor } from '../store';
import { PIPELINES, pipelineById } from '../lib/pipelines.js';
import { approveStage, cancelPipeline, retryStage, sendBackStage, startPipeline, usePipeline } from '../pipelineActions';
import { mediaUrl, fmtShort } from '../lib/project';
import type { CostCheck, Hotclip, QcReport } from '../types';
import type { Mistake } from '../lib/mistakes.js';

const MARK: Record<string, string> = { pending: '○', running: '◐', done: '●', waiting: '⏸', failed: '✕' };

function Start() {
  const media = useEditor((s) => s.project.media.filter((m) => m.kind === 'video'));
  const [id, setId] = useState(PIPELINES[0]!.id);
  const [brief, setBrief] = useState('');
  const [mediaId, setMediaId] = useState('');
  const [lang, setLang] = useState('');
  const [model, setModel] = useState('bytedance/seedance-1-lite');
  const [ratio, setRatio] = useState('9:16');
  const [err, setErr] = useState('');
  const p = pipelineById(id)!;
  const go = async () => {
    setErr('');
    try {
      await startPipeline(id, { brief, mediaId: mediaId || undefined, language: lang || undefined, model, ratio, seconds: 60 });
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="pl-start">
      <div className="pl-grid">
        {PIPELINES.map((x) => (
          <button key={x.id} className={`pl-card${id === x.id ? ' on' : ''}`} onClick={() => setId(x.id)}>
            <b>
              {x.label}
              {x.paid ? <span className="pl-paid">pago</span> : null}
            </b>
            <span>{x.about}</span>
          </button>
        ))}
      </div>
      <div className="pl-form">
        {p.needs === 'brief' ? (
          <label className="hc-field">
            <span>Tema / conceito</span>
            <textarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Ex.: porque é que as casas em Lisboa subiram tanto desde 2015" />
          </label>
        ) : p.needs === 'video' ? (
          <label className="hc-field">
            <span>Vídeo</span>
            <select value={mediaId} onChange={(e) => setMediaId(e.target.value)}>
              <option value="">O que está na timeline</option>
              {media.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({fmtShort(m.duration)})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="hc-field">
            <span>Língua da dobragem (vazio = a das legendas)</span>
            <input value={lang} onChange={(e) => setLang(e.target.value)} placeholder="inglês, espanhol…" />
          </label>
        )}
        {id === 'trailer-ia' && (
          <>
            <label className="hc-field">
              <span>Modelo</span>
              <select value={model} onChange={(e) => setModel(e.target.value)}>
                <option value="bytedance/seedance-1-lite">Seedance 1 Lite (rascunho, o mais barato)</option>
                <option value="kwaivgi/kling-v2.5-turbo-pro">Kling 2.5 Turbo Pro</option>
                <option value="google/veo-3.1-fast">Veo 3.1 Fast</option>
                <option value="bytedance/seedance-2.0">Seedance 2.0 (o mais realista)</option>
              </select>
            </label>
            <label className="hc-field">
              <span>Formato</span>
              <select value={ratio} onChange={(e) => setRatio(e.target.value)}>
                <option value="9:16">9:16 reel</option>
                <option value="16:9">16:9</option>
                <option value="1:1">1:1</option>
              </select>
            </label>
          </>
        )}
        {err && <p className="yt-note err">{err}</p>}
        <button className="btn primary" onClick={() => void go()}>
          Começar: {p.label}
        </button>
      </div>
    </div>
  );
}

/** What a waiting gate shows, and the choice it sends with the OK. */
function Gate({ stage, result, data, onApprove }: { stage: string; result: unknown; data: Record<string, unknown>; onApprove: (choice?: unknown) => void }) {
  const mistakes = (data.mistakes as Mistake[] | undefined) ?? [];
  const hot = (data.hotclips as Hotclip[] | undefined) ?? [];
  const [ok, setOk] = useState<Record<string, boolean>>(() => Object.fromEntries(mistakes.map((m) => [m.id, m.recommend === 'cut'])));
  const [pick, setPick] = useState<Record<number, boolean>>(() => Object.fromEntries(hot.map((_, i) => [i, true])));
  if (stage === 'erros')
    return (
      <div className="pl-gate">
        <p className="hc-about">{mistakes.length ? 'Marca os erros a cortar (os marcados à partida são os seguros).' : 'Não encontrei erros na fala.'}</p>
        <div className="mk-list">
          {mistakes.map((m) => (
            <label key={m.id} className={`mk-item${ok[m.id] ? ' on' : ''}`}>
              <input type="checkbox" checked={Boolean(ok[m.id])} onChange={(e) => setOk({ ...ok, [m.id]: e.target.checked })} />
              <span className="mk-body">
                <span className="mk-head">
                  {fmtShort(m.cut.start)} · {m.note}
                </span>
                <span>
                  corta «{m.removes}» · fica «{m.keeps}»
                </span>
              </span>
            </label>
          ))}
        </div>
        <button className="btn primary" onClick={() => onApprove(mistakes.filter((m) => ok[m.id]).map((m) => m.id))}>
          Cortar {mistakes.filter((m) => ok[m.id]).length} e continuar
        </button>
      </div>
    );
  if (stage === 'momentos')
    return (
      <div className="pl-gate">
        <div className="mk-list">
          {hot.map((h, i) => (
            <label key={i} className={`mk-item${pick[i] ? ' on' : ''}`}>
              <input type="checkbox" checked={Boolean(pick[i])} onChange={(e) => setPick({ ...pick, [i]: e.target.checked })} />
              <span className="mk-body">
                <span className="mk-head">
                  {fmtShort(h.start)}–{fmtShort(h.end)} · nota {h.score} · {h.title}
                </span>
                <span>«{h.hook}»</span>
                <span className="hc-about">{h.why}</span>
              </span>
            </label>
          ))}
        </div>
        <button className="btn primary" onClick={() => onApprove(hot.map((_, i) => i).filter((i) => pick[i]))}>
          Montar {hot.filter((_, i) => pick[i]).length} shorts
        </button>
      </div>
    );
  if (stage === 'custo') {
    const c = result as CostCheck | null;
    return (
      <div className="pl-gate">
        <p>
          Custo estimado: <b>{c && c.usd !== null ? `${c.usd.toFixed(2)} USD` : 'sem preço conhecido'}</b>
          {c?.reason ? ` · ${c.reason}` : c?.note ? ` · ${c.note}` : ''}
        </p>
        <button className="btn primary" disabled={Boolean(c?.blocked)} onClick={() => onApprove({ usd: c?.usd ?? null })}>
          {c?.blocked ? 'Acima do limite (Definições > Custos de IA)' : 'Sim, gerar (pago)'}
        </button>
      </div>
    );
  }
  if (stage === 'revisao') {
    const r = result as QcReport;
    return (
      <div className="pl-gate">
        <p>
          <b>{r.ok ? (r.warnings ? `Pronto, com ${r.warnings} avisos` : 'Pronto, sem problemas') : 'Há erros a corrigir'}</b> · {r.file}
        </p>
        <ul className="pl-checks">
          {r.checks.map((c) => (
            <li key={c.id} className={c.ok ? 'ok' : c.level}>
              {c.ok ? '✓' : c.level === 'erro' ? '✕' : '!'} {c.label}: {c.detail}
            </li>
          ))}
        </ul>
        <div className="pl-frames">
          {r.frames.map((f) => (
            <img key={f.file} src={mediaUrl(f.file)} alt={`${fmtShort(f.at)}`} title={fmtShort(f.at)} />
          ))}
        </div>
        <button className="btn primary" onClick={() => onApprove(r.ok ? 'entregue' : 'aceite com erros')}>
          Aprovar a entrega
        </button>
      </div>
    );
  }
  // Script / plan / captions: show it, OK continues.
  return (
    <div className="pl-gate">
      <pre className="pl-json">{JSON.stringify(result, null, 2)}</pre>
      <button className="btn primary" onClick={() => onApprove()}>
        Aprovar e continuar
      </button>
    </div>
  );
}

export function PipelineTab() {
  const run = usePipeline((s) => s.run);
  const busy = usePipeline((s) => s.busy);
  const [err, setErr] = useState('');
  if (!run) return <Start />;
  const def = pipelineById(run.pipeline)!;
  const act = async (f: () => Promise<unknown>) => {
    setErr('');
    try {
      await f();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="pl-run">
      <div className="pl-head">
        <b>{def.label}</b>
        <span className="hc-about">{String(run.input.brief ?? '').slice(0, 80)}</span>
        <button className="btn ghost small" disabled={busy} onClick={() => cancelPipeline()}>
          {run.stage >= run.stages.length ? 'Nova produção' : 'Cancelar'}
        </button>
      </div>
      <ol className="pl-stages">
        {run.stages.map((s, i) => (
          <li key={s.id} className={`pl-stage ${s.status}`}>
            <div className="pl-row">
              <span className="pl-mark">{MARK[s.status]}</span>
              <span className="pl-label">
                {def.stages[i]!.label}
                {def.stages[i]!.gate ? <em> · pausa para aprovar</em> : null}
              </span>
              {(s.status === 'done' || s.status === 'waiting') && i <= run.stage && !busy ? (
                <button className="btn ghost small" onClick={() => void act(() => sendBackStage(s.id, 'refazer'))}>
                  Refazer daqui
                </button>
              ) : null}
            </div>
            {s.status === 'failed' && (
              <div className="pl-fail">
                <span className="yt-note err">{s.error}</span>
                <button className="btn small" disabled={busy} onClick={() => void act(retryStage)}>
                  Tentar outra vez
                </button>
              </div>
            )}
            {s.status === 'waiting' && <Gate stage={s.id} result={s.result} data={run.data} onApprove={(c) => void act(() => approveStage(c ?? null))} />}
          </li>
        ))}
      </ol>
      {busy && <p className="hc-about">A trabalhar… (vê o progresso na barra de estado)</p>}
      {err && <p className="yt-note err">{err}</p>}
      {run.decisions.length > 0 && (
        <details className="pl-log">
          <summary>Registo de decisões ({run.decisions.length})</summary>
          <ul>
            {run.decisions.map((d, i) => (
              <li key={i}>
                {new Date(d.at).toLocaleTimeString('pt-PT')} · {d.stage}: {d.what}
                {d.choice !== null && d.choice !== undefined ? ` (${typeof d.choice === 'string' ? d.choice : JSON.stringify(d.choice).slice(0, 80)})` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
