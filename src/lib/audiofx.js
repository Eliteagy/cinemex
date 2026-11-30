// Sound page ("Som", like Resolve's Fairlight): the mix settings of each track and of the master,
// shared by the preview (src/engine/audiomix.ts, Web Audio) and the export (electron/render.cjs,
// ffmpeg). Every value is clamped here, so a hand-edited project cannot inject filter text.
//
// track.mix = { gain dB, pan -1..1, solo, hp Hz, eq{on,bands[4]}, comp{...}, gate{...}, deess{...},
//               denoise{...}, voice{on}, reverb{...} }
// project.master = { gain dB, limiter, ceiling dBTP }; project.audio.normalize = -14 LUFS (kept).
// clip.gainKeys = [{ t (s from the clip start), db }] : clip gain line with keyframes.

export const EQ_TYPES = ['lowshelf', 'peaking', 'highshelf'];
export const EQ_DEFAULT = [
  { type: 'lowshelf', f: 120, g: 0, q: 0.7 },
  { type: 'peaking', f: 500, g: 0, q: 1 },
  { type: 'peaking', f: 3000, g: 0, q: 1 },
  { type: 'highshelf', f: 9000, g: 0, q: 0.7 },
];
export const FX_LIST = [
  ['voice', 'Isolar voz'],
  ['denoise', 'Redução de ruído'],
  ['deess', 'De-esser'],
  ['eq', 'EQ'],
  ['comp', 'Compressor'],
  ['gate', 'Gate'],
  ['reverb', 'Reverb'],
];

const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const r2 = (n) => Math.round(n * 100) / 100;
const on = (o) => Boolean(o && typeof o === 'object' && o.on);
export const dbToLin = (db) => Math.pow(10, db / 20);

/** Clean mix of a track (missing fields = neutral). */
export function cleanMix(raw) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const bands = Array.isArray(m.eq?.bands) ? m.eq.bands : [];
  return {
    gain: r2(num(m.gain, -60, 12, 0)),
    pan: r2(num(m.pan, -1, 1, 0)),
    solo: Boolean(m.solo),
    hp: Math.round(num(m.hp, 0, 400, 0)),
    eq: {
      on: on(m.eq),
      bands: EQ_DEFAULT.map((d, i) => {
        const b = bands[i] && typeof bands[i] === 'object' ? bands[i] : {};
        return { type: EQ_TYPES.includes(b.type) ? b.type : d.type, f: Math.round(num(b.f, 20, 20000, d.f)), g: r2(num(b.g, -18, 18, d.g)), q: r2(num(b.q, 0.2, 10, d.q)) };
      }),
    },
    comp: { on: on(m.comp), threshold: r2(num(m.comp?.threshold, -60, 0, -18)), ratio: r2(num(m.comp?.ratio, 1, 20, 3)), attack: r2(num(m.comp?.attack, 0.1, 200, 10)), release: Math.round(num(m.comp?.release, 10, 2000, 150)), makeup: r2(num(m.comp?.makeup, 0, 24, 3)) },
    gate: { on: on(m.gate), threshold: r2(num(m.gate?.threshold, -80, -10, -45)) },
    deess: { on: on(m.deess), amount: r2(num(m.deess?.amount, 0, 1, 0.5)) },
    denoise: { on: on(m.denoise), amount: r2(num(m.denoise?.amount, 0, 1, 0.5)) },
    voice: { on: on(m.voice) },
    reverb: { on: on(m.reverb), mix: r2(num(m.reverb?.mix, 0, 1, 0.2)), size: r2(num(m.reverb?.size, 0, 1, 0.5)) },
  };
}

/** Clean master: gain, limiter with ceiling (dBTP). */
export function cleanMaster(raw) {
  const m = raw && typeof raw === 'object' ? raw : {};
  return { gain: r2(num(m.gain, -24, 12, 0)), limiter: m.limiter !== false, ceiling: r2(num(m.ceiling, -6, 0, -1)) };
}

/** Clean clip gain keys: sorted, within the clip, at most 200. */
export function cleanGainKeys(raw, dur = 3600) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((k) => k && typeof k === 'object')
    .map((k) => ({ t: r2(num(k.t, 0, dur, 0)), db: r2(num(k.db, -60, 12, 0)) }))
    .sort((a, b) => a.t - b.t)
    .slice(0, 200);
}

/** Gain (dB) of a clip at local time t from its keys (linear between keys, flat outside). */
export function gainAt(keys, t) {
  const k = cleanGainKeys(keys);
  if (!k.length) return 0;
  if (t <= k[0].t) return k[0].db;
  for (let i = 1; i < k.length; i++) if (t <= k[i].t) return k[i - 1].db + ((k[i].db - k[i - 1].db) * (t - k[i - 1].t)) / Math.max(1e-6, k[i].t - k[i - 1].t);
  return k[k.length - 1].db;
}

/**
 * ffmpeg volume expression (linear factor) of the gain keys, t = seconds from the clip start in the
 * clip's own (already trimmed) audio. null when there are no keys.
 */
export function gainExpr(keys) {
  const k = cleanGainKeys(keys);
  if (!k.length) return null;
  const lin = (db) => dbToLin(db).toFixed(5);
  if (k.length === 1) return lin(k[0].db);
  // Piecewise linear in dB, written as nested if(); the dB value is turned into a factor at the end.
  let db = `${k[k.length - 1].db}`;
  for (let i = k.length - 1; i >= 1; i--) {
    const a = k[i - 1];
    const b = k[i];
    db = `if(lt(t,${b.t}),${a.db}+(${b.db - a.db})*(t-${a.t})/${Math.max(0.001, b.t - a.t)},${db})`;
  }
  return `pow(10,(if(lt(t,${k[0].t}),${k[0].db},${db}))/20)`;
}

/** ffmpeg filters of a track (after its clips are mixed), in the preview's order. */
export function trackFilters(rawMix) {
  const m = cleanMix(rawMix);
  const f = ['aformat=channel_layouts=stereo'];
  if (m.voice.on) f.push('highpass=f=90', 'lowpass=f=11000', 'afftdn=nr=14:nf=-45');
  if (m.hp > 0) f.push(`highpass=f=${m.hp}`);
  if (m.denoise.on) f.push(`afftdn=nr=${Math.round(6 + m.denoise.amount * 24)}:nf=-40`);
  if (m.gate.on) f.push(`agate=threshold=${dbToLin(m.gate.threshold).toFixed(5)}:ratio=6:attack=5:release=120`);
  if (m.eq.on)
    for (const b of m.eq.bands) {
      if (Math.abs(b.g) < 0.05) continue;
      f.push(b.type === 'peaking' ? `equalizer=f=${b.f}:t=q:w=${b.q}:g=${b.g}` : `${b.type}=f=${b.f}:g=${b.g}`);
    }
  if (m.deess.on) f.push(`deesser=i=${m.deess.amount.toFixed(2)}`);
  if (m.comp.on) f.push(`acompressor=threshold=${dbToLin(m.comp.threshold).toFixed(5)}:ratio=${m.comp.ratio}:attack=${m.comp.attack}:release=${m.comp.release}:makeup=${dbToLin(m.comp.makeup).toFixed(4)}`);
  if (m.reverb.on) {
    const s = m.reverb.size;
    const delays = [Math.round(30 + 40 * s), Math.round(55 + 80 * s), Math.round(90 + 130 * s)];
    const decays = [0.5, 0.35, 0.22].map((d) => (d * (0.4 + 0.6 * s) * m.reverb.mix * 2).toFixed(3));
    f.push(`aecho=1:1:${delays.join('|')}:${decays.join('|')}`);
  }
  if (Math.abs(m.pan) > 0.005) {
    const l = Math.min(1, 1 - m.pan).toFixed(3);
    const r = Math.min(1, 1 + m.pan).toFixed(3);
    f.push(`pan=stereo|c0=${l}*c0|c1=${r}*c1`);
  }
  if (Math.abs(m.gain) > 0.005) f.push(`volume=${m.gain}dB`);
  return f;
}

/** Master filters after the final mix: gain, loudness (-14 LUFS for social media), limiter. */
export function masterFilters(rawMaster, normalize) {
  const m = cleanMaster(rawMaster);
  const f = [];
  if (Math.abs(m.gain) > 0.005) f.push(`volume=${m.gain}dB`);
  if (normalize) f.push(`loudnorm=I=-14:TP=${Math.min(-1, m.ceiling)}:LRA=11`, 'aresample=48000');
  if (m.limiter) f.push(`alimiter=limit=${dbToLin(m.ceiling).toFixed(4)}:attack=5:release=50:level=0`);
  return f;
}

/** Tracks that sound: muted ones never; when any track is soloed, only the soloed ones. */
export function audibleTracks(tracks) {
  const solo = tracks.some((t) => t.mix?.solo);
  return new Set(tracks.filter((t) => !t.muted && (!solo || t.mix?.solo)).map((t) => t.id));
}
