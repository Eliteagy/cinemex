// "Ouvir com IA" (Sound page): earshot (Leonxlnx/earshot, MIT) listens to the whole mix as exported
// and compares it with professional references: score, what is off, and concrete fixes with times.
import { useState } from 'react';
import { useEditor } from '../store';
import { projectDuration } from '../lib/project';
import type { EarshotReport } from '../types';

const st = useEditor.getState;
const VERDICT: Record<string, string> = { 'launch-grade': 'Profissional', close: 'Quase lá', 'needs work': 'Precisa de trabalho', 'not launch-grade': 'Longe', 'n.a.': 'Sem nota' };
const VCLASS: Record<string, string> = { 'launch-grade': 'pro', close: 'close', 'needs work': 'off', 'not launch-grade': 'far' };
const WEIGHT: Record<string, string> = { critical: 'Crítico', major: 'Importante', minor: 'Detalhe' };

export function EarshotButton({ disabled }: { disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [rep, setRep] = useState<EarshotReport | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const p = st().project;
      setRep(await window.ec.soundEarshot(p, projectDuration(p)));
    } catch (e) {
      st().setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="btn sm" disabled={disabled || busy} onClick={() => void run()} title="earshot: ouve o mix todo e compara com vídeos profissionais">
        {busy ? 'A ouvir…' : 'Ouvir com IA'}
      </button>
      {rep && <EarshotReportView rep={rep} onClose={() => setRep(null)} />}
    </>
  );
}

function EarshotReportView({ rep, onClose }: { rep: EarshotReport; onClose: () => void }) {
  const pct = rep.score != null ? Math.round(rep.score * 100) : null;
  const fmt = (v: number | null, unit: string) => (v == null ? '—' : `${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)} ${unit}`.trim());
  return (
    <div className="es-back" role="dialog" aria-label="Análise do som" onClick={onClose}>
      <div className="es-card" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <strong>Análise do som</strong>
            <span className="panel-sub">earshot · comparado com vídeos profissionais · {rep.duration.toFixed(0)} s</span>
          </div>
          <div className={`es-score ${VCLASS[rep.verdict] ?? ''}`}>
            <b>{pct ?? '—'}</b>
            <span>{VERDICT[rep.verdict] ?? rep.verdict}</span>
          </div>
          <button className="btn ghost sm" onClick={onClose}>
            Fechar
          </button>
        </header>
        {rep.actions.length > 0 && (
          <section>
            <h4>O que corrigir</h4>
            <ul className="es-actions">
              {rep.actions.map((a, i) => (
                <li key={i} className={a.weight}>
                  <em>{WEIGHT[a.weight] ?? a.weight}</em> {a.text}
                </li>
              ))}
            </ul>
          </section>
        )}
        {rep.tips.length > 0 && (
          <section>
            <h4>Dicas</h4>
            <ul className="es-tips">
              {rep.tips.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h4>Medidas</h4>
          <div className="es-metrics">
            {rep.metrics.filter((m) => m.value != null).map((m) => (
              <div key={m.metric} className={`es-m ${m.status}`} title={m.range ? `Referência: ${m.range[0] ?? '…'} a ${m.range[1] ?? '…'} ${m.unit}` : ''}>
                <span>{m.label}</span>
                <b>{fmt(m.value, m.unit)}</b>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
