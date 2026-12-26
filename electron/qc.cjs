// Post-render review (idea from OpenMontage's self-review; own code): after an export, check the file
// before calling it done. ffprobe (streams, size, duration), black stretches (blackdetect), long silences
// (silencedetect), loudness and true peak (ebur128), 4 frames to look at, and captions present.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

function run(bin, args, { timeoutMs = 600_000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true });
    let out = '';
    let err = '';
    const t = setTimeout(() => p.kill(), timeoutMs);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => (clearTimeout(t), reject(e)));
    p.on('close', (code) => (clearTimeout(t), resolve({ code, out, err })));
  });
}

/** ebur128 summary -> { lufs, peak } (peak = true peak dBFS when peak=true). */
function parseEbur(text) {
  const sum = String(text).split(/Summary:/).pop() ?? '';
  const lufs = Number(sum.match(/I:\s*(-?[\d.]+|-inf)\s*LUFS/)?.[1]);
  const peak = Number(sum.match(/Peak:\s*(-?[\d.]+|-inf)\s*dBFS/)?.[1]);
  return { lufs: Number.isFinite(lufs) ? lufs : null, peak: Number.isFinite(peak) ? peak : null };
}
/** blackdetect lines -> [{ start, end, d }]. */
function parseBlack(text) {
  return [...String(text).matchAll(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)\s+black_duration:\s*([\d.]+)/g)].map((m) => ({ start: +m[1], end: +m[2], d: +m[3] }));
}
/** silencedetect lines -> [{ start, end, d }] (a silence running to the end has no end line). */
function parseSilence(text, duration = 0) {
  const out = [];
  let start = null;
  for (const line of String(text).split('\n')) {
    const s = line.match(/silence_start:\s*(-?[\d.]+)/);
    if (s) start = Math.max(0, +s[1]);
    const e = line.match(/silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/);
    if (e && start !== null) {
      out.push({ start, end: +e[1], d: +e[2] });
      start = null;
    }
  }
  if (start !== null && duration > start) out.push({ start, end: duration, d: duration - start });
  return out;
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Verdict from the measurements. Each check: { id, label, ok, level: 'erro'|'aviso', detail }.
 * ok = no 'erro' fails. Targets: social video, -14 LUFS (±4 ok), true peak under -0.5 dBTP.
 */
function judge(m) {
  const checks = [];
  const add = (id, label, ok, level, detail) => checks.push({ id, label, ok, level, detail });
  add('ficheiro', 'Ficheiro', m.duration > 0 && m.video, 'erro', m.video ? `${m.width}×${m.height}, ${m.duration.toFixed(1)} s` : 'sem imagem');
  if (m.expectedDuration) add('duracao', 'Duração', Math.abs(m.duration - m.expectedDuration) <= 0.5, 'erro', `${m.duration.toFixed(1)} s (timeline ${m.expectedDuration.toFixed(1)} s)`);
  const black = (m.black ?? []).filter((b) => b.start > 0.3 && b.end < m.duration - 0.5);
  add('preto', 'Imagem preta', !black.length, 'erro', black.length ? black.map((b) => `${fmt(b.start)} (${b.d.toFixed(1)} s)`).join(', ') : 'nenhuma');
  add('som', 'Som', m.audio, 'aviso', m.audio ? 'tem som' : 'sem pista de som');
  if (m.audio) {
    const sil = (m.silence ?? []).filter((s) => s.d >= 2);
    add('silencio', 'Silêncios longos', !sil.length, 'aviso', sil.length ? sil.map((s) => `${fmt(s.start)} (${s.d.toFixed(1)} s)`).join(', ') : 'nenhum');
    if (m.lufs !== null) add('volume', 'Volume (LUFS)', m.lufs >= -18 && m.lufs <= -10, 'aviso', `${m.lufs.toFixed(1)} LUFS (redes: −14)`);
    if (m.peak !== null) add('pico', 'Som a estourar', m.peak <= -0.5, m.peak > 0 ? 'erro' : 'aviso', `pico ${m.peak.toFixed(1)} dBTP (máx. −0,5)`);
  }
  if (m.captions !== undefined && m.captions !== null) add('legendas', 'Legendas', m.captions > 0 || !m.speech, 'aviso', m.captions > 0 ? `${m.captions} legendas` : m.speech ? 'há fala mas não há legendas' : 'sem fala');
  return { ok: !checks.some((c) => !c.ok && c.level === 'erro'), warnings: checks.filter((c) => !c.ok && c.level === 'aviso').length, checks };
}

function createQc({ ffmpeg, ffprobe }) {
  /**
   * Contact sheet: `count` frames spread over the video in one picture, 6 per row, read left to right.
   * Returns { file, times } (times = seconds of each frame, same order).
   */
  async function sheet(file, duration, count = 24) {
    const n = Math.max(4, Math.min(48, Math.round(count)));
    const cols = 6;
    const step = duration / n;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinemex-folha-'));
    const times = Array.from({ length: n }, (_, i) => +((i + 0.5) * step).toFixed(2));
    for (const [i, t] of times.entries()) await run(ffmpeg, ['-v', 'error', '-y', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=270:-2', path.join(dir, `f${String(i).padStart(3, '0')}.png`)]);
    const out = path.join(dir, 'folha.jpg');
    const r = await run(ffmpeg, ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(dir, 'f%03d.png'), '-vf', `tile=${cols}x${Math.ceil(n / cols)}:padding=6:color=white`, '-frames:v', '1', '-q:v', '3', out]);
    if (!fs.existsSync(out)) throw new Error(`Folha de imagens falhou: ${r.err.slice(-200)}`);
    return { file: out, times };
  }

  /** Review an exported file. ctx: { expectedDuration?, captions?, speech?, sheet? } from the project. */
  async function review(file, ctx = {}) {
    if (!fs.existsSync(file)) throw new Error(`Ficheiro não encontrado: ${file}`);
    const pr = await run(ffprobe, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file]);
    const j = JSON.parse(pr.out || '{}');
    const v = (j.streams ?? []).find((s) => s.codec_type === 'video');
    const a = (j.streams ?? []).find((s) => s.codec_type === 'audio');
    const duration = Number(j.format?.duration) || 0;
    const m = { duration, video: Boolean(v), width: v?.width ?? 0, height: v?.height ?? 0, audio: Boolean(a), expectedDuration: Number(ctx.expectedDuration) || 0, captions: ctx.captions, speech: ctx.speech };
    const filters = ['-vf', 'blackdetect=d=0.4:pix_th=0.08'];
    const afilters = a ? ['-af', 'silencedetect=noise=-50dB:d=2,ebur128=peak=true'] : ['-an'];
    const an = await run(ffmpeg, ['-hide_banner', '-nostats', '-i', file, ...filters, ...afilters, '-f', 'null', '-']);
    m.black = parseBlack(an.err);
    m.silence = a ? parseSilence(an.err, duration) : [];
    Object.assign(m, a ? parseEbur(an.err) : { lufs: null, peak: null });
    // 4 frames to look at (10 %, 35 %, 65 %, 90 %).
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinemex-qc-'));
    const frames = [];
    for (const f of [0.1, 0.35, 0.65, 0.9]) {
      const out = path.join(dir, `frame-${Math.round(f * 100)}.jpg`);
      await run(ffmpeg, ['-v', 'error', '-y', '-ss', (duration * f).toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'scale=480:-2', out]);
      if (fs.existsSync(out)) frames.push({ at: duration * f, file: out });
    }
    return { file, ...judge(m), measures: { duration, width: m.width, height: m.height, lufs: m.lufs, peak: m.peak }, frames, ...(ctx.sheet ? { sheet: await sheet(file, duration, Number(ctx.sheet) || 24) } : {}) };
  }
  return { review };
}

module.exports = { createQc, parseEbur, parseBlack, parseSilence, judge };
