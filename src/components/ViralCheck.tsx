// "Verificar antes de publicar" (Entregar page): Claude scores the reel from its timeline (what is
// said and when, cuts, graphics, sound): the second people swipe, better hooks, fixes, post text.
import { useState } from 'react';
import { useEditor } from '../store';
import { cleanViral, reelSummary, viralPrompt, type ViralReport } from '../lib/viral.js';
import { Icon } from './Icon';

const st = useEditor.getState;

export function ViralCheck() {
  const [niche, setNiche] = useState(() => {
    try {
      return localStorage.getItem('cinemex.viral.niche') ?? 'Consultor imobiliário em Portugal';
    } catch {
      return '';
    }
  });
  const [busy, setBusy] = useState(false);
  const [rep, setRep] = useState<ViralReport | null>(null);
  const [err, setErr] = useState('');
  const run = async () => {
    setBusy(true);
    setErr('');
    try {
      try {
        localStorage.setItem('cinemex.viral.niche', niche);
      } catch {
        /* private mode */
      }
      const s = reelSummary(st().project);
      if (!s.captions.length) throw new Error('Faz as legendas primeiro: a IA lê o que é dito.');
      const r = cleanViral(await window.ec.aiAsk(viralPrompt(s, { niche }), { model: 'sonnet' }), s.length);
      if (!r) throw new Error('A IA não devolveu uma avaliação válida. Tenta outra vez.');
      setRep(r);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => st().setStatus('Copiado'));
  const tone = (n: number) => (n >= 75 ? 'good' : n >= 55 ? 'mid' : 'bad');
  return (
    <div className="vc">
      <label className="mo-field">
        <span>Nicho</span>
        <input type="text" value={niche} onChange={(e) => setNiche(e.target.value)} />
      </label>
      <button className="btn primary" disabled={busy} onClick={() => void run()}>
        <Icon name="spark" /> {busy ? 'A avaliar…' : 'Verificar antes de publicar'}
      </button>
      {err && <p className="panel-sub err">{err}</p>}
      {rep && (
        <div className="vc-rep">
          <div className={`vc-score ${tone(rep.score)}`}>
            <b>{rep.score}</b>
            <span>/100</span>
          </div>
          <p className="vc-swipe">
            <button className="btn sm ghost" onClick={() => st().seek(rep.swipe.second)} title="Ir a esse segundo">
              {rep.swipe.second.toFixed(1)} s
            </button>{' '}
            as pessoas saltam: {rep.swipe.why}
          </p>
          <h5>
            Gancho ({rep.hook.verdict}): <em>{rep.hook.current}</em>
          </h5>
          <ul>
            {rep.hook.better.map((h, i) => (
              <li key={i}>
                {h}{' '}
                <button className="btn sm ghost" onClick={() => copy(h)}>
                  Copiar
                </button>
              </li>
            ))}
          </ul>
          <h5>Correções</h5>
          <ul>
            {rep.fixes.map((f, i) => (
              <li key={i}>
                <button className="btn sm ghost" onClick={() => st().seek(f.at)}>
                  {f.at.toFixed(1)} s
                </button>{' '}
                {f.fix}
              </li>
            ))}
          </ul>
          {rep.retention.length > 0 && (
            <>
              <h5>Retenção</h5>
              <ul>
                {rep.retention.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </>
          )}
          <h5>Texto da publicação</h5>
          <p className="vc-caption">{rep.caption}</p>
          <div className="mo-row2">
            <button className="btn sm" onClick={() => copy(`${rep.caption}\n\n${rep.cta}`)}>
              Copiar texto
            </button>
            <span className="panel-sub">Fim: {rep.cta}</span>
          </div>
        </div>
      )}
    </div>
  );
}
