// Definições (the gear at the bottom left): the app's colour, the extra shortcuts and a few repairs.
import { useEffect, useRef, useState } from 'react';
import { useProxies } from '../proxies';
import type { CostConfig, CostSummary } from '../types';
import { ACCENTS, DEFAULT_ACCENT, TL_KINDS, savedAccent, savedGlass, savedTlColors, setAccent, setGlass, setTlColor } from '../lib/accent';
import { useG1 } from '../g1';
import { useKeys } from '../keys';
import { useEditor } from '../store';

/** Opens or closes the Definições panel from anywhere (the gear, the Ctrl+, shortcut). */
export const toggleSettings = () => window.dispatchEvent(new CustomEvent('cinemex:settings'));

const EXTRA_KEYS: [string, string][] = [
  ['Ctrl + ,', 'Abrir as Definições'],
  ['Alt + 4', 'Editar: Estúdio (média, visor e ajustes)'],
  ['Alt + 1', 'Editar: visor grande à esquerda'],
  ['Alt + 2', 'Editar: visor grande à direita'],
  ['Alt + 3', 'Editar: visor em cima'],
  ['Ctrl + Shift + V', 'Nova pista de vídeo'],
  ['Ctrl + Shift + A', 'Nova pista de áudio'],
];

function removeKeys(test: (k: string) => boolean) {
  try {
    for (const k of Object.keys(localStorage)) if (test(k)) localStorage.removeItem(k);
  } catch {
    /* private mode: nothing was saved */
  }
}

function reload(what: string) {
  const st = useEditor.getState();
  const unsaved = st.dirty || st.timelines.some((t) => t.id !== st.activeTimeline && t.dirty);
  if (unsaved && !window.confirm(`Há timelines com alterações por guardar. ${what} recarrega a janela e perde-as. Continuar?`)) return;
  location.reload();
}

const GearIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);

export function SettingsButton() {
  const [open, setOpen] = useState(false);
  const [accent, setA] = useState(savedAccent);
  const g1Wake = useG1((s) => s.wake);
  const g1Aloud = useG1((s) => s.aloud);
  const [glass, setG] = useState(savedGlass);
  const [tlc, setTlc] = useState(savedTlColors);
  const [done, setDone] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = () => setOpen((o) => !o);
    window.addEventListener('cinemex:settings', t);
    return () => window.removeEventListener('cinemex:settings', t);
  }, []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const pick = (hex: string) => {
    setA(hex);
    setAccent(hex);
  };
  const say = (m: string) => {
    setDone(m);
    window.setTimeout(() => setDone(null), 2500);
  };
  return (
    <div className="settings" ref={box}>
      <button className={`pill settings-btn${open ? ' open' : ''}`} onClick={() => setOpen((o) => !o)} title="Definições: cor, atalhos e reparações (Ctrl+,)" aria-label="Definições" aria-expanded={open}>
        <GearIcon />
        <span className="settings-label">Definições</span>
      </button>
      {open && (
        <div className="settings-pop" role="dialog" aria-label="Definições">
          <h4>Definições</h4>

          <section>
            <h5>Cor do programa</h5>
            <div className="settings-swatches" role="radiogroup" aria-label="Cor">
              {ACCENTS.map((a) => (
                <button key={a.hex} role="radio" aria-checked={accent.toLowerCase() === a.hex} className={accent.toLowerCase() === a.hex ? 'on' : ''} style={{ background: a.hex }} title={a.name} aria-label={a.name} onClick={() => pick(a.hex)} />
              ))}
              <label className="settings-custom" title="Qualquer cor">
                <input type="color" value={accent} onChange={(e) => pick(e.target.value)} aria-label="Escolher outra cor" />
                <span>+</span>
              </label>
            </div>
            <p className="settings-note">Muda os botões, as barras e as seleções em toda a app. O + abre todas as cores.</p>
            <label className="check settings-glass">
              <input type="checkbox" checked={glass} onChange={(e) => (setG(e.target.checked), setGlass(e.target.checked))} />
              <span>Vidro (estilo cristal da Apple). Desliga se o PC ficar lento.</span>
            </label>
          </section>

          <section>
            <h5>G1</h5>
            <label className="check settings-glass">
              <input type="checkbox" checked={g1Wake} onChange={(e) => useG1.getState().setWake(e.target.checked)} />
              <span>Ouvir "Cinemex, ativar G1". O microfone fica ligado; o som é percebido neste PC e não é gravado.</span>
            </label>
            <label className="check settings-glass">
              <input type="checkbox" checked={g1Aloud} onChange={(e) => useG1.getState().setAloud(e.target.checked)} />
              <span>Responder em voz alta. O texto da resposta vai ao serviço de voz da Microsoft (grátis).</span>
            </label>
            <p className="settings-note">Para a mandar embora: "G1, desligar". Por voz, exportar, guardar e apagar pistas pedem sempre um clique.</p>
          </section>

          <section>
            <h5>Cores da timeline</h5>
            <div className="settings-tl">
              {TL_KINDS.map((t) => {
                const cur = (tlc[t.k] || t.def).toLowerCase();
                const set = (hex: string | null) => {
                  setTlColor(t.k, hex);
                  setTlc(savedTlColors());
                };
                return (
                  <div className="settings-tl-row" key={t.k}>
                    <span className="settings-tl-name">
                      <i style={{ background: cur }} />
                      {t.label}
                    </span>
                    <div className="settings-tl-sw">
                      {ACCENTS.slice(0, 8).map((a) => (
                        <button key={a.hex} className={cur === a.hex ? 'on' : ''} style={{ background: a.hex }} title={a.name} aria-label={`${t.label}: ${a.name}`} onClick={() => set(a.hex)} />
                      ))}
                      <label className="settings-custom sm" title="Qualquer cor">
                        <input type="color" value={cur} onChange={(e) => set(e.target.value)} aria-label={`${t.label}: outra cor`} />
                      </label>
                      <button className="settings-tl-reset" style={{ visibility: tlc[t.k] ? 'visible' : 'hidden' }} title="Cor de origem" aria-label={`${t.label}: cor de origem`} onClick={() => set(null)}>
                        ↺
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <ProxySettings />
          <CostSettings />

          <section>
            <h5>Atalhos novos</h5>
            <ul className="settings-keys">
              {EXTRA_KEYS.map(([k, l]) => (
                <li key={k}>
                  <kbd>{k}</kbd>
                  <span>{l}</span>
                </li>
              ))}
            </ul>
            <button className="btn sm" onClick={() => (setOpen(false), useKeys.getState().setOpen(true))}>
              Ver e mudar todos os atalhos
            </button>
          </section>

          <section>
            <h5>Reparações</h5>
            <div className="settings-fix">
              <button className="btn sm" title="Tamanhos e posições dos painéis de todas as páginas como vieram" onClick={() => (removeKeys((k) => k.startsWith('cinemex.dock.')), reload('Repor os painéis'))}>
                Repor os painéis de todas as páginas
              </button>
              <button className="btn sm" title="Posição do visor, barras de divisão e altura das pistas" onClick={() => (removeKeys((k) => k.startsWith('cinemex.edit.split.') || k === 'cinemex.tl.rows' || k === 'cinemex.tab.edit.layout'), reload('Repor o Editar'))}>
                Repor o Editar e a timeline
              </button>
              <button className="btn sm" onClick={() => (pick(DEFAULT_ACCENT), say('Cor reposta: amarelo'))}>
                Repor a cor (amarelo)
              </button>
              <button className="btn sm" title="Abre as separadores e escolhas guardadas como vieram" onClick={() => (removeKeys((k) => k.startsWith('cinemex.tab.')), reload('Repor os separadores'))}>
                Repor os separadores escolhidos
              </button>
              <button className="btn sm" title="Se algo ficar preso ou em branco" onClick={() => reload('Recarregar')}>
                Recarregar a janela
              </button>
            </div>
            {done && <p className="settings-note ok">{done}</p>}
          </section>
        </div>
      )}
    </div>
  );
}

/** Viewer proxies (src/proxies.ts): on/off, how many, disk used, delete. */
const usd = (n: number) => `${n.toFixed(2)} $`;
const MODE_LABEL: [CostConfig['mode'], string][] = [
  ['observar', 'Só registar'],
  ['avisar', 'Perguntar / avisar'],
  ['limite', 'Bloquear acima do orçamento'],
];

/** Definições > Custos: limits and spending of paid AI calls (electron/costs.cjs). */
function CostSettings() {
  const [s, setS] = useState<CostSummary | null>(null);
  const load = () => void window.ec.costsSummary().then(setS);
  useEffect(load, []);
  if (!s) return null;
  const save = (c: Partial<CostConfig>) => void window.ec.costsSetConfig(c).then(load);
  return (
    <section>
      <h5>Custos de IA</h5>
      <p className="settings-note">
        Este projeto: <b>{usd(s.project)}</b> de {usd(s.config.budget)} · este mês: <b>{usd(s.month)}</b> · total: {usd(s.total)}
      </p>
      <label className="settings-row">
        <span>Modo</span>
        <select value={s.config.mode} onChange={(e) => save({ mode: e.target.value as CostConfig['mode'] })}>
          {MODE_LABEL.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="settings-row">
        <span>Perguntar acima de ($ por ação)</span>
        <input type="number" min={0} step={0.1} defaultValue={s.config.perAction} onBlur={(e) => save({ perAction: Number(e.target.value) })} />
      </label>
      <label className="settings-row">
        <span>Orçamento por projeto ($)</span>
        <input type="number" min={0} step={1} defaultValue={s.config.budget} onBlur={(e) => save({ budget: Number(e.target.value) })} />
      </label>
      {s.recent.length > 0 && (
        <ul className="settings-costs">
          {s.recent.slice(0, 8).map((e) => (
            <li key={e.at + e.model}>
              <span>{e.at.slice(5, 16).replace('T', ' ')}</span>
              <span>{e.kind || e.service}</span>
              <span title={e.note}>{e.project || 'sem projeto'}</span>
              <b>{usd(e.usd)}</b>
            </li>
          ))}
        </ul>
      )}
      <p className="settings-note">Preços aproximados (vídeo Replicate por segundo, voz ElevenLabs por 1000 caracteres). Claude, GPT e Gemini correm nas tuas subscrições: sem custo por pedido.</p>
    </section>
  );
}

function ProxySettings() {
  const enabled = useProxies((p) => p.enabled);
  const files = useProxies((p) => p.files);
  const [bytes, setBytes] = useState<number | null>(null);
  useEffect(() => {
    void window.ec.proxyStatus().then((s) => setBytes(s.bytes));
  }, [files]);
  const list = Object.values(files);
  const ready = list.filter((f) => f.status === 'ready').length;
  const making = list.filter((f) => f.status === 'making' || f.status === 'queued').length;
  return (
    <section>
      <h5>Proxies no visor</h5>
      <label className="check settings-glass">
        <input type="checkbox" checked={enabled} onChange={(e) => useProxies.getState().setEnabled(e.target.checked)} />
        <span>Usar cópias leves dos vídeos pesados (4K) no visor. Recomendado: a reprodução fica fluida e o export continua a usar o original.</span>
      </label>
      <p className="settings-note">
        {ready} prontos{making ? `, ${making} a preparar` : ''}
        {bytes !== null ? ` · ${(bytes / 1048576).toFixed(0)} MB no disco` : ''}
      </p>
      <button className="btn sm" disabled={!bytes} onClick={() => void window.ec.proxyRemove(null).then(() => { useProxies.setState({ files: {} }); setBytes(0); })}>
        Apagar proxies
      </button>
    </section>
  );
}
