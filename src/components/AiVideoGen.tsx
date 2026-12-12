// "Vídeo IA" (idea from Revid, canivibecodeit.com/revid): brief -> the AI writes the shots -> the Gui
// edits them -> Gerar (a paid AI video model on Replicate, or free Pexels stock) -> the shots go on
// the timeline with the narration (TTS) and captions. Nothing paid runs without the Gerar click.
import { useEffect, useState } from 'react';
import { useEditor } from '../store';
import { placeAiVideo } from '../actions';
import { Icon } from './Icon';
import type { AiVideoModel, AiVideoPlan, AiVideoResult, CostCheck, VoiceRequest } from '../types';

const S = useEditor.getState;
const SAVE = 'cinemex.aivideo.v1';
const load = () => {
  const d = { brief: '', shots: 4, ratio: '9:16', style: '', model: 'stock', voice: true, captions: true };
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(SAVE) ?? '{}') };
  } catch {
    return d;
  }
};
/** Voice settings of the Voz panel (VoiceGen.tsx), so the narration sounds the same everywhere. */
const voicePrefs = (): VoiceRequest => {
  try {
    const v = JSON.parse(localStorage.getItem('cinemex.voice.v1') ?? '{}');
    return { engine: v.engine ?? 'edge', voice: v.voice ?? 'pt-PT-DuarteNeural', rate: v.rate ?? 0, pitch: v.pitch ?? 0, text: '' };
  } catch {
    return { engine: 'edge', voice: 'pt-PT-DuarteNeural', text: '' };
  }
};

type ShotState = { state: string; error?: string };

export function AiVideoGen() {
  const [o, setO] = useState(load);
  const set = (p: Partial<typeof o>) => {
    const n = { ...o, ...p };
    setO(n);
    try {
      localStorage.setItem(SAVE, JSON.stringify(n));
    } catch {
      /* not saved: fine */
    }
  };
  const [status, setStatus] = useState<{ replicate: boolean; pexels: boolean; models: AiVideoModel[]; folder: string } | null>(null);
  const [plan, setPlan] = useState<AiVideoPlan | null>(null);
  const [states, setStates] = useState<ShotState[]>([]);
  const [result, setResult] = useState<AiVideoResult | null>(null);
  const [busy, setBusy] = useState<'plano' | 'gerar' | 'pôr' | null>(null);
  const [note, setNote] = useState('');
  const [keyIn, setKeyIn] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [cost, setCost] = useState<CostCheck | null>(null);

  const refresh = () => void window.ec.aiVideoStatus().then(setStatus);
  useEffect(refresh, []);
  useEffect(
    () =>
      window.ec.onAiVideoProgress((p) =>
        setStates((s) => {
          const n = [...s];
          n[p.i] = { state: p.state, error: p.error };
          return n;
        }),
      ),
    [],
  );

  const paid = o.model !== 'stock';
  const seconds = plan?.shots.reduce((a, s) => a + s.duration, 0) ?? 0;
  const model = status?.models.find((m) => m.id === o.model);

  const run = async (label: typeof busy, f: () => Promise<void>) => {
    setBusy(label);
    setNote('');
    try {
      await f();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const makePlan = () =>
    run('plano', async () => {
      S().setStatus('A IA está a escrever os planos…', true);
      const p = await window.ec.aiVideoPlan(o.brief, { shots: o.shots, ratio: o.ratio, style: o.style });
      setPlan(p);
      setResult(null);
      setStates([]);
      S().setStatus(`${p.shots.length} planos prontos para rever`);
    });
  const generate = () =>
    run('gerar', async () => {
      if (!plan) return;
      setConfirming(false);
      setStates(plan.shots.map(() => ({ state: 'à espera' })));
      const r = await window.ec.aiVideoGenerate(plan, { model: o.model, confirm: paid });
      setResult(r);
      const bad = r.shots.filter((s) => !s.path).length;
      setNote(bad ? `${bad} plano(s) falharam. Podes pô-los na timeline na mesma ou mudar o texto e gerar outra vez (os que já saíram não são pagos de novo).` : 'Planos prontos.');
    });
  const place = () =>
    run('pôr', async () => {
      if (!result) return;
      await placeAiVideo(result, { voice: o.voice ? voicePrefs() : null, captions: o.captions });
      S().setPage('edit');
    });
  const saveKey = () =>
    run(null, async () => {
      await window.ec.aiVideoSetKey(keyIn);
      setKeyIn('');
      refresh();
      setNote('Chave guardada neste PC.');
    });
  const editShot = (i: number, p: Partial<AiVideoPlan['shots'][number]>) => {
    if (!plan) return;
    setPlan({ ...plan, shots: plan.shots.map((s, j) => (j === i ? { ...s, ...p } : s)) });
    setResult(null);
  };

  return (
    <div className="aiv">
      <p className="panel-sub">Escreve o que queres. A IA divide em planos, tu revês, e cada plano é gerado por um modelo de vídeo (pago) ou procurado no stock (grátis). Depois entra na timeline com voz e legendas.</p>

      <label className="vg-field">
        <span>Brief</span>
        <textarea className="input" rows={4} maxLength={2000} value={o.brief} placeholder="Ex.: Reel de 20 s para uma moradia em Cascais com piscina, ao pôr do sol. Gancho: 'Esta casa vende-se sozinha.' Fecha com o contacto da Marisa." onChange={(e) => set({ brief: e.target.value })} />
      </label>
      <div className="aiv-opts">
        <label className="vg-field">
          <span>Planos</span>
          <select className="input" value={o.shots} onChange={(e) => set({ shots: Number(e.target.value) })}>
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="vg-field">
          <span>Formato</span>
          <select className="input" value={o.ratio} onChange={(e) => set({ ratio: e.target.value })}>
            <option value="9:16">9:16 Reels</option>
            <option value="16:9">16:9 YouTube</option>
            <option value="1:1">1:1 Quadrado</option>
          </select>
        </label>
        <label className="vg-field aiv-grow">
          <span>Estilo (opcional)</span>
          <input className="input" value={o.style} maxLength={300} placeholder="cinematográfico, luz quente, câmara lenta" onChange={(e) => set({ style: e.target.value })} />
        </label>
      </div>
      <div className="row">
        <button className="btn primary" disabled={!o.brief.trim() || busy !== null} onClick={() => void makePlan()}>
          <Icon name="spark" /> {busy === 'plano' ? 'A escrever…' : plan ? 'Refazer os planos' : 'Escrever os planos'}
        </button>
      </div>

      {plan && (
        <>
          <h4 className="aiv-h">
            {plan.title} <span className="panel-sub">· {plan.shots.length} planos · {seconds} s</span>
          </h4>
          <ol className="aiv-shots">
            {plan.shots.map((s, i) => (
              <li key={i} className={`aiv-shot${states[i]?.state === 'failed' ? ' bad' : states[i]?.state === 'done' ? ' ok' : ''}`}>
                <div className="aiv-shot-top">
                  <b>Plano {i + 1}</b>
                  <select className="input sm" value={s.duration} aria-label="Duração" onChange={(e) => editShot(i, { duration: Number(e.target.value) })}>
                    <option value={5}>5 s</option>
                    <option value={10}>10 s</option>
                  </select>
                  {states[i] && <span className="aiv-state">{states[i].state === 'done' ? '✓ pronto' : states[i].state === 'failed' ? 'falhou' : `${states[i].state}…`}</span>}
                </div>
                <textarea className="input" rows={3} value={s.prompt} aria-label={`Imagem do plano ${i + 1}`} onChange={(e) => editShot(i, { prompt: e.target.value })} />
                <input className="input" value={s.voice} placeholder="Narração (vazio = sem voz)" aria-label={`Narração do plano ${i + 1}`} onChange={(e) => editShot(i, { voice: e.target.value })} />
                {states[i]?.error && <p className="aiv-err">{states[i].error}</p>}
              </li>
            ))}
          </ol>

          <div className="aiv-gen">
            <label className="vg-field aiv-grow">
              <span>Fazer os planos com</span>
              <select className="input" value={o.model} onChange={(e) => (set({ model: e.target.value }), setConfirming(false))}>
                <option value="stock">Stock Pexels (grátis){status && !status.pexels ? ' · falta a chave Pexels' : ''}</option>
                {status?.models.map((m) => (
                  <option key={m.id} value={m.id} disabled={!status.replicate}>
                    {m.label} · {m.note}
                    {!status.replicate ? ' · falta a chave' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="sh-check">
              <input type="checkbox" checked={o.voice} onChange={(e) => set({ voice: e.target.checked })} /> Voz (a do painel Voz)
            </label>
            <label className="sh-check">
              <input type="checkbox" checked={o.captions} disabled={!o.voice} onChange={(e) => set({ captions: e.target.checked })} /> Legendas
            </label>
          </div>

          {paid && confirming ? (
            <div className="aiv-confirm" role="alertdialog" aria-label="Confirmar geração paga">
              <p>
                <b>Geração paga.</b> {plan.shots.length} planos, {seconds} s de vídeo com {model?.label}. O Replicate cobra por segundo de vídeo; vê o preço atual em{' '}
                <a href={`https://replicate.com/${o.model}`} target="_blank" rel="noreferrer">
                  replicate.com/{o.model}
                </a>
                . Planos iguais já gerados não são pagos outra vez.
              </p>
              {cost && cost.usd !== null && (
                <p className={cost.blocked || cost.needsConfirm ? 'aiv-cost warn' : 'aiv-cost'}>
                  Custo estimado: <b>{cost.usd.toFixed(2)} $</b> · já gasto neste projeto: {(cost.spentProject ?? 0).toFixed(2)} ${cost.reason ? ` · ${cost.reason}` : ''}
                  {cost.blocked ? ' · bloqueado pelo controlo de custos (Definições).' : ''}
                </p>
              )}
              <div className="row">
                <button className="btn primary" disabled={!!cost?.blocked} onClick={() => void generate()}>
                  Sim, gerar
                </button>
                <button className="btn ghost" onClick={() => setConfirming(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="row">
              {busy === 'gerar' ? (
                <button className="btn" onClick={() => void window.ec.aiVideoCancel()}>
                  <Icon name="stop" /> Parar
                </button>
              ) : (
                <button className="btn primary" disabled={busy !== null || (paid && !status?.replicate) || (!paid && !status?.pexels)} onClick={() => {
                    if (!paid) return void generate();
                    setCost(null);
                    void window.ec.aiVideoEstimate(plan, o.model).then(setCost);
                    setConfirming(true);
                  }}>
                  <Icon name="spark" /> Gerar {plan.shots.length} planos
                </button>
              )}
              {result && (
                <button className="btn primary" disabled={busy !== null || !result.shots.some((s) => s.path)} onClick={() => void place()}>
                  <Icon name="plus" /> {busy === 'pôr' ? 'A pôr…' : 'Pôr na timeline'}
                </button>
              )}
            </div>
          )}
        </>
      )}

      <details className="aiv-key">
        <summary>Chave do Replicate {status?.replicate ? '· ligada' : '· não ligada'}</summary>
        <p className="panel-sub">
          Uma chave dá acesso a Seedance, Veo e Kling. Cria-a em replicate.com/account/api-tokens. Fica só neste PC e nunca é mostrada. Para o stock grátis, a chave Pexels vai em pexels.key (como no B-roll).
        </p>
        <div className="row">
          <input className="input aiv-grow" type="password" autoComplete="off" placeholder={status?.replicate ? 'Nova chave (vazio + Guardar apaga)' : 'r8_…'} value={keyIn} aria-label="Chave do Replicate" onChange={(e) => setKeyIn(e.target.value)} />
          <button className="btn sm" disabled={busy !== null} onClick={() => void saveKey()}>
            Guardar
          </button>
        </div>
      </details>
      {note && <p className="vg-note">{note}</p>}
    </div>
  );
}
