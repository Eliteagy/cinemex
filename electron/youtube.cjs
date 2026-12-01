// "YouTube" tab of the Cut page (idea from PeakCut, MIT): a link -> the video on this PC with yt-dlp
// -> (renderer) transcript, best moments, one 9:16 short per moment. Only links of known video sites;
// yt-dlp runs without a shell, with the arguments as a list.
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { FFMPEG, PYTHON } = require('./bin.cjs');

const HOSTS = /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be|twitch\.tv|kick\.com|vimeo\.com|instagram\.com|tiktok\.com)$/i;

/** A clean https link of a supported site, or an error the Gui can read. */
function cleanUrl(raw) {
  let u;
  try {
    u = new URL(String(raw || '').trim());
  } catch {
    throw new Error('Link inválido. Cola o link completo do YouTube (https://…).');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Só links http(s).');
  if (!HOSTS.test(u.hostname)) throw new Error('Só links do YouTube, Twitch, Kick, Vimeo, Instagram ou TikTok.');
  u.protocol = 'https:';
  return u.toString();
}

/** yt-dlp as a program, or as a Python module when only the module is installed. */
function ytdlp() {
  const exe = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    const f = path.join(dir, exe);
    if (dir && fs.existsSync(f)) return { cmd: f, pre: [] };
  }
  return { cmd: PYTHON, pre: ['-m', 'yt_dlp'] };
}

/** Full path of a program on PATH (yt-dlp takes --ffmpeg-location as a path, not a command name). */
function onPath(name) {
  if (path.isAbsolute(name)) return fs.existsSync(name) ? name : null;
  const exts = process.platform === 'win32' ? ['.exe', ''] : [''];
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) for (const x of exts) {
    const f = path.join(dir, name + x);
    if (dir && fs.existsSync(f)) return f;
  }
  return null;
}

const safeName = (s) => String(s || 'video').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'video';

/**
 * Downloads one video (H.264 up to 1080p, merged to MP4) into outDir.
 * Resolves with { file, title, duration }.
 */
function download(raw, outDir, { onProgress, signal } = {}) {
  const url = cleanUrl(raw);
  fs.mkdirSync(outDir, { recursive: true });
  const { cmd, pre } = ytdlp();
  const args = [
    ...pre,
    '--no-playlist',
    '--newline',
    '--no-mtime',
    '--js-runtimes', 'node',
    ...(onPath(FFMPEG) ? ['--ffmpeg-location', onPath(FFMPEG)] : []),
    '-f', 'bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/bv*[height<=1080]+ba/b',
    '--merge-output-format', 'mp4',
    '--restrict-filenames',
    '-o', path.join(outDir, '%(title).80s [%(id)s].%(ext)s'),
    '--print', 'after_move:filepath',
    '--print', 'before_dl:%(title)s|%(duration)s',
    url,
  ];
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    let file = '';
    let title = '';
    let duration = 0;
    let err = '';
    let buf = '';
    const abort = () => p.kill();
    signal?.addEventListener('abort', abort);
    p.stdout.on('data', (d) => {
      buf += String(d);
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        const m = line.match(/\[download\]\s+([\d.]+)%/);
        if (m) onProgress?.({ stage: 'download', progress: Number(m[1]) / 100 });
        else if (/\.(mp4|mkv|webm)$/i.test(line) && fs.existsSync(line)) file = line;
        else if (line.includes('|') && !line.startsWith('[')) {
          const k = line.lastIndexOf('|');
          title = line.slice(0, k);
          duration = Number(line.slice(k + 1)) || 0;
          onProgress?.({ stage: 'download', progress: 0, title });
        }
      }
    });
    p.stderr.on('data', (d) => (err = (err + String(d)).slice(-2000)));
    p.on('error', (e) => reject(e.code === 'ENOENT' ? new Error('O yt-dlp não está instalado (pip install yt-dlp).') : e));
    p.on('close', (code) => {
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) return reject(new Error('Cancelado'));
      if (code !== 0 || !file) return reject(new Error(`Não consegui baixar: ${err.trim().split('\n').filter((l) => /ERROR/.test(l)).pop() || err.trim().split('\n').pop() || `yt-dlp saiu com ${code}`}`));
      resolve({ file, title: title || path.basename(file, path.extname(file)), duration });
    });
  });
}

/** Version of yt-dlp (to show in the tab), or null. */
function version() {
  const { cmd, pre } = ytdlp();
  return new Promise((res) => execFile(cmd, [...pre, '--version'], { windowsHide: true, timeout: 20_000 }, (e, out) => res(e ? null : String(out).trim())));
}

module.exports = { cleanUrl, download, version, safeName };
