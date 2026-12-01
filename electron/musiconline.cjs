// Online music for the Música library: Openverse (api.openverse.org, the Creative Commons search,
// tracks from Jamendo, Freesound, ccMixter…). Only licences that allow commercial use AND editing
// are asked for and kept: CC0, Public Domain Mark, CC BY, CC BY-SA. ND is out (cutting and ducking a
// track is an adaptation), NC is out (the Gui's videos are commercial).
//
// A downloaded track goes to <folder>/Online/<mood>/ and its attribution to <folder>/Online/creditos.json
// (keyed by the path relative to <folder>), so music.cjs lists it with its credit and Deliver can
// print the credits the CC BY licences ask for.
const fs = require('node:fs');
const path = require('node:path');
const { moodOf } = require('./music.cjs');

const API = 'https://api.openverse.org/v1/audio/';
const LICENSES = ['cc0', 'pdm', 'by', 'by-sa'];
const MAX_BYTES = 40 * 1024 * 1024;
const UA = 'Cinemex/1.0 (desktop video editor)';
/** Words added to the search per mood, so "Calma" without a query still finds calm music. */
const MOOD_QUERY = { calma: 'calm piano ambient', media: 'upbeat corporate pop', forte: 'epic cinematic energetic' };
/** Starter pack: searches per mood (the first tracks of each that fit are downloaded). */
const STARTER = {
  calma: ['piano ambient', 'lofi chill', 'acoustic calm'],
  media: ['corporate upbeat', 'pop groove', 'inspiring motivational'],
  forte: ['epic cinematic', 'trap beat', 'energetic rock'],
};

/** Openverse result -> the track the UI shows; null when its licence or file is not usable. */
function toTrack(r, mood = null) {
  if (!r || typeof r.id !== 'string' || !LICENSES.includes(String(r.license))) return null;
  if (typeof r.url !== 'string' || !/^https:\/\//i.test(r.url)) return null;
  const tags = Array.isArray(r.tags) ? r.tags.map((t) => String(t?.name ?? '')).filter(Boolean) : [];
  const title = String(r.title || 'Sem título').trim();
  const creator = String(r.creator || '').trim();
  const lic = `CC ${String(r.license).toUpperCase()}${r.license_version ? ` ${r.license_version}` : ''}`.replace('CC CC0', 'CC0').replace('CC PDM', 'Domínio público');
  return {
    id: r.id,
    title,
    creator,
    license: String(r.license),
    licenseLabel: lic,
    licenseUrl: String(r.license_url || ''),
    page: String(r.foreign_landing_url || ''),
    source: String(r.source || r.provider || ''),
    url: r.url,
    ext: /^(mp3|ogg|wav|flac|m4a)$/i.test(String(r.filetype || '')) ? String(r.filetype).toLowerCase() : (r.url.match(/\.(mp3|ogg|wav|flac|m4a)(?:\?|$)/i)?.[1] ?? 'mp3').toLowerCase(),
    duration: Number(r.duration) > 0 ? Number(r.duration) / 1000 : 0,
    mood: mood || moodOf(`${title} ${tags.join(' ')}`),
    tags,
    /** Attribution line (CC BY asks for title, author, licence and source). */
    credit: needsCredit(r.license) ? `"${title}"${creator ? ` por ${creator}` : ''} (${lic}${r.foreign_landing_url ? `, ${r.foreign_landing_url}` : ''})` : '',
  };
}

const needsCredit = (license) => license === 'by' || license === 'by-sa';

/** Safe file name from a title (Windows-safe, short). */
function fileName(t) {
  const base = `${t.title}${t.creator ? ` - ${t.creator}` : ''}`
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90)
    .replace(/[. ]+$/, '');
  return `${base || t.id}.${t.ext}`;
}

function createMusicOnline({ folder, fetchFn = fetch }) {
  const online = path.join(folder, 'Online');
  const creditsFile = path.join(online, 'creditos.json');
  const readCredits = () => {
    try {
      return JSON.parse(fs.readFileSync(creditsFile, 'utf8'));
    } catch {
      return {};
    }
  };
  /** Tracks seen in searches (id -> track), so download(id) needs no second request. */
  const seen = new Map();

  async function search(q = '', { mood = null, page = 1, pageSize = 20 } = {}) {
    const words = [String(q || '').trim(), mood && MOOD_QUERY[mood] && !String(q || '').trim() ? MOOD_QUERY[mood] : ''].filter(Boolean).join(' ') || 'background music';
    const u = new URL(API);
    u.searchParams.set('q', words);
    u.searchParams.set('category', 'music');
    u.searchParams.set('license', LICENSES.join(','));
    u.searchParams.set('page', String(Math.max(1, Math.min(20, page | 0 || 1))));
    // Anonymous Openverse requests: page_size above 20 answers 401.
    u.searchParams.set('page_size', String(Math.max(1, Math.min(20, pageSize | 0 || 20))));
    let r;
    try {
      r = await fetchFn(u, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    } catch (e) {
      throw new Error(`Openverse não respondeu (${e.name === 'TimeoutError' ? 'tempo esgotado' : e.message}). A tua biblioteca local continua a funcionar.`);
    }
    if (!r.ok) throw new Error(`Openverse respondeu ${r.status}. Tenta daqui a pouco.`);
    const data = await r.json();
    const out = [];
    for (const x of Array.isArray(data?.results) ? data.results : []) {
      const t = toTrack(x, mood && MOOD_QUERY[mood] ? mood : null);
      if (!t) continue;
      seen.set(t.id, t);
      out.push(t);
    }
    return { total: Number(data?.result_count) || out.length, tracks: out };
  }

  /** Download one track found by search() into Online/<mood>/; returns its path (the same path when already there). */
  async function download(id, { mood = null, onStatus = () => {} } = {}) {
    const t = seen.get(String(id));
    if (!t) throw new Error('Faixa desconhecida: procura outra vez e escolhe-a da lista.');
    const m = ['calma', 'media', 'forte'].includes(mood) ? mood : t.mood || 'media';
    const dir = path.join(online, m);
    const file = path.join(dir, fileName(t));
    const credits = readCredits();
    const rel = path.relative(folder, file).split(path.sep).join('/');
    if (!fs.existsSync(file)) {
      onStatus(`A descarregar "${t.title}"…`);
      const r = await fetchFn(t.url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(120_000) });
      if (!r.ok) throw new Error(`Não consegui descarregar "${t.title}" (${r.status}).`);
      const len = Number(r.headers?.get?.('content-length')) || 0;
      if (len > MAX_BYTES) throw new Error(`"${t.title}" é grande demais (${Math.round(len / 1048576)} MB).`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > MAX_BYTES) throw new Error(`"${t.title}" é grande demais.`);
      if (buf.length < 1024) throw new Error(`"${t.title}" veio vazio.`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, buf);
    }
    credits[rel] = { id: t.id, title: t.title, creator: t.creator, license: t.license, licenseLabel: t.licenseLabel, licenseUrl: t.licenseUrl, page: t.page, source: t.source, credit: t.credit };
    fs.mkdirSync(online, { recursive: true });
    fs.writeFileSync(creditsFile, JSON.stringify(credits, null, 1));
    return { path: file, title: t.title, credit: t.credit, mood: m };
  }

  /** Starter pack: up to `perMood` tracks per mood (under 6 min each), skipping ones already there. */
  async function starter({ perMood = 8, onStatus = () => {} } = {}) {
    const got = [];
    const errors = [];
    for (const [mood, queries] of Object.entries(STARTER)) {
      const picked = [];
      for (const q of queries) {
        if (picked.length >= perMood) break;
        try {
          const { tracks } = await search(q, { mood, pageSize: 20 });
          for (const t of tracks) {
            if (picked.length >= perMood) break;
            if (t.duration && (t.duration < 45 || t.duration > 360)) continue;
            if (picked.some((x) => x.id === t.id || x.title === t.title)) continue;
            picked.push(t);
          }
        } catch (e) {
          errors.push(e.message);
        }
      }
      for (const [i, t] of picked.entries()) {
        onStatus(`Pack inicial: ${mood} ${i + 1}/${picked.length}`);
        try {
          got.push(await download(t.id, { mood }));
        } catch (e) {
          errors.push(e.message);
        }
      }
    }
    return { tracks: got, errors };
  }

  return { search, download, starter, readCredits, folder: online };
}

module.exports = { createMusicOnline, toTrack, fileName, LICENSES, STARTER };
