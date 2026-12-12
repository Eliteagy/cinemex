// Speech mistakes, cut review and sync check.
// Mistake finder ported from Herk Edit Kit (MIT, Copyright (c) 2026 Nate Herk,
// .claude/skills/cut-mistakes/scripts/find-cut-candidates.mjs), changed for Portuguese:
// accents are kept in tokens, Portuguese stop words, filler words, and emphatic repeats
// ("não, não", "muito muito") are only proposed for review, never cut by default.
// Cut review and sync check follow the kit's build-edl-review.mjs and validate-beat-sync.mjs.
//
// Everything here works in timeline seconds on plain project objects (no store, no DOM).

const r3 = (n) => Math.round(n * 1000) / 1000;
const clipEnd = (c) => c.start + (c.out - c.in) / (c.speed || 1);

/** Lower case, accents kept, punctuation stripped at both ends ("Não," -> "não"). */
export function token(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/^[^\p{L}\p{N}$%]+|[^\p{L}\p{N}$%]+$/gu, '');
}

function display(words) {
  return words
    .map((w) => w.w)
    .join(' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Repeats that are usually on purpose: proposed for review, never cut by default. */
const EMPHASIS = new Set(
  'não nao nunca sempre muito mesmo sim nada tudo bem já ja mais super never very no yes really so'.split(' '),
);
/** Hesitation sounds Whisper sometimes writes out ("um" is NOT here: in Portuguese it is the article). */
const FILLERS = new Set('ãh ãhn ahn hum humm hmm hm ehm uh uhm erm mm'.split(' '));
/** Sounds that are hesitation or a real interjection ("ah, mas…"): review only. */
const MAYBE_FILLERS = new Set('ah eh éh'.split(' '));
/** Retakes cutting more than this many seconds are proposed for review, not cut by default. */
const LONG_CUT = 15;
const STOP = new Set(
  (
    'a o as os um uma uns umas e é de da do das dos em no na nos nas que se por para pra com como mas ou ao aos à às ' +
    'eu tu ele ela nós vós eles elas me te lhe isto isso aquilo este esta esse essa foi ser ter tem está estou então ' +
    'tipo pronto assim aqui ali lá the an and are as at be but by for from if in is it of on or so that this to was we ' +
    'with you your they their there what when where why how like'
  ).split(' '),
);

function signature(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s$%]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP.has(t))
    .slice(0, 18);
}

export function jaccard(a, b) {
  const as = new Set(a);
  const bs = new Set(b);
  let overlap = 0;
  for (const x of as) if (bs.has(x)) overlap++;
  return overlap / Math.max(1, new Set([...as, ...bs]).size);
}

/** Speech segments: split at pauses over 0.85 s, at a sentence end after 7.5 s, or at 16 s. */
export function segmentWords(words) {
  const segs = [];
  if (!words.length) return segs;
  let from = 0;
  const push = (a, b) => segs.push({ id: segs.length + 1, a, b, start: words[a].s, end: words[b].e, text: display(words.slice(a, b + 1)) });
  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1];
    const gap = words[i].s - prev.e;
    const elapsed = words[i].e - words[from].s;
    if (gap > 0.85 || (/[.!?]$/.test(prev.w ?? '') && elapsed >= 7.5) || elapsed >= 16) {
      push(from, i - 1);
      from = i;
    }
  }
  push(from, words.length - 1);
  return segs;
}

/**
 * Mistake candidates in a word list [{ w, s, e }] (timeline seconds, in order).
 * Types: stutter, filler, retake, false_start. recommend is 'cut' or 'review'; nothing is applied here.
 */
export function findMistakes(input) {
  const words = (input ?? [])
    .filter((w) => w && Number.isFinite(+w.s) && Number.isFinite(+w.e) && String(w.w ?? '').trim())
    .map((w) => ({ w: String(w.w).trim(), s: +w.s, e: +w.e, t: token(w.w) }));
  const out = [];
  const ctx = (i, before = 6, after = 6) => display(words.slice(Math.max(0, i - before), Math.min(words.length, i + after)));

  // 1) stutters and immediate repeats: cut the first, keep the second
  for (let i = 1; i < words.length; i++) {
    const a = words[i - 1];
    const b = words[i];
    if (!b.t || a.t !== b.t || b.s - a.e >= 0.5) continue;
    const emphatic = EMPHASIS.has(b.t) || /[,!]$/.test(a.w);
    out.push({
      type: 'stutter',
      confidence: emphatic ? 'low' : 'high',
      recommend: emphatic ? 'review' : 'cut',
      cut: { start: r3(a.s), end: r3(b.s) },
      removes: a.w,
      keeps: b.w,
      context: ctx(i),
      note: emphatic ? `"${b.t}" repetido (pode ser ênfase)` : `"${b.t}" repetido`,
    });
  }

  // 2) hesitation sounds (ãh, hum): cut the word only
  for (let i = 0; i < words.length; i++) {
    const sure = FILLERS.has(words[i].t);
    if (!sure && !MAYBE_FILLERS.has(words[i].t)) continue;
    const next = words[i + 1];
    out.push({
      type: 'filler',
      confidence: sure ? 'high' : 'low',
      recommend: sure ? 'cut' : 'review',
      cut: { start: r3(words[i].s), end: r3(next ? Math.min(next.s, words[i].e + 0.15) : words[i].e) },
      removes: words[i].w,
      keeps: '',
      context: ctx(i),
      note: sure ? 'som de hesitação' : 'hesitação ou interjeição',
    });
  }

  // 3) retakes and false starts: a later segment says the same thing, keep the later take
  const segs = segmentWords(words);
  const sigs = segs.map((s) => signature(s.text));
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < Math.min(segs.length, i + 9); j++) {
      if (segs[j].start - segs[i].end > 75) break;
      const score = jaccard(sigs[i], sigs[j]);
      const sameOpening = sigs[i].slice(0, 4).filter((t, k) => t === sigs[j][k]).length >= 2;
      if (!(score >= 0.34 || (score >= 0.24 && sameOpening))) continue;
      const firstLen = segs[i].end - segs[i].start;
      const falseStart = sameOpening && firstLen < 6 && segs[j].start - segs[i].end < 12;
      const long = segs[j].start - segs[i].start > LONG_CUT;
      out.push({
        type: falseStart ? 'false_start' : 'retake',
        confidence: score >= 0.45 ? 'high' : score >= 0.34 ? 'medium' : 'low',
        recommend: score >= 0.34 && !long ? 'cut' : 'review',
        score: r3(score),
        cut: { start: r3(segs[i].start), end: r3(segs[j].start) },
        removes: segs[i].text,
        keeps: segs[j].text,
        context: '',
        keepsAt: r3(segs[j].start),
        keepsEnd: r3(segs[j].end),
        note: `frase ${segs[i].id} ≈ frase ${segs[j].id} (${Math.round(score * 100)} %${sameOpening ? ', mesmo início' : ''}${long ? ', corte longo: confirma' : ''})`,
      });
      break; // the nearest retake of this segment is enough
    }
  }

  out.sort((a, b) => a.cut.start - b.cut.start || b.cut.end - a.cut.end);
  const list = out.map((c, i) => ({ id: `m${String(i + 1).padStart(3, '0')}`, ...c }));
  // A cut that eats the take another retake keeps would lose the good take: review only.
  const takes = list.filter((c) => c.keepsAt !== undefined);
  for (const c of list) {
    if (c.recommend !== 'cut') continue;
    const clash = takes.find((k) => k !== c && k.recommend === 'cut' && c.cut.start < k.keepsEnd && c.cut.end > k.keepsAt);
    if (clash) {
      c.recommend = 'review';
      c.note += ` · corta o take que ${clash.id} guarda`;
    }
  }
  for (const c of list) {
    delete c.keepsAt;
    delete c.keepsEnd;
  }
  return list;
}

/** Join overlapping or touching ranges (drops empty ones), in time order. */
export function mergeCuts(cuts) {
  const list = (cuts ?? [])
    .map((c) => ({ start: +c.start, end: +c.end }))
    .filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end - c.start > 0.01)
    .sort((a, b) => a.start - b.start);
  const out = [];
  for (const c of list) {
    const last = out[out.length - 1];
    if (last && c.start <= last.end + 0.01) last.end = Math.max(last.end, c.end);
    else out.push({ ...c });
  }
  return out.map((c) => ({ start: r3(c.start), end: r3(c.end) }));
}

/** Total seconds the approved cuts take out. */
export function cutSeconds(cuts) {
  return r3(mergeCuts(cuts).reduce((s, c) => s + c.end - c.start, 0));
}

/**
 * Apply cuts with a ripple delete (last first, so earlier times stay valid).
 * rippleDelete(p, from, to) is ED.rippleDeleteRange with the store's split. Returns seconds removed.
 */
export function applyCuts(p, cuts, rippleDelete) {
  let removed = 0;
  for (const c of mergeCuts(cuts).reverse()) removed += rippleDelete(p, c.start, c.end);
  return r3(removed);
}

/** The main picture track: the first visible video track with media clips. */
export function mainTrack(p) {
  return (p.tracks ?? []).find((t) => t.kind === 'video' && !t.hidden && t.clips.some((c) => c.mediaId)) ?? null;
}

/**
 * Every cut on the main track: time, what was skipped in the source (same file),
 * and the words just before and after, for review before export.
 */
export function reviewCuts(p, words = []) {
  const t = mainTrack(p);
  if (!t) return [];
  const clips = t.clips.filter((c) => c.mediaId).sort((a, b) => a.start - b.start);
  const out = [];
  for (let i = 1; i < clips.length; i++) {
    const a = clips[i - 1];
    const b = clips[i];
    const at = r3(b.start);
    const gap = r3(b.start - clipEnd(a));
    const same = a.mediaId === b.mediaId;
    const skipped = same ? r3(b.in - a.out) : null;
    const before = words.filter((w) => w.e <= at + 0.05).slice(-6);
    const after = words.filter((w) => w.s >= at - 0.05).slice(0, 6);
    out.push({
      n: out.length + 1,
      at,
      from: a.id,
      to: b.id,
      kind: !same ? 'troca de plano' : skipped > 0.01 ? 'corte' : skipped < -0.01 ? 'repete' : 'contínuo',
      skipped,
      gap: Math.abs(gap) > 0.01 ? gap : 0,
      before: display(before),
      after: display(after),
    });
  }
  return out;
}

const fmt = (s) => {
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(2).padStart(5, '0')}`;
};

/** Markdown of the cut review (saved next to the project or the export). */
export function cutsMarkdown(list, title = 'Revisão de cortes') {
  const lines = [`# ${title}`, '', `${list.length} cortes na pista principal.`, ''];
  for (const c of list) {
    const what = c.kind === 'corte' ? `${c.kind}, ${c.skipped.toFixed(2)} s tirados` : c.kind;
    lines.push(`## ${c.n} · ${fmt(c.at)} · ${what}${c.gap ? ` · buraco de ${c.gap.toFixed(2)} s` : ''}`);
    lines.push('', `- antes: …${c.before || '(sem fala)'}`, `- depois: ${c.after || '(sem fala)'}…`, '');
  }
  return lines.join('\n');
}

/** Graphic clips that should land on a spoken word: motion, graphics and own (not auto) text. */
function graphicClips(p) {
  const out = [];
  for (const t of p.tracks ?? []) {
    if (t.kind !== 'video' || t.hidden) continue;
    for (const c of t.clips) if (c.motion || c.graphic || (c.text && !c.auto)) out.push(c);
  }
  return out;
}

export const SYNC = { leadMin: -0.2, leadMax: 1.8, lead: 0.5, beatTolerance: 0.08 };

/**
 * Sync check.
 * - Graphics: the anchor word (clip.anchor, or the first word of its text heard within 3 s)
 *   must start between 0.2 s after and 1.8 s before the graphic. Fix: start 0.5 s before the word.
 * - Cuts: each cut on the main track should sit within 0.08 s of a beat marker (only when there are beats).
 */
export function checkSync(p, words = []) {
  const graphics = [];
  for (const c of graphicClips(p)) {
    let anchor = c.anchor ? token(c.anchor) : '';
    let guessed = false;
    if (!anchor && c.text) {
      const first = signature(c.text)[0];
      if (first) {
        anchor = first;
        guessed = true;
      }
    }
    if (!anchor) continue;
    const near = words
      .filter((w) => token(w.w) === anchor && Math.abs(w.s - c.start) <= (guessed ? 3 : 30))
      .sort((a, b) => Math.abs(a.s - c.start) - Math.abs(b.s - c.start))[0];
    if (!near) {
      if (!guessed) graphics.push({ id: c.id, anchor, guessed, ok: false, lead: null, why: `"${anchor}" não é dito perto deste grafismo`, fix: null });
      continue;
    }
    const lead = r3(near.s - c.start);
    const ok = lead >= SYNC.leadMin && lead <= SYNC.leadMax;
    graphics.push({
      id: c.id,
      anchor,
      guessed,
      word: r3(near.s),
      lead,
      ok,
      why: ok ? '' : lead < SYNC.leadMin ? `entra ${(-lead).toFixed(2)} s depois da palavra` : `entra ${lead.toFixed(2)} s antes da palavra`,
      fix: ok ? null : r3(Math.max(0, near.s - SYNC.lead)),
    });
  }
  const beats = (p.markers ?? []).filter((m) => m.beat).map((m) => m.t).sort((a, b) => a - b);
  const cuts = [];
  if (beats.length) {
    for (const c of reviewCuts(p, [])) {
      const nearest = beats.reduce((best, b) => (Math.abs(b - c.at) < Math.abs(best - c.at) ? b : best), beats[0]);
      const off = r3(c.at - nearest);
      cuts.push({ at: c.at, beat: r3(nearest), off, ok: Math.abs(off) <= SYNC.beatTolerance });
    }
  }
  return {
    graphics,
    cuts,
    beats: beats.length,
    problems: graphics.filter((g) => !g.ok).length + cuts.filter((c) => !c.ok).length,
  };
}
