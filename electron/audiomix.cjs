// Sound page helpers: the project's sound only, with the same rules as the export (electron/render.cjs
// and src/lib/audiofx.js): clip volume, gain line, fades, speed, track buses with their effects,
// solo / mute, music ducking and the master. Used to
//   - listen to a few seconds with every effect exactly as exported ("Ouvir com efeitos"),
//   - measure the loudness of the whole mix (integrated LUFS, true peak) with ffmpeg's ebur128.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { FFMPEG } = require('./bin.cjs');
const audiofx = require('../src/lib/audiofx.js');
const xform = require('../src/lib/xform.js');

const r3 = (n) => Math.round(n * 1000) / 1000;
const speedOf = (c) => Math.max(0.25, Math.min(4, c.speed ?? 1));
const clipDur = (c) => Math.max(0, (c.out - c.in) / speedOf(c));

function atempo(speed) {
  const out = [];
  let s = speed;
  while (s > 2) (out.push('atempo=2'), (s /= 2));
  while (s < 0.5) (out.push('atempo=0.5'), (s /= 0.5));
  if (Math.abs(s - 1) > 1e-3) out.push(`atempo=${s.toFixed(4)}`);
  return out;
}

/** ffmpeg args for the mix of [from, to] (timeline seconds), written to `out` (wav) or measured (null). */
function buildAudioMix(project, { from = 0, to = Infinity, out = null } = {}) {
  const media = new Map((project.media || []).map((m) => [m.id, m]));
  const audible = audiofx.audibleTracks(project.tracks || []);
  const args = ['-v', 'error', '-y'];
  const filters = [];
  const buses = new Map();
  let input = 0;
  let total = 0;
  for (const track of project.tracks || []) {
    for (const c of track.clips || []) {
      const m = media.get(c.mediaId);
      if (!m || m.kind === 'image' || !m.hasAudio) continue;
      if (xform.remapRange(c) || !audible.has(track.id) || (track.kind === 'video' && c.silent)) continue;
      const dur = clipDur(c);
      const start = c.start;
      total = Math.max(total, start + dur);
      if (start + dur <= from || start >= to) continue;
      const vol = c.volume ?? 1;
      if (vol <= 0) continue;
      args.push('-ss', String(r3(c.in)), '-t', String(r3(c.out - c.in)), '-i', m.path);
      const k = input++;
      const chain = ['asetpts=PTS-STARTPTS', ...atempo(speedOf(c)), 'aresample=48000', `volume=${vol}`];
      const gk = audiofx.gainExpr(c.gainKeys);
      if (gk) chain.push(`volume='${gk}':eval=frame`);
      const tin = c.transitionIn?.d > 0 ? Math.min(c.transitionIn.d, dur) : 0;
      const tout = c.transitionOut?.d > 0 ? Math.min(c.transitionOut.d, dur) : 0;
      if (tin) chain.push(`afade=t=in:st=0:d=${tin}`);
      if (tout) chain.push(`afade=t=out:st=${r3(dur - tout)}:d=${tout}`);
      // Range: cut what is before `from`, then place the rest at its time from `from`.
      const pre = Math.max(0, from - start);
      if (pre > 0) chain.push(`atrim=start=${r3(pre)}`, 'asetpts=PTS-STARTPTS');
      chain.push(`adelay=${Math.round(Math.max(0, start - from) * 1000)}:all=1`);
      const a = `c${k}`;
      filters.push(`[${k}:a]${chain.join(',')}[${a}]`);
      const bus = buses.get(track.id) ?? { track, labels: [], music: false };
      bus.labels.push(a);
      if (track.kind === 'audio' && !c.link && !track.of) bus.music = true;
      buses.set(track.id, bus);
    }
  }
  const end = Math.min(to, total);
  const len = Math.max(0.1, end - from);
  const voice = [];
  const music = [];
  let i = 0;
  for (const bus of buses.values()) {
    const b = `b${i++}`;
    const fx = audiofx.trackFilters(bus.track.mix).join(',');
    filters.push(bus.labels.length === 1 ? `[${bus.labels[0]}]${fx}[${b}]` : `${bus.labels.map((x) => `[${x}]`).join('')}amix=inputs=${bus.labels.length}:normalize=0:dropout_transition=0,${fx}[${b}]`);
    (bus.music ? music : voice).push(b);
  }
  const all = [...voice, ...music];
  const tail = [...audiofx.masterFilters(project.master, project.audio?.normalize), `atrim=0:${r3(len)}`].join(',');
  const mix = (list, o) => filters.push(list.length === 1 ? `[${list[0]}]anull[${o}]` : `${list.map((x) => `[${x}]`).join('')}amix=inputs=${list.length}:normalize=0:dropout_transition=0[${o}]`);
  if (!all.length) filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${r3(len)}[aout]`);
  else if (project.audio?.duck && voice.length && music.length) {
    mix(voice, 'vm');
    mix(music, 'mm');
    filters.push('[vm]asplit=2[vk][v0]', '[mm][vk]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=450:makeup=1[md]');
    filters.push(`[v0][md]amix=inputs=2:normalize=0:dropout_transition=0,${tail}[aout]`);
  } else filters.push(`${all.map((x) => `[${x}]`).join('')}amix=inputs=${all.length}:normalize=0:dropout_transition=0,${tail}[aout]`);
  return { args, graph: filters.join(';\n'), len, inputs: input };
}

function run(args, cwd) {
  return new Promise((res, rej) => {
    const p = spawn(FFMPEG, args, { cwd, windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', rej);
    p.on('close', (code) => (code === 0 ? res(err) : rej(new Error(err.slice(-400) || `ffmpeg ${code}`))));
  });
}

/** WAV of [from, from+len] with every effect, for the Sound page's "Ouvir com efeitos". */
async function previewMix(project, from, len, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `som-${Date.now()}.wav`);
  const { args, graph } = buildAudioMix(project, { from, to: from + len });
  const g = path.join(dir, 'som-graph.txt');
  fs.writeFileSync(g, graph);
  await run([...args, '-/filter_complex', g, '-map', '[aout]', '-ac', '2', '-ar', '48000', out], dir);
  // Older previews go (only this folder's own files).
  for (const f of fs.readdirSync(dir)) if (/^som-\d+\.wav$/.test(f) && path.join(dir, f) !== out) fs.rmSync(path.join(dir, f), { force: true });
  return out;
}

/** Loudness of the whole mix: integrated LUFS, loudness range and true peak (ebur128). */
async function measureMix(project, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const { args, graph } = buildAudioMix(project);
  const g = path.join(dir, 'som-graph.txt');
  fs.writeFileSync(g, graph.replace(/\[aout\]$/, '[pre];\n[pre]ebur128=peak=true[aout]'));
  const a2 = [...args];
  a2[1] = 'info'; // ebur128 prints its summary at info level
  const log = await run([...a2, '-nostats', '-/filter_complex', g, '-map', '[aout]', '-f', 'null', '-'], dir);
  const sum = log.slice(log.lastIndexOf('Summary:'));
  const n = (re) => {
    const m = re.exec(sum);
    return m ? Number(m[1]) : null;
  };
  return { lufs: n(/I:\s+(-?[\d.]+) LUFS/), lra: n(/LRA:\s+(-?[\d.]+) LU/), truePeak: n(/Peak:\s+(-?[\d.]+) dBFS/) };
}

module.exports = { buildAudioMix, previewMix, measureMix };
