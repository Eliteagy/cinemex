// Notes of a video (idea from VidNotes, via canivibecodeit.com/vidnotes): the transcript as sentences
// you can search and click, a summary (5 points, key points, chapters) and exports (MD, TXT, SRT, JSON).
// Pure functions shared by the UI, the MCP handler and the tests. The model call lives elsewhere.
import { sentences, hms, parseChapters } from './aivideo.js';

const LANG = 'português europeu (de Portugal)';

/** Source time -> timeline time for one clip ({start, in, out, speed}); null when the moment was cut out. */
export function sourceToTimeline(clip, t) {
  if (!clip || t < clip.in - 0.05 || t > clip.out + 0.05) return null;
  return clip.start + (Math.max(clip.in, t) - clip.in) / (clip.speed || 1);
}

/** Timeline time of a source moment among the clips of that media (first piece that holds it). */
export function timelineTime(clips, t) {
  for (const c of [...(clips || [])].sort((a, b) => a.start - b.start)) {
    const x = sourceToTimeline(c, t);
    if (x != null) return x;
  }
  return null;
}

const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** A sentence whose start is outside every clip but whose rest is on the timeline: where that rest begins. */
const cutStart = (clips, s) => {
  const c = clips.filter((x) => s.s < x.in && s.e > x.in + 0.1).sort((a, b) => a.start - b.start)[0];
  return c ? c.start : null;
};

/** Sentences of a transcript, each with `at` (timeline time or null) and `hit` (matches the query). */
export function noteLines(words, { clips = null, query = '' } = {}) {
  const q = fold(query).trim();
  return sentences(words).map((s, i) => ({
    i,
    text: s.text,
    s: s.s,
    e: s.e,
    at: clips ? timelineTime(clips, s.s) ?? cutStart(clips, s) : s.s,
    hit: !!q && fold(s.text).includes(q),
  }));
}

/** Prompt for the summary: 5-point summary, key points and chapters (JSON). */
export function notesPrompt(lines, { language = LANG } = {}) {
  return `# Notas do vídeo

A partir da transcrição com tempos, devolve:
1. "summary": resumo em exatamente 5 pontos curtos (máx. 20 palavras cada).
2. "keyPoints": até 8 ideias, factos, números ou frases fortes ditos no vídeo (máx. 14 palavras cada). Só o que foi mesmo dito.
3. "chapters": capítulos nas mudanças naturais de assunto. O primeiro começa em 00:00:00. Para cada um: "start" (HH:MM:SS), "title" curto, "summary" (máx. 40 palavras) e "points" ([] se não houver).
Escreve tudo em ${language}.
Responde APENAS com JSON: {"summary":["..."],"keyPoints":["..."],"chapters":[{"start":"00:00:00","title":"...","summary":"...","points":[]}]}

Transcrição:
${lines}
`;
}

const strList = (v, n, len) =>
  (Array.isArray(v) ? v : [])
    .map((x) => String(x ?? '').trim())
    .filter(Boolean)
    .map((x) => x.slice(0, len))
    .slice(0, n);

/** Model JSON -> notes ({summary[], keyPoints[], chapters[], at}). */
export function parseNotes(json, duration = Infinity) {
  return {
    summary: strList(json?.summary, 5, 240),
    keyPoints: strList(json?.keyPoints, 8, 240),
    chapters: parseChapters({ chapters: json?.chapters }, duration).chapters,
    at: Date.now(),
  };
}

const srtTime = (t) => {
  const ms = Math.max(0, Math.round((Number(t) || 0) * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};

export const NOTE_FORMATS = ['md', 'txt', 'srt', 'json'];

/** Transcript (+ notes) as a file's text. Times are source times (the video file's own). */
export function transcriptExport(words, notes, fmt, { title = 'Vídeo', source = '' } = {}) {
  const lines = sentences(words);
  if (fmt === 'srt') return lines.map((l, i) => `${i + 1}\n${srtTime(l.s)} --> ${srtTime(l.e)}\n${l.text}\n`).join('\n');
  if (fmt === 'txt') return lines.map((l) => `[${hms(l.s)}] ${l.text}`).join('\n') + '\n';
  if (fmt === 'json')
    return JSON.stringify({ title, source, summary: notes?.summary ?? [], keyPoints: notes?.keyPoints ?? [], chapters: notes?.chapters ?? [], sentences: lines.map(({ text, s, e }) => ({ text, s, e })), words: words ?? [] }, null, 1);
  if (fmt !== 'md') throw new Error(`Formato desconhecido: ${fmt}`);
  const out = [`# ${title}`, ''];
  if (source) out.push(`Fonte: ${source}`, '');
  if (notes?.summary?.length) out.push('## Resumo', '', ...notes.summary.map((x) => `- ${x}`), '');
  if (notes?.keyPoints?.length) out.push('## Pontos-chave', '', ...notes.keyPoints.map((x) => `- ${x}`), '');
  if (notes?.chapters?.length) {
    out.push('## Capítulos', '');
    for (const c of notes.chapters) out.push(`### ${hms(c.start)} ${c.title}`, '', c.summary, ...(c.points?.length ? ['', ...c.points.map((p) => `- ${p}`)] : []), '');
  }
  out.push('## Transcrição', '', ...lines.map((l) => `**${hms(l.s)}** ${l.text}  `), '');
  return out.join('\n');
}
