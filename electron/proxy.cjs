// Proxies (as in Premiere/Resolve): a light copy of heavy footage (4K, high bitrate) that the viewer
// plays instead of the original. The export always reads the original (render.cjs is untouched).
// A proxy is at most 1080 px high, with a keyframe every 15 frames and no B-frames (fast seeks at
// every cut), AAC sound, NVENC when the ffmpeg build has it, else libx264 veryfast.
// Files live in <dir>/<key>.mp4, key = hash of path + size + mtime: made once, reused forever.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn: nodeSpawn, execFile } = require('node:child_process');

const MAX_H = 1080;
/** Footage heavier than this gets a proxy (taller than 1080 or above 40 Mb/s). */
function needsProxy(m) {
  if (!m || m.kind !== 'video') return false;
  if ((Math.min(m.width || 0, m.height || 0) || 0) > MAX_H) return true;
  try {
    const bits = (fs.statSync(m.path).size * 8) / Math.max(1, m.duration || 1);
    return bits > 40e6;
  } catch {
    return false;
  }
}

function proxyKey(file) {
  const st = fs.statSync(file);
  return crypto.createHash('sha1').update(`${path.resolve(file).toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}`).digest('hex').slice(0, 20);
}

/** ffmpeg arguments for one proxy (portrait footage keeps its short side at most 1080 too). */
function proxyArgs(src, out, { nvenc = false } = {}) {
  const scale = `scale='if(gt(iw,ih),-2,min(${MAX_H},iw))':'if(gt(iw,ih),min(${MAX_H},ih),-2)'`;
  const v = nvenc ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '26', '-b:v', '0'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-tune', 'fastdecode'];
  return ['-hide_banner', '-nostdin', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-vf', `${scale},format=yuv420p`, ...v, '-g', '15', '-bf', '0', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-f', 'mp4', out];
}

/**
 * @param {{ dir: string, ffmpeg: string, spawnFn?: typeof nodeSpawn, hasNvenc?: () => Promise<boolean>, onProgress?: (p: object) => void }} o
 */
function createProxies({ dir, ffmpeg, spawnFn = nodeSpawn, hasNvenc = null, onProgress = () => {} }) {
  const queue = [];
  const state = new Map(); // original path -> { status: 'queued'|'making'|'ready'|'failed', progress, proxy, error }
  let running = null;
  let nvencP = null;
  const nvenc = () =>
    (nvencP ??= hasNvenc
      ? hasNvenc()
      : new Promise((res) => execFile(ffmpeg, ['-hide_banner', '-encoders'], { windowsHide: true }, (e, out) => res(!e && /h264_nvenc/.test(String(out))))));

  const fileFor = (src) => path.join(dir, `${proxyKey(src)}.mp4`);
  /** Existing proxy of a file, or null. */
  function existing(src) {
    try {
      const f = fileFor(src);
      return fs.existsSync(f) && fs.statSync(f).size > 1024 ? f : null;
    } catch {
      return null;
    }
  }
  const emit = (src) => onProgress({ path: src, ...state.get(src) });

  /** Queues a proxy for each file (already made ones are reported ready at once). */
  function make(list) {
    for (const m of list) {
      const src = m.path;
      const done = existing(src);
      if (done) {
        state.set(src, { status: 'ready', progress: 1, proxy: done });
        emit(src);
        continue;
      }
      const s = state.get(src);
      if (s && (s.status === 'queued' || s.status === 'making')) continue;
      state.set(src, { status: 'queued', progress: 0, proxy: null, duration: m.duration || 0 });
      queue.push(src);
      emit(src);
    }
    pump();
  }

  async function pump() {
    if (running || !queue.length) return;
    const src = queue.shift();
    const s = state.get(src);
    if (!s || s.status !== 'queued') return pump();
    fs.mkdirSync(dir, { recursive: true });
    const out = fileFor(src);
    const part = `${out}.part.mp4`;
    s.status = 'making';
    emit(src);
    const useNvenc = await nvenc().catch(() => false);
    const run = (nv) =>
      new Promise((resolve) => {
        const p = spawnFn(ffmpeg, proxyArgs(src, part, { nvenc: nv }), { windowsHide: true });
        running = { src, p };
        let err = '';
        p.stderr?.on('data', (d) => {
          const t = String(d);
          err = (err + t).slice(-2000);
          const m = /time=(\d+):(\d+):(\d+\.\d+)/.exec(t);
          if (m && s.duration) {
            s.progress = Math.min(0.99, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / s.duration);
            emit(src);
          }
        });
        p.on('error', (e) => resolve({ ok: false, err: e.message }));
        p.on('close', (code) => resolve({ ok: code === 0, err, killed: p.killed }));
      });
    let r = await run(useNvenc);
    if (!r.ok && useNvenc && !r.killed) r = await run(false); // NVENC listed but not usable (no driver): CPU
    running = null;
    if (r.ok && fs.existsSync(part)) {
      fs.renameSync(part, out);
      Object.assign(s, { status: 'ready', progress: 1, proxy: out });
    } else {
      fs.rmSync(part, { force: true });
      Object.assign(s, { status: r.killed ? 'cancelled' : 'failed', error: r.killed ? null : String(r.err).trim().split('\n').pop()?.slice(0, 200) });
    }
    emit(src);
    pump();
  }

  /** Stops the running proxy and empties the queue. */
  function cancel() {
    for (const src of queue.splice(0)) {
      const s = state.get(src);
      if (s) s.status = 'cancelled';
    }
    running?.p.kill();
  }

  /** Deletes the proxies of these files (all when none given). Returns bytes freed. */
  function remove(paths = null) {
    let freed = 0;
    const files = paths ? paths.map((p) => existing(p)).filter(Boolean) : fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => path.join(dir, f)) : [];
    for (const f of files) {
      try {
        freed += fs.statSync(f).size;
        fs.rmSync(f, { force: true });
      } catch {
        /* in use: left */
      }
    }
    for (const [src, s] of state) if (!paths || paths.includes(src)) if (s.status === 'ready') state.delete(src);
    return freed;
  }

  function size() {
    try {
      return fs.readdirSync(dir).reduce((a, f) => a + fs.statSync(path.join(dir, f)).size, 0);
    } catch {
      return 0;
    }
  }

  const status = () => Object.fromEntries([...state].map(([k, v]) => [k, { status: v.status, progress: v.progress, proxy: v.proxy, error: v.error ?? null }]));

  return { make, cancel, remove, size, status, existing, busy: () => Boolean(running) || queue.length > 0 };
}

module.exports = { createProxies, proxyArgs, proxyKey, needsProxy, MAX_H };
