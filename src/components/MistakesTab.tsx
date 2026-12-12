// "Erros" tab of the Cut page (docs/design/herk-openmontage-PLAN.md, phase 1; Herk Edit Kit, MIT):
// speech mistakes found in the transcript, approved one by one before anything is cut;
// the list of every cut for review before export; and the sync check (graphics on their word, cuts on the beat).
import { useState } from 'react';
import { useEditor } from '../store';
import { applySpeechCuts, findSpeechMistakes, reviewTimelineCuts, saveCutReview, syncCheck } from '../mistakeActions';
import { cutSeconds, type CutReview, type Mistake, type SyncReport } from '../lib/mistakes.js';
import { fmtShort } from '../lib/project';

const st = useEditor.getState;
const TYPE: Record<Mistake['type'], string> = { stutter: 'Repetição', filler: 'Hesitação', retake: 'Take repetido', false_start: 'Começo falhado' };
type Section = 'erros' | 'cortes' | 'sync';

export function MistakesTab() {
  const [section, setSection] = useState<Section>('erros');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [list, setList] = useState<Mistake[] | null>(null);
  const [ok, setOk] = useState<Record<string, boolean>>({});
  const [cuts, setCuts] = useState<CutReview[] | null>(null);
  const [sync, setSync] = useState<SyncReport | null>(null);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setErr('');
    try {
      await f();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const find = () =>
    run(async () => {
      const l = await findSpeechMistakes();
      setList(l);
      setOk(Object.fromEntries(l.map((m) => [m.id, m.recommend === 'cut'])));
    });
  const approved = (list ?? []).filter((m) => ok[m.id]);
  const apply = () =>
    run(async () => {
      await applySpeechCuts(approved.map((m) => m.cut));
      setList(null);
    });
  const listen = (m: Mistake) => {
    st().seek(Math.max(0, m.cut.start - 1));
    st().setPlaying(true);
  };

  return (
    <div className="yt-tab mk-tab">
      <nav className="mk-sections" role="tablist">
        {(
          [
            ['erros', 'Erros na fala'],
            ['cortes', 'Revisão de cortes'],
            ['sync', 'Sincronização'],
          ] as [Section, string][]
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={section === k} className={section === k ? 'on' : ''} onClick={() => setSection(k)}>
            {label}
          </button>
        ))}
      </nav>
      {err && <p className="yt-note err">{err}</p>}

      {section === 'erros' && (
        <>
          <div className="yt-bar">
            <p className="yt-note">Procura repetições, hesitações, takes repetidos e começos falhados na fala da pista principal. Nada é cortado sem aprovares.</p>
            <button className="btn primary" disabled={busy} onClick={() => void find()}>
              {busy ? 'A procurar…' : list ? 'Procurar de novo' : 'Procurar erros'}
            </button>
          </div>
          {list && !list.length && <p className="yt-note">Não encontrei erros na fala.</p>}
          {list && list.length > 0 && (
            <>
              <div className="mk-list">
                {list.map((m) => (
                  <label key={m.id} className={`mk-item${ok[m.id] ? ' on' : ''}`}>
                    <input type="checkbox" checked={!!ok[m.id]} onChange={(e) => setOk({ ...ok, [m.id]: e.target.checked })} />
                    <div className="mk-body">
                      <div className="mk-head">
                        <b>{TYPE[m.type]}</b>
                        <span>{fmtShort(m.cut.start)}</span>
                        <span>{(m.cut.end - m.cut.start).toFixed(2)} s</span>
                        {m.recommend === 'review' && <em>rever</em>}
                        <button
                          className="btn ghost small"
                          onClick={(e) => {
                            e.preventDefault();
                            listen(m);
                          }}
                        >
                          Ouvir
                        </button>
                      </div>
                      <div className="mk-cut">
                        Sai: <s>{m.removes}</s>
                      </div>
                      {m.keeps && <div className="mk-keep">Fica: {m.keeps}</div>}
                      {m.context && <div className="mk-ctx">…{m.context}…</div>}
                      <div className="mk-note">{m.note}</div>
                    </div>
                  </label>
                ))}
              </div>
              <div className="yt-bar">
                <p className="yt-note">
                  {approved.length} de {list.length} aprovados · {cutSeconds(approved.map((m) => m.cut)).toFixed(1)} s a tirar
                </p>
                <button className="btn primary" disabled={busy || !approved.length} onClick={() => void apply()}>
                  Cortar aprovados
                </button>
              </div>
            </>
          )}
        </>
      )}

      {section === 'cortes' && (
        <>
          <div className="yt-bar">
            <p className="yt-note">Todos os cortes da pista principal, com as palavras antes e depois, para rever antes de exportar.</p>
            <button className="btn primary" disabled={busy} onClick={() => void run(async () => setCuts(await reviewTimelineCuts()))}>
              {cuts ? 'Atualizar' : 'Ver cortes'}
            </button>
            <button className="btn" disabled={busy || !cuts?.length} onClick={() => void run(async () => void (await saveCutReview()))}>
              Guardar .md
            </button>
          </div>
          {cuts && !cuts.length && <p className="yt-note">A pista principal não tem cortes.</p>}
          {cuts && cuts.length > 0 && (
            <div className="mk-list">
              {cuts.map((c) => (
                <button key={c.n} className="mk-item mk-cutrow" onClick={() => st().seek(Math.max(0, c.at - 1))}>
                  <div className="mk-head">
                    <b>{c.n}</b>
                    <span>{fmtShort(c.at)}</span>
                    <span>{c.kind === 'corte' ? `corte · ${c.skipped!.toFixed(2)} s tirados` : c.kind}</span>
                    {c.gap !== 0 && <em>buraco {c.gap.toFixed(2)} s</em>}
                  </div>
                  <div className="mk-ctx">
                    …{c.before || '(sem fala)'} <b>|</b> {c.after || '(sem fala)'}…
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {section === 'sync' && (
        <>
          <div className="yt-bar">
            <p className="yt-note">Grafismos devem entrar entre 0,2 s depois e 1,8 s antes da palavra. Cortes devem cair na batida (marca as batidas primeiro).</p>
            <button className="btn primary" disabled={busy} onClick={() => void run(async () => setSync(await syncCheck(false)))}>
              Verificar
            </button>
            <button className="btn" disabled={busy || !sync?.problems} onClick={() => void run(async () => setSync(await syncCheck(true)))}>
              Corrigir
            </button>
          </div>
          {sync && (
            <div className="mk-list">
              <p className="yt-note">
                {sync.problems ? `${sync.problems} problemas` : 'Tudo certo'} · {sync.graphics.length} grafismos · {sync.beats ? `${sync.cuts.length} cortes, ${sync.beats} batidas` : 'sem batidas marcadas'}
              </p>
              {sync.graphics.map((g) => (
                <button key={g.id} className={`mk-item mk-cutrow${g.ok ? '' : ' bad'}`} onClick={() => st().select(g.id)}>
                  <div className="mk-head">
                    <b>“{g.anchor}”</b>
                    {g.guessed && <em>palavra adivinhada</em>}
                    <span>{g.ok ? `certo (${g.lead!.toFixed(2)} s antes)` : g.why}</span>
                  </div>
                </button>
              ))}
              {sync.cuts
                .filter((c) => !c.ok)
                .map((c) => (
                  <div key={c.at} className="mk-item bad">
                    <div className="mk-head">
                      <b>Corte {fmtShort(c.at)}</b>
                      <span>{Math.abs(c.off).toFixed(2)} s fora da batida</span>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
