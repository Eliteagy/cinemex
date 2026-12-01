// "Biblioteca" page (idea from canivibecodeit.com/netflix, the personal media server version): the
// videos the Gui made with Cinemex (exports, shorts, AI videos) and his projects, as posters to
// watch again, with "continue watching". Everything local: a JSON file in userData, thumbnails made
// once with ffmpeg and kept in userData/thumbs, folders scanned for videos exported before this
// existed. No accounts, no metadata services, no transcoding.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;
const MAX_ITEMS = 2000;
const keyOf = (p) => path.resolve(p).toLowerCase();
const idOf = (p) => crypto.createHash('sha1').update(keyOf(p)).digest('hex').slice(0, 16);

/** Files under dir (depth levels), newest first; missing dir = []. */
function listFiles(dir, re, depth = 2) {
  const out = [];
  const walk = (d, left) => {
    let ents;
    try {
      ents = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) {
        if (left > 0 && !/^(\.|node_modules$)/.test(e.name)) walk(f, left - 1);
      } else if (re.test(e.name)) out.push(f);
    }
  };
  walk(dir, depth);
  return out;
}

/**
 * @param {{ file: string, thumbDir: string, folders?: {dir: string, kind: string, depth?: number}[],
 *   probe?: (f: string) => Promise<{duration:number,width:number,height:number}>,
 *   frame?: (f: string, duration: number) => Promise<string|null> }} o
 *   frame returns a JPEG data URL (media.cjs thumbnail).
 */
function createLibrary({ file, thumbDir, folders = [], probe = null, frame = null }) {
  const read = () => {
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      return { items: j.items && typeof j.items === 'object' ? j.items : {}, progress: j.progress && typeof j.progress === 'object' ? j.progress : {}, hidden: Array.isArray(j.hidden) ? j.hidden : [] };
    } catch {
      return { items: {}, progress: {}, hidden: [] };
    }
  };
  let db = read();
  const save = () => {
    const keys = Object.keys(db.items);
    if (keys.length > MAX_ITEMS) for (const k of keys.sort((a, b) => db.items[a].at - db.items[b].at).slice(0, keys.length - MAX_ITEMS)) delete db.items[k];
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(db), 'utf8');
  };

  /** Records a made video or a project (kind: export, short, ia, project). */
  function add(p, kind, extra = {}) {
    if (typeof p !== 'string' || !p) return null;
    const k = keyOf(p);
    db.hidden = db.hidden.filter((h) => h !== k);
    const prev = db.items[k];
    db.items[k] = { ...prev, ...extra, id: idOf(p), path: path.resolve(p), kind: prev?.kind === 'project' ? 'project' : kind || prev?.kind || 'export', name: extra.name || path.basename(p).replace(/\.[^.]+$/, ''), at: Date.now() };
    save();
    return db.items[k];
  }

  /** Videos in the scanned folders that are not in the list yet (kept with the file's own date). */
  function scan() {
    let changed = false;
    for (const f of folders)
      for (const p of listFiles(f.dir, VIDEO, f.depth ?? 2)) {
        const k = keyOf(p);
        if (db.items[k] || db.hidden.includes(k)) continue;
        let at = Date.now();
        try {
          at = fs.statSync(p).mtimeMs;
        } catch {
          continue;
        }
        db.items[k] = { id: idOf(p), path: path.resolve(p), kind: f.kind, name: path.basename(p).replace(/\.[^.]+$/, ''), at };
        changed = true;
      }
    if (changed) save();
  }

  /** All items whose file still exists, newest first, with progress and cached thumbnail path. */
  function list() {
    scan();
    let gone = false;
    const out = [];
    for (const [k, it] of Object.entries(db.items)) {
      if (!fs.existsSync(it.path)) {
        delete db.items[k];
        delete db.progress[k];
        gone = true;
        continue;
      }
      const thumb = path.join(thumbDir, `lib-${it.id}.jpg`);
      out.push({ ...it, progress: db.progress[k] ?? 0, thumb: fs.existsSync(thumb) ? thumb : null });
    }
    if (gone) save();
    return out.sort((a, b) => b.at - a.at);
  }

  /** Thumbnail (and duration/size) of one video, made once. Returns the thumb path or null. */
  async function thumb(p) {
    const k = keyOf(p);
    const it = db.items[k];
    if (!it || it.kind === 'project') return null;
    const f = path.join(thumbDir, `lib-${it.id}.jpg`);
    if (fs.existsSync(f)) return f;
    if (!it.duration && probe) {
      try {
        const m = await probe(it.path);
        Object.assign(it, { duration: m.duration || 0, width: m.width || 0, height: m.height || 0 });
        save();
      } catch {
        /* unreadable file: no poster */
      }
    }
    if (!frame) return null;
    const url = await frame(it.path, it.duration || 0).catch(() => null);
    const m = /^data:image\/jpeg;base64,(.+)$/.exec(String(url || ''));
    if (!m) return null;
    fs.mkdirSync(thumbDir, { recursive: true });
    fs.writeFileSync(f, Buffer.from(m[1], 'base64'));
    return f;
  }

  /** Where the Gui stopped watching (seconds); near the end counts as watched (0). */
  function progress(p, seconds, duration = 0) {
    const k = keyOf(p);
    if (!db.items[k]) return;
    const s = Math.max(0, Number(seconds) || 0);
    if (s < 3 || (duration && s > duration - 3)) delete db.progress[k];
    else db.progress[k] = Math.round(s * 10) / 10;
    save();
  }

  /** Takes an item off the list (the file stays; a scan does not bring it back). */
  function forget(p) {
    const k = keyOf(p);
    delete db.items[k];
    delete db.progress[k];
    if (!db.hidden.includes(k)) db.hidden.push(k);
    save();
  }

  const has = (p) => Boolean(db.items[keyOf(p)]);

  return { add, list, thumb, progress, forget, has, scan, reload: () => (db = read()) };
}

module.exports = { createLibrary, listFiles };
