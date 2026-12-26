// What each MCP tool does in the editor (electron/mcp.cjs lists the tools and their schemas).
import { AUTO_STEPS, asOneStep, applySuggestions, autoColor, autoEdit, cutBreaths, splitScreen, suggestEdits, voiceCommand } from './aiTools';
import type { AutoStep, Pace } from './aiTools';
import { CUT_PACES } from './lib/autoedit.js';
import { EDIT_MODES } from './lib/edit.js';
import type { EditMode } from './lib/edit.js';
import { useEditor } from './store';
import { useTl } from './tlstyle';
import { TL_STYLE_NAMES, isTlStyle } from './lib/tlstyles.js';
import { runRecipe } from './effectRecipes';
import { applyMotion, glueMotion, motionBehindPerson, motionCatalogue, pinMotion, ringAroundPerson, unglueMotion, unpinMotion } from './motionActions';
import { applyShake } from './shakeActions';
import { editorialEdit } from './youtubeActions';
import { templateById } from '../motion/templates';
import { applyEditPack } from './packs';
import { addMusicFile, ensureTranscript, generateVoice, placeAiVideo } from './actions';
import type { AiVideoPlan, VoiceRequest } from './types';
import { noteLines, notesPrompt, parseNotes } from './lib/notes.js';
import { transcriptLines } from './lib/aivideo.js';
import { SFX_CATS, sfxCategory, sfxPack } from './lib/sfxcats.js';
import { useFavs } from './libfavs';
import { useProxies } from './proxies';
import { lyricCaptions, addSfx, applyCaptionModel, applyCaptionModelToAll, polishEdit, reviewCaptions, type PolishOptions, autoCaptions, autoSfx, cutSilences, describeProject, detectBeats, exportVideo, freezeFrame, importCapcut, importPaths, openProject, personMatte, saveProject, sfxLibrary } from './actions';
import { MOTION_PRESETS, TRANSITION_TYPES } from './lib/fx.js';
import type { MotionPreset } from './lib/fx.js';
import { GRAPHIC_KINDS } from './lib/graphics.js';
import type { CaptionModel, EditPack, EffectCategory, EffectProvider, EffectRecipe, Graphic, GraphicKind, TransitionType } from './types';
import { projectDuration } from './lib/project';
import { cropOf, setCrop } from './lib/crop.js';
import { BG_KINDS, FRAME_DEFAULT, GRADIENTS, GRADIENT_IDS, cleanFrame } from './lib/frame.js';
import type { FrameBg } from './types';
import { EASES } from './lib/anim.js';
import { BLEND_MODES, EFFECT_TYPES } from './lib/layerfx.js';
import { LOOKS as DEV_LOOKS, autoTone, autoWhiteBalance, type DevSettings } from './lib/develop.js';
import { sourcePixels } from './engine/glcolor';
import { estimateAirlight } from './lib/detail.js';
import { addWatermark, dubCaptions, sourceMedia, type Corner, aiChapters, checkCaptionTrack, findHotclips, fixCaptionTrack, hotclipState, makeShorts, missingCaptionWords, translateCaptions } from './aiActions';
import type { BlendMode, CaptionAnim, Ease, Effect, KeyProp, LayerMove, Modifier } from './types';
import type { AutoCaptionOptions } from './actions';
import type { CanvasPreset, Hotclip } from './types';
import { LOOKS, PRESETS, STYLES, findClip, parseSrt, toSrt } from './lib/project';
import type { CaptionStyle, FNodeType, Grade, Mask, MaskMode } from './types';
import { ANIMS, MY_STYLE_ID, applyOverride, cleanOverride, validateStyle } from './lib/capstyle.js';
import { cleanLines } from './lib/emphasis.js';
import { addHerkCard, herkCards } from './cardActions';
import { openOm, placeOm, refreshOm, replyOm, startOm } from './openmontageActions';
import type { OmRatio } from './types';
import { approveStage, pipelineStatus, retryStage, reviewDraft, sendBackStage, startPipeline } from './pipelineActions';
import { applySpeechCuts, findSpeechMistakes, reviewTimelineCuts, saveCutReview, syncCheck } from './mistakeActions';
import type { Mistake } from './lib/mistakes.js';

let lastMistakes: Mistake[] = [];

const S = () => useEditor.getState();

/** Only plain numbers, strings and booleans go into node settings. */
function cleanParams(v: unknown): Record<string, number | string | boolean> {
  const out: Record<string, number | string | boolean> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === 'number' || typeof x === 'string' || typeof x === 'boolean') out[k] = x;
  return out;
}
const findClipFusion = (id: string) => findClip(S().project, id)?.clip.fusion;
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const s = (v: unknown) => (typeof v === 'string' ? v : undefined);

export async function handleMcp(name: string, a: Record<string, unknown>): Promise<unknown> {
  S().setStatus(`G1: ${name}`);
  switch (name) {
    case 'get_project':
      return describeProject();
    case 'import_media': {
      const paths = Array.isArray(a.paths) ? a.paths.map(String) : [];
      const r = await importPaths(paths);
      return { imported: r.media.map((m) => ({ id: m.id, name: m.name, kind: m.kind, duration: m.duration })), errors: r.errors };
    }
    case 'add_track': {
      const kind = s(a.kind);
      if (kind !== 'video' && kind !== 'audio' && kind !== 'text') throw new Error('kind: video, audio ou text');
      return { track_id: S().addTrack(kind, s(a.name)) };
    }
    case 'set_tool': {
      const t = s(a.tool);
      if (t !== 'select' && t !== 'trim' && t !== 'blade') throw new Error('tool: select, trim ou blade');
      S().setTool(t);
      return { tool: t };
    }
    case 'mark_in_out': {
      if (a.clear === true) {
        S().setMark('in', null);
        S().setMark('out', null);
      } else {
        if ('in' in a) S().setMark('in', n(a.in) ?? null);
        if ('out' in a) S().setMark('out', n(a.out) ?? null);
      }
      return { in: S().markIn, out: S().markOut };
    }
    case 'edit_to_timeline': {
      const mode = s(a.mode) as EditMode | undefined;
      if (!mode || !EDIT_MODES.includes(mode)) throw new Error(`mode: ${EDIT_MODES.join(', ')}`);
      const id = S().editToTimeline(mode, { mediaId: s(a.media_id), at: n(a.time), trackId: s(a.track) });
      return { clip_id: id };
    }
    case 'trim_edit': {
      const kind = s(a.kind);
      if (kind !== 'ripple' && kind !== 'roll' && kind !== 'slip' && kind !== 'slide') throw new Error('kind: ripple, roll, slip ou slide');
      const edge = s(a.edge) === 'left' ? 'left' : 'right';
      return { moved: S().trimEdit(kind, String(a.clip_id), n(a.delta) ?? 0, edge) };
    }
    case 'ripple_delete_range': {
      if (n(a.from) !== undefined && n(a.to) !== undefined) {
        S().setMark('in', n(a.from)!);
        S().setMark('out', n(a.to)!);
      }
      return { removed: S().rippleDeleteMarked() };
    }
    case 'lock_track': {
      const t = S().project.tracks.find((x) => x.id === String(a.track_id));
      if (!t) throw new Error('Pista não encontrada');
      if (Boolean(t.locked) !== (a.locked === true)) S().toggleTrack(t.id, 'locked');
      return { track_id: t.id, locked: a.locked === true };
    }
    case 'set_flag':
      S().setFlag(String(a.clip_id), s(a.color) || null);
      return { ok: true };
    case 'auto_edit': {
      const steps = Array.isArray(a.steps) ? (a.steps.filter((x) => AUTO_STEPS.some((st) => st.id === x)) as AutoStep[]) : undefined;
      const pace = s(a.pace) && s(a.pace)! in CUT_PACES ? (s(a.pace) as Pace) : undefined;
      return autoEdit({ steps, pace, style: s(a.style) });
    }
    case 'cut_breaths': {
      const pace = s(a.pace) && s(a.pace)! in CUT_PACES ? (s(a.pace) as Pace) : 'normal';
      return cutBreaths(pace, s(a.clip_id));
    }
    case 'auto_color':
      return autoColor(Array.isArray(a.clip_ids) ? a.clip_ids.map(String) : undefined, { wb: a.white_balance !== false });
    case 'ai_zoom_suggest': {
      const list = await suggestEdits(Math.max(1, Math.min(20, n(a.count) ?? 6)));
      if (a.apply === true) return { moments: list, ...(await applySuggestions(list)) };
      return { moments: list };
    }
    case 'split_screen': {
      const layout = s(a.layout) === 'left-right' ? 'left-right' : 'top-bottom';
      return splitScreen(layout, n(a.ratio) ?? 0.5, String(a.clip_a), s(a.clip_b));
    }
    case 'safe_zone': {
      const z = s(a.zone);
      if (z !== 'off' && z !== 'reels' && z !== 'tiktok' && z !== 'shorts') throw new Error('zone: reels, tiktok, shorts ou off');
      S().setSafeZone(z === 'off' ? null : z);
      return { zone: z };
    }
    case 'voice_command':
      return voiceCommand(String(a.text ?? ''));
    case 'remove_track':
      S().removeTrack(String(a.track_id), a.force === true);
      return { ok: true };
    case 'rename_track':
      S().renameTrack(String(a.track_id), String(a.name ?? ''));
      return { ok: true };
    case 'unlink_clip':
      return { unlinked: S().unlinkClip(String(a.clip_id)) };
    case 'add_clip': {
      const tk = s(a.track);
      const track = tk && S().project.tracks.some((t) => t.id === tk) ? tk : tk === 'audio' ? S().project.tracks.find((t) => t.kind === 'audio' && !t.of)?.id : undefined;
      const id = S().addClip(String(a.media_id), { start: n(a.start), in: n(a.in), out: n(a.out), trackId: track });
      // track "audio" (or an audio track id) with a video file: only its sound goes on the timeline.
      const wantAudio = tk === 'audio' || S().project.tracks.find((t) => t.id === tk)?.kind === 'audio';
      const placed = findClip(S().project, id);
      if (wantAudio && placed?.track.kind === 'video') {
        const link = placed.clip.link;
        const snd = link ? S().project.tracks.filter((t) => t.kind === 'audio').flatMap((t) => t.clips).find((c) => c.link === link && c.id !== id) : undefined;
        if (!snd) {
          S().deleteClip(id);
          throw new Error('Este ficheiro não tem som.');
        }
        S().unlinkClip(id);
        S().deleteClip(id);
        return { clip_id: snd.id };
      }
      return { clip_id: id };
    }
    case 'move_clip':
      S().moveClip(String(a.clip_id), n(a.start) ?? findClip(S().project, String(a.clip_id))?.clip.start ?? 0, s(a.track));
      return { ok: true };
    case 'trim_clip':
      S().trimClip(String(a.clip_id), { in: n(a.in), out: n(a.out) });
      return { ok: true };
    case 'split_clip':
      return { cuts: S().splitAt(n(a.time) ?? S().playhead, s(a.clip_id) ?? null) };
    case 'delete_clip':
      S().deleteClip(String(a.clip_id), a.ripple === true);
      return { ok: true };
    case 'add_text':
      return { clip_id: S().addText(String(a.text ?? ''), n(a.start) ?? S().playhead, n(a.duration) ?? 3, s(a.style) ?? 'title', n(a.y)) };
    case 'add_generator': {
      const kind = s(a.kind);
      if (kind !== 'adjustment' && kind !== 'solid' && kind !== 'fusion') throw new Error('kind: adjustment, solid ou fusion');
      return { clip_id: S().addGenerator(kind, { start: n(a.start), duration: n(a.duration), trackId: s(a.track), color: s(a.color) }) };
    }
    case 'update_clip': {
      const patch: Record<string, unknown> = {};
      if (s(a.solid_color) !== undefined) {
        if (!/^#[0-9a-fA-F]{6}$/.test(s(a.solid_color)!)) throw new Error('solid_color: #RRGGBB');
        patch.genColor = s(a.solid_color)!.toUpperCase();
      }
      for (const k of ['volume', 'y', 'size'] as const) if (n(a[k]) !== undefined) patch[k] = n(a[k]);
      // Caption: horizontal centre, fraction of the width (0.5 = middle).
      if (n(a.x) !== undefined) patch.x = Math.max(0.05, Math.min(0.95, n(a.x)!));
      for (const [k, key] of [['frame_x', 'frameX'], ['frame_y', 'frameY']] as const)
        if (n(a[k]) !== undefined) patch[key] = Math.max(-1, Math.min(1, n(a[k])!)) || undefined;
      if (n(a.orient) !== undefined) {
        const o = (((Math.round(n(a.orient)! / 90) * 90) % 360) + 360) % 360;
        patch.orient = o || undefined;
      }
      for (const k of ['fit', 'text', 'style'] as const) if (s(a[k]) !== undefined) patch[k] = s(a[k]);
      // New text must not keep the old word timings (the export draws the words, not the text):
      // same word count keeps the timings with the new words, otherwise the caption shows whole.
      if (patch.text !== undefined) {
        const old = findClip(S().project, String(a.clip_id))?.clip.words;
        const next = String(patch.text).split(/\s+/).filter(Boolean);
        patch.words = old?.length === next.length ? old.map((w, i) => ({ ...w, w: next[i] })) : undefined;
      }
      // Keyword of a Felipe/Marta caption: word index, -1 none, null back to automatic.
      if (a.keyword === null) patch.keyword = undefined;
      else if (n(a.keyword) !== undefined) patch.keyword = Math.round(n(a.keyword)!);
      // This caption's own look (over its style); override null clears it.
      const look: Record<string, unknown> = {};
      const keys = [['color', 'color'], ['highlight', 'highlight'], ['font', 'font'], ['keyword_color', 'keywordColor'], ['keyword_font', 'keywordFont'], ['outline_color', 'outlineColor']] as const;
      for (const [k, key] of keys) if (s(a[k]) !== undefined) look[key] = s(a[k]);
      if (a.override === null) patch.override = undefined;
      else if (a.override && typeof a.override === 'object') Object.assign(look, a.override);
      if (Object.keys(look).length) {
        const clean = cleanOverride({ ...findClip(S().project, String(a.clip_id))?.clip.override, ...look });
        if (!clean) throw new Error('Cores em #RRGGBB e fontes pelo nome (ex. "Inter Black")');
        patch.override = clean;
      }
      if (a.lines === null) patch.lines = undefined;
      else if (a.lines && typeof a.lines === 'object') patch.lines = cleanLines(a.lines);
      S().updateClip(String(a.clip_id), patch);
      return { ok: true };
    }
    case 'auto_captions':
      return autoCaptions({
        clipId: s(a.clip_id),
        style: s(a.style),
        maxWords: n(a.max_words),
        model: s(a.model),
        language: s(a.language),
        translate: a.translate === true,
        prompt: s(a.prompt),
        density: s(a.density) as AutoCaptionOptions['density'],
        maxChars: n(a.max_chars),
        maxLines: n(a.max_lines),
        textCase: s(a.text_case) as AutoCaptionOptions['textCase'],
        stripPunct: a.remove_punctuation === true,
        censor: Array.isArray(a.censor) ? a.censor.map(String) : s(a.censor)?.split(',').map((w) => w.trim()).filter(Boolean),
        override: { color: s(a.color), font: s(a.font), keywordColor: s(a.keyword_color), keywordFont: s(a.keyword_font), highlight: s(a.highlight) },
        size: n(a.size),
      });
    case 'cut_silences':
      return cutSilences(String(a.clip_id), n(a.min_pause) ?? 0.5, n(a.padding) ?? 0.12);
    case 'find_mistakes': {
      lastMistakes = await findSpeechMistakes();
      return { count: lastMistakes.length, candidates: lastMistakes };
    }
    case 'apply_mistake_cuts': {
      const ids = Array.isArray(a.ids) ? a.ids.map(String) : [];
      const fromIds = lastMistakes.filter((m) => ids.includes(m.id)).map((m) => m.cut);
      if (ids.length && fromIds.length !== ids.length) throw new Error('Alguns ids não existem: corre find_mistakes outra vez');
      const ranges = Array.isArray(a.cuts) ? (a.cuts as { start?: unknown; end?: unknown }[]).map((c) => ({ start: Number(c.start), end: Number(c.end) })) : [];
      const r = await applySpeechCuts([...fromIds, ...ranges]);
      lastMistakes = [];
      return r;
    }
    case 'review_cuts': {
      const cuts = await reviewTimelineCuts();
      return { cuts, saved: a.save ? await saveCutReview() : undefined };
    }
    case 'check_sync':
      return syncCheck(!!a.fix);
    case 'estimate_cost': {
      const kind = String(a.kind ?? '');
      if (!['video', 'tts', 'music'].includes(kind)) throw new Error('kind: video, tts ou music');
      return window.ec.costsEstimate(kind as 'video' | 'tts' | 'music', { model: a.model ? String(a.model) : undefined, seconds: n(a.seconds), chars: n(a.chars) });
    }
    case 'start_pipeline': {
      await startPipeline(String(a.pipeline), { brief: s(a.brief), mediaId: s(a.media_id), language: s(a.language), model: s(a.model), ratio: s(a.ratio), count: n(a.count) });
      return pipelineStatus();
    }
    case 'pipeline_status':
      return pipelineStatus();
    case 'approve_stage': {
      if (a.back_to) await sendBackStage(String(a.back_to), s(a.why) ?? '');
      else if (a.retry === true) await retryStage();
      else await approveStage(a.choice ?? null);
      return pipelineStatus();
    }
    case 'openmontage_start': {
      const id = await startOm({ brief: String(a.brief ?? ''), pipeline: String(a.pipeline ?? ''), title: s(a.title), ratio: s(a.ratio) as OmRatio | undefined, seconds: n(a.seconds), sources: Array.isArray(a.sources) ? a.sources.map(String) : [] });
      return { id, note: 'A trabalhar em segundo plano: usa openmontage_status.' };
    }
    case 'openmontage_status': {
      if (!a.id) return { status: await window.ec.omStatus(), productions: await window.ec.omList() };
      openOm(String(a.id));
      return window.ec.omState(String(a.id));
    }
    case 'openmontage_reply':
      await replyOm(String(a.id), { approve: a.approve === true, text: s(a.text) });
      return { id: a.id, running: true };
    case 'openmontage_import': {
      const r = await placeOm(String(a.id), a.mode === 'assets' ? 'assets' : 'video');
      await refreshOm();
      return r;
    }
    case 'list_cards': {
      const q = String(a.search ?? '').toLowerCase();
      const all = (await herkCards()).filter((c) => (!a.style || c.style === a.style) && (!a.purpose || c.purpose === a.purpose) && (!q || `${c.name} ${c.about}`.toLowerCase().includes(q)));
      return { total: all.length, cards: all.slice(0, Math.max(1, Math.min(200, n(a.limit) ?? 30))).map((c) => ({ id: c.id, name: c.name, style: c.style, purpose: c.purpose, overlay: c.transparent, about: c.about, slots: c.slots, knobs: c.knobs })) };
    }
    case 'add_card': {
      const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
      const slots = Object.fromEntries(Object.entries(obj(a.slots)).map(([k, v]) => [k, String(v)]));
      const knobs = Object.fromEntries(Object.entries(obj(a.knobs)).map(([k, v]) => [k, Number(v)]).filter(([, v]) => Number.isFinite(v as number)));
      return addHerkCard(String(a.card_id), { slots, knobs: knobs as Record<string, number> }, n(a.start));
    }
    case 'get_spend':
      return window.ec.costsSummary();
    case 'set_anchor':
      S().setAnchor(String(a.clip_id), String(a.word ?? ''));
      return { ok: true };
    case 'set_speed':
      S().setSpeed(String(a.clip_id), n(a.speed) ?? 1);
      return { ok: true };
    case 'set_transition': {
      const side = s(a.side) === 'out' ? 'out' : 'in';
      const type = s(a.type);
      if (type && type !== 'none' && !TRANSITION_TYPES.includes(type as TransitionType)) throw new Error(`type: ${TRANSITION_TYPES.join(', ')} ou none`);
      S().setTransition(String(a.clip_id), side, type && type !== 'none' ? { type: type as TransitionType, d: n(a.duration) ?? 0.5 } : null);
      return { ok: true };
    }
    case 'dissolve':
      S().dissolveWithPrevious(String(a.clip_id), n(a.duration) ?? 0.5);
      return { ok: true };
    case 'set_keyframe': {
      const id = String(a.clip_id);
      const time = n(a.time) ?? S().playhead;
      let count = 0;
      for (const prop of ['zoom', 'x', 'y', 'rotate', 'opacity', 'px', 'py', 'scale'] as const) {
        const v = n(a[prop]);
        if (v !== undefined) {
          S().setKeyframe(id, prop, time, v);
          count++;
        }
      }
      if (!count) throw new Error('Indica zoom, x, y, rotate, opacity, px, py ou scale');
      return { ok: true };
    }
    case 'animate_clip': {
      const preset = s(a.preset);
      if (preset === 'none') S().clearKeyframes(String(a.clip_id));
      else if (preset && MOTION_PRESETS.includes(preset as MotionPreset)) S().animate(String(a.clip_id), preset as MotionPreset, { amount: n(a.amount), every: n(a.every) });
      else throw new Error(`Usa ${MOTION_PRESETS.join(', ')} ou none`);
      return { ok: true };
    }
    case 'set_keyframe_ease': {
      const ease = s(a.ease) as Ease;
      if (!EASES.includes(ease)) throw new Error(`ease: ${EASES.join(', ')}`);
      const bz = Array.isArray(a.bz) && a.bz.length === 4 ? (a.bz.map(Number) as [number, number, number, number]) : undefined;
      if (ease === 'bezier' && !bz) throw new Error('bezier precisa de bz [x1, y1, x2, y2]');
      return { keyframes: S().setKeyframeEase(String(a.clip_id), (s(a.prop) as KeyProp) ?? null, n(a.time) ?? S().playhead, ease, bz) };
    }
    case 'set_modifier': {
      const prop = s(a.prop) as KeyProp;
      if (!['zoom', 'x', 'y', 'rotate', 'opacity'].includes(prop)) throw new Error('prop: zoom, x, y, rotate ou opacity');
      const type = s(a.type);
      let mod: Modifier | null = null;
      if (type === 'wiggle') mod = { type, freq: n(a.freq) ?? 2, amp: n(a.amp) ?? 0.02 };
      else if (type === 'loop') mod = { type, mode: s(a.mode) === 'pingpong' ? 'pingpong' : 'cycle' };
      else if (type === 'overshoot') mod = { type, amp: n(a.amp) ?? 0.25, freq: n(a.freq) ?? 3, decay: n(a.decay) ?? 6 };
      else if (type !== 'none') throw new Error('type: wiggle, loop, overshoot ou none');
      S().setModifier(String(a.clip_id), prop, mod);
      return { ok: true };
    }
    case 'set_blend': {
      const mode = s(a.mode) as BlendMode;
      if (!BLEND_MODES.includes(mode)) throw new Error(`mode: ${BLEND_MODES.join(', ')}`);
      S().setBlend(String(a.clip_id), mode);
      return { ok: true };
    }
    case 'set_crop': {
      const id = String(a.clip_id);
      const f = findClip(S().project, id);
      if (!f || !f.clip.mediaId || f.track.kind !== 'video') throw new Error('Recorte só em clips de vídeo ou imagem');
      const patch = a.reset === true ? { left: 0, right: 0, top: 0, bottom: 0, soft: 0 } : { left: n(a.left), right: n(a.right), top: n(a.top), bottom: n(a.bottom), soft: n(a.softness) };
      S().commit((p) => {
        const c = findClip(p, id)?.clip;
        if (c) setCrop(c, patch);
      });
      return { crop: cropOf(findClip(S().project, id)!.clip) };
    }
    case 'set_frame': {
      const id = String(a.clip_id);
      const f = findClip(S().project, id);
      if (!f || !f.clip.mediaId || f.track.kind !== 'video') throw new Error('Moldura só em clips de vídeo ou imagem');
      const cur = cleanFrame(f.clip.frame) ?? FRAME_DEFAULT;
      const kind = a.background === undefined ? cur.bg.kind : String(a.background);
      if (!BG_KINDS.includes(kind as FrameBg['kind'])) throw new Error(`Fundo desconhecido: ${kind}. Usa none, color ou gradient.`);
      if (typeof a.gradient === 'string' && !GRADIENTS[a.gradient]) throw new Error(`Gradiente desconhecido: ${a.gradient}. Há: ${GRADIENT_IDS.join(', ')}.`);
      const old = cur.bg;
      const bg: FrameBg =
        kind === 'color'
          ? { kind: 'color', color: typeof a.color === 'string' ? a.color : old.kind === 'color' ? old.color : undefined }
          : kind === 'gradient'
            ? typeof a.gradient === 'string'
              ? { kind: 'gradient', preset: a.gradient }
              : typeof a.from === 'string' && typeof a.to === 'string'
                ? { kind: 'gradient', from: a.from, to: a.to, angle: n(a.angle) ?? 135 }
                : old.kind === 'gradient'
                  ? old
                  : { kind: 'gradient', preset: 'oceano' }
            : { kind: 'none' };
      const next = a.off === true ? null : cleanFrame({ padding: n(a.padding) ?? cur.padding, radius: n(a.radius) ?? cur.radius, shadow: n(a.shadow) ?? cur.shadow, border: n(a.border) ?? cur.border, borderColor: typeof a.border_color === 'string' ? a.border_color : cur.borderColor, bg });
      S().commit((p) => {
        const c = findClip(p, id)?.clip;
        if (!c) return;
        if (next) c.frame = next;
        else delete c.frame;
      });
      return { frame: cleanFrame(findClip(S().project, id)!.clip.frame) };
    }
    case 'set_matte': {
      const kind = s(a.kind);
      if (kind === 'none') S().setMatte(String(a.clip_id), null);
      else if (kind === 'text') S().setMatte(String(a.clip_id), { kind: 'text', text: s(a.text) ?? 'TEXTO', font: s(a.font), size: n(a.size), x: n(a.x), y: n(a.y), invert: a.invert === true });
      else if (kind === 'media') {
        const mid = s(a.media_id);
        if (!mid || !S().project.media.some((m) => m.id === mid)) throw new Error('media_id: id de uma média do projeto');
        S().setMatte(String(a.clip_id), { kind: 'media', mediaId: mid, mode: s(a.mode) === 'luma' ? 'luma' : 'alpha', invert: a.invert === true });
      } else throw new Error('kind: text, media ou none');
      return { ok: true };
    }
    case 'set_blend_if': {
      const id = String(a.clip_id);
      if (a.reset === true) {
        S().setBlendIf(id, null);
        return { ok: true, blendIf: null };
      }
      const cur = findClip(S().project, id)?.clip.blendIf;
      const range = (v: unknown) => (Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === 'number') ? (v as [number, number, number, number]) : undefined);
      if (a.this !== undefined && !range(a.this)) throw new Error('this: [pretos_de, pretos_até, brancos_de, brancos_até] em 0..255');
      if (a.under !== undefined && !range(a.under)) throw new Error('under: [pretos_de, pretos_até, brancos_de, brancos_até] em 0..255');
      S().setBlendIf(id, { this: range(a.this) ?? cur?.this, under: range(a.under) ?? cur?.under });
      return { ok: true, blendIf: findClip(S().project, id)?.clip.blendIf ?? null };
    }
    case 'set_color_to_alpha': {
      const id = String(a.clip_id);
      const color = s(a.color);
      if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error('color: #RRGGBB');
      S().setColorToAlpha(id, color ? { color, threshold: n(a.threshold) } : null);
      return { ok: true, colorToAlpha: findClip(S().project, id)?.clip.colorToAlpha ?? null };
    }
    case 'add_effect': {
      const type = s(a.type) as Effect['type'];
      if (!EFFECT_TYPES.includes(type)) throw new Error(`type: ${EFFECT_TYPES.join(', ')}`);
      return { effect_id: S().addEffect(String(a.clip_id), type, (a.params && typeof a.params === 'object' ? a.params : {}) as Record<string, unknown>) };
    }
    case 'update_effect':
      if (a.remove === true) S().removeEffect(String(a.clip_id), String(a.effect_id));
      else S().updateEffect(String(a.clip_id), String(a.effect_id), (a.params && typeof a.params === 'object' ? a.params : {}) as Record<string, unknown>);
      return { ok: true };
    case 'add_graphic':
    case 'update_graphic': {
      const patch: Partial<Graphic> = {};
      for (const k of ['title', 'subtitle', 'font'] as const) if (s(a[k]) !== undefined) patch[k] = s(a[k]);
      for (const k of ['accent', 'color', 'dark'] as const) {
        const v = s(a[k]);
        if (v === undefined) continue;
        if (!/^#[0-9a-fA-F]{6}$/.test(v)) throw new Error(`${k}: usa uma cor #RRGGBB`);
        patch[k] = v;
      }
      for (const k of ['x', 'y', 'scale'] as const) if (n(a[k]) !== undefined) patch[k] = n(a[k]);
      if (name === 'update_graphic') {
        S().updateGraphic(String(a.clip_id), patch);
        return { ok: true };
      }
      const kind = s(a.kind) as GraphicKind;
      if (!GRAPHIC_KINDS.includes(kind)) throw new Error(`kind: ${GRAPHIC_KINDS.join(', ')}`);
      const start = n(a.start) ?? (kind === 'progress' ? 0 : S().playhead);
      const length = n(a.duration) ?? (kind === 'progress' ? Math.max(1, projectDuration(S().project) - start) : 3);
      return { clip_id: S().addGraphic(kind, start, length, patch) };
    }
    case 'list_sfx': {
      const cat = s(a.category)?.toLowerCase();
      const words = (s(a.query) ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const favs = a.favorites === true ? (await useFavs.getState().load(), new Set(useFavs.getState().sfx)) : null;
      const all = await sfxLibrary();
      const hit = all.filter(
        (x) =>
          (!cat || sfxCategory(x) === cat || SFX_CATS[sfxCategory(x)]?.toLowerCase() === cat) &&
          (!favs || favs.has(x.id)) &&
          words.every((w) => [x.label, x.description, ...(x.tags ?? []), sfxCategory(x)].join(' ').toLowerCase().includes(w)),
      );
      return { total: all.length, found: hit.length, sounds: hit.slice(0, 100).map((x) => ({ id: x.id, label: x.label, category: sfxCategory(x), duration: x.duration, pack: sfxPack(x), description: x.description || undefined })) };
    }
    case 'list_music': {
      const mood = s(a.mood);
      const r = await window.ec.musicLibrary();
      return r.tracks.filter((t) => t.source === 'pasta' && (!mood || t.mood === mood)).map((t) => ({ path: t.path, name: t.title || t.name, mood: t.mood, duration: t.duration, credit: t.credit || undefined }));
    }
    case 'search_music': {
      const r = await window.ec.searchMusic(s(a.query) ?? '', { mood: s(a.mood) ?? null, page: n(a.page) ?? 1 });
      return { total: r.total, tracks: r.tracks.map((t) => ({ id: t.id, title: t.title, creator: t.creator, license: t.licenseLabel, duration: t.duration, mood: t.mood, needs_credit: Boolean(t.credit), source: t.source })) };
    }
    case 'add_music': {
      let file = s(a.path);
      let credit = '';
      if (!file && s(a.id)) {
        const d = await window.ec.downloadMusic(s(a.id)!, s(a.mood) ?? null);
        file = d.path;
        credit = d.credit;
      }
      if (!file) throw new Error('add_music: falta id (search_music) ou path (list_music)');
      return { clip_id: await addMusicFile(file, n(a.time) ?? S().playhead, undefined, n(a.volume) ?? 0.2), path: file, credit: credit || undefined };
    }
    case 'make_proxies': {
      const pick = s(a.media_id) ? S().project.media.filter((m) => m.id === s(a.media_id)) : S().project.media;
      const list = pick.filter((m) => m.kind === 'video').map(({ path, kind, width, height, duration }) => ({ path, kind, width, height, duration }));
      const st = s(a.media_id) ? await window.ec.proxyMake(list) : await window.ec.proxyAuto(list);
      for (const [path, v] of Object.entries(st)) useProxies.getState().apply({ path, ...v });
      return Object.fromEntries(Object.entries(st).map(([p, v]) => [p.split(/[\/]/).pop(), { status: v.status, progress: Math.round(v.progress * 100) + '%' }]));
    }
    case 'get_transcript': {
      const m = sourceMedia(s(a.media_id));
      const words = await ensureTranscript(m);
      const clips = S().project.tracks.flatMap((t) => t.clips).filter((c) => c.mediaId === m.id);
      const lines = noteLines(words, { clips: clips.length ? clips : null, query: s(a.query) ?? '' }).filter((l) => !s(a.query) || l.hit);
      return { media_id: m.id, name: m.name, total: lines.length, sentences: lines.slice(0, n(a.limit) ?? 200).map(({ text, s: st, e, at }) => ({ text, s: st, e, at })) };
    }
    case 'make_notes': {
      const m = sourceMedia(s(a.media_id));
      if (m.notes && !a.refresh) return m.notes;
      const words = await ensureTranscript(m);
      const notes = parseNotes(await window.ec.aiAsk(notesPrompt(transcriptLines(words))), m.duration);
      S().setNotes(m.id, notes);
      return notes;
    }
    case 'ai_video_plan':
      return window.ec.aiVideoPlan(String(a.brief ?? ''), { shots: n(a.shots), ratio: s(a.ratio), style: s(a.style) });
    case 'ai_video_generate': {
      const r = await window.ec.aiVideoGenerate(a.plan as AiVideoPlan, { model: String(a.model ?? ''), confirm: a.confirm === true });
      let placed = 0;
      if (a.place !== false && r.shots.some((x) => x.path)) {
        let voice: VoiceRequest | null = null;
        if (a.voice !== false) {
          try {
            const v = JSON.parse(localStorage.getItem('cinemex.voice.v1') ?? '{}');
            voice = { engine: v.engine ?? 'edge', voice: v.voice ?? 'pt-PT-DuarteNeural', rate: v.rate ?? 0, pitch: v.pitch ?? 0, text: '' };
          } catch {
            voice = { engine: 'edge', voice: 'pt-PT-DuarteNeural', text: '' };
          }
        }
        placed = (await placeAiVideo(r, { voice, captions: a.captions !== false })).length;
      }
      return { title: r.title, folder: r.dir, placed, shots: r.shots.map((x) => ({ path: x.path, cached: x.cached, error: x.error })) };
    }
    case 'add_sfx':
      return { clip_id: await addSfx(String(a.id), n(a.time) ?? S().playhead, n(a.volume) ?? 0.8) };
    case 'auto_sfx': {
      const modes = (Array.isArray(a.modes) ? a.modes.map(String) : ['transitions', 'graphics']).filter((m): m is 'transitions' | 'cuts' | 'graphics' => m === 'transitions' || m === 'cuts' || m === 'graphics');
      return autoSfx(modes.length ? modes : ['transitions', 'graphics'], n(a.volume) ?? 0.7);
    }
    case 'detect_beats':
      return detectBeats(s(a.clip_id), n(a.sensitivity) ?? 1);
    case 'beat_sync': {
      const mode = s(a.mode);
      if (mode === 'pulse') return { clips: S().beatPulse(s(a.clip_id) ? [String(a.clip_id)] : 'all', n(a.amount) ?? 0.08) };
      if (mode === 'snap_cuts') return { cuts_moved: S().snapCutsToBeats(n(a.max_shift) ?? 0.25) };
      throw new Error('mode: pulse ou snap_cuts');
    }
    case 'add_marker': {
      if (a.clear === true) return { removed: S().clearMarkers(a.beats_only === true) };
      if (a.remove === true) {
        S().removeMarker(String(a.marker_id));
        return { ok: true };
      }
      const color = s(a.color);
      if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error('color: #RRGGBB');
      return { marker_id: S().addMarker(n(a.time) ?? S().playhead, s(a.label), color) };
    }
    case 'freeze_frame':
      return freezeFrame(n(a.time) ?? S().playhead, Math.max(0.2, Math.min(10, n(a.length) ?? 1.5)), s(a.clip_id));
    case 'set_color': {
      const ids = s(a.clip_id) ? [String(a.clip_id)] : 'all';
      if (a.reset === true) return { clips: S().setGrade(ids, null) };
      const look = s(a.look);
      if (look && !LOOKS[look]) throw new Error(`Look desconhecido: usa ${Object.keys(LOOKS).join(', ')}`);
      const g: Grade = look ? { ...LOOKS[look]!.grade } : {};
      for (const k of ['exposure', 'contrast', 'saturation', 'temperature', 'vignette'] as const) if (n(a[k]) !== undefined) g[k] = n(a[k]);
      if (s(a.lut) !== undefined) {
        const lut = s(a.lut)!;
        if (lut && !/^(?:[a-zA-Z]:[\\/]|\/).*\.cube$/i.test(lut)) throw new Error('A LUT tem de ser um caminho completo de um ficheiro .cube');
        g.lut = lut;
      }
      let clips = 0;
      if (look || Object.keys(g).length) clips = S().setGrade(ids, g, Boolean(look));
      // Lightroom-style settings: merged one level deep into each clip's own dev.
      const patch = (a.dev && typeof a.dev === 'object' ? a.dev : {}) as DevSettings;
      const auto = s(a.auto);
      if (auto && auto !== 'tone' && auto !== 'wb') throw new Error('auto: tone ou wb');
      if (auto && ids === 'all') throw new Error('auto precisa de clip_id');
      if (Object.keys(patch).length || auto) {
        const p = S().project;
        const targets = p.tracks.filter((t) => t.kind === 'video').flatMap((t) => t.clips).filter((c) => c.mediaId && (ids === 'all' || ids.includes(c.id)));
        for (const c of targets) {
          let extra: DevSettings = {};
          if (auto) {
            const px = sourcePixels(c.id);
            if (!px) throw new Error('O frame deste clip ainda não foi desenhado: põe a cabeça de leitura sobre ele');
            extra = auto === 'wb' ? autoWhiteBalance(px.data, px.width, px.height) : autoTone(px.data, px.width, px.height, c.color?.dev);
          }
          // Dehaze: airlight fixed per clip, measured from its current frame when not given.
          if (patch.dehaze && patch.dehazeAir === undefined && c.color?.dev?.dehazeAir === undefined) {
            const px = sourcePixels(c.id);
            if (px) extra.dehazeAir = estimateAirlight(px.data, px.width, px.height);
          }
          const cur = (c.color?.dev ?? {}) as Record<string, unknown>;
          const next: Record<string, unknown> = { ...cur };
          for (const [k, v] of Object.entries({ ...patch, ...extra })) {
            const o = cur[k];
            next[k] = v && typeof v === 'object' && !Array.isArray(v) && o && typeof o === 'object' && !Array.isArray(o) ? { ...o, ...v } : v;
          }
          S().setGrade([c.id], { dev: next as DevSettings });
          clips++;
        }
      }
      if (!clips) throw new Error('Não há clips de vídeo para corrigir');
      return { clips };
    }
    case 'find_hotclips':
      return (await findHotclips({ mediaId: s(a.media_id), count: n(a.count), min: n(a.min), max: n(a.max), context: s(a.context) })).map((c, i) => ({ index: i, ...c }));
    case 'generate_effects': {
      const cat = s(a.category) as EffectCategory | undefined;
      if (!cat || !['fusion', 'legendas', 'titulos', 'movimento', 'modelo'].includes(cat)) throw new Error('category: fusion, legendas, titulos, movimento ou modelo');
      const providers = Array.isArray(a.providers) ? (a.providers.map(String).filter((p) => ['claude', 'gemini', 'gpt'].includes(p)) as EffectProvider[]) : undefined;
      const sel = S().selected ? findClip(S().project, S().selected!) : null;
      return window.ec.generateEffects(cat, String(a.request ?? ''), { providers, canvas: S().project.canvas, clipDuration: sel ? sel.clip.out - sel.clip.in : undefined, imagePath: s(a.image) });
    }
    case 'list_effects': {
      const list = await window.ec.listEffects();
      return list.filter((e) => !s(a.category) || e.category === s(a.category)).map((e) => ({ id: e.id, name: e.name, category: e.category, provider: e.provider, description: e.description, steps: e.steps.length }));
    }
    case 'apply_effect': {
      let recipe: EffectRecipe | undefined;
      if (s(a.id)) recipe = (await window.ec.listEffects()).find((e) => e.id === s(a.id));
      else if (a.recipe && typeof a.recipe === 'object') recipe = a.recipe as EffectRecipe;
      if (!recipe || !Array.isArray(recipe.steps)) throw new Error('Diz o id da biblioteca ou a receita');
      // A recipe from outside the library goes through the same check as the library (allow-listed tools only).
      if (!s(a.id)) {
        const saved = await window.ec.saveEffect(recipe, recipe.name);
        await window.ec.deleteEffect(saved.id);
        recipe = saved;
      }
      return runRecipe(recipe, { clipId: s(a.clip_id) });
    }
    case 'save_effect':
      if (!a.recipe || typeof a.recipe !== 'object') throw new Error('Falta a receita');
      return window.ec.saveEffect(a.recipe as EffectRecipe, s(a.name));
    case 'list_edit_packs':
      return window.ec.listEditPacks();
    case 'apply_edit_pack':
      return applyEditPack(String(a.pack), { clipId: s(a.clip_id) });
    case 'save_edit_pack':
      if (!a.pack || typeof a.pack !== 'object') throw new Error('Falta o pacote');
      return window.ec.saveEditPack(s(a.id) ?? null, a.pack as EditPack);
    case 'polish_edit':
      return asOneStep(() => polishEdit({ punch: typeof a.punch === 'number' ? a.punch : a.punch === true, sfx: a.sfx === true, progress: a.progress === true, cta: s(a.cta), music: (['auto', 'calma', 'media', 'forte'].includes(String(a.music)) ? a.music : false) as PolishOptions['music'], broll: a.broll === true, clipId: s(a.clip_id) }));
    case 'review_captions':
      return reviewCaptions({ clipId: s(a.clip_id), context: s(a.context) });
    case 'list_caption_models':
      return (await window.ec.listCaptionModels()).map((m) => ({ id: m.id, label: m.label, kind: m.kind, builtin: m.builtin, maxWords: m.maxWords, back: m.back, front: m.front, accent: m.accent }));
    case 'apply_caption_model': {
      const model = typeof a.model === 'object' && a.model ? (a.model as CaptionModel) : s(a.model);
      if (!model) throw new Error('Diz o modelo (id de list_caption_models ou o objeto)');
      if (a.all === true) return applyCaptionModelToAll(model);
      return applyCaptionModel(model, { clipId: s(a.clip_id) });
    }
    case 'save_caption_model': {
      if (!a.model || typeof a.model !== 'object') throw new Error('Falta o modelo');
      return window.ec.saveCaptionModel(s(a.id) ?? null, a.model as CaptionModel);
    }
    case 'make_shorts': {
      let clips: Hotclip[];
      if (Array.isArray(a.clips) && a.clips.length) {
        clips = (a.clips as Record<string, unknown>[]).map((c) => ({ start: Number(c.start), end: Number(c.end), duration: Number(c.end) - Number(c.start), score: Number(c.score) || 0, hook: String(c.hook ?? ''), outro: String(c.outro ?? ''), why: String(c.why ?? ''), title: String(c.title ?? c.hook ?? ''), hashtags: Array.isArray(c.hashtags) ? c.hashtags.map(String) : [], text: '' }));
        if (clips.some((c) => !(c.end > c.start))) throw new Error('Cada momento precisa de start < end');
      } else {
        if (!hotclipState.clips.length) throw new Error('Corre find_hotclips primeiro (ou passa clips)');
        const idx = Array.isArray(a.indices) && a.indices.length ? a.indices.map(Number) : hotclipState.clips.map((_, i) => i);
        clips = idx.map((i) => hotclipState.clips[i]).filter((c): c is Hotclip => Boolean(c));
      }
      const preset = s(a.preset) as CanvasPreset | undefined;
      const out = await makeShorts(clips, { outDir: s(a.out_dir), style: s(a.style), reframe: s(a.reframe) === 'fit' ? 'fit' : s(a.reframe) === 'face' ? 'face' : 'cover', layout: s(a.layout) === 'atras' ? 'atras' : undefined, model: s(a.model) || undefined, pack: s(a.pack) || undefined, cards: a.cards !== false, preset, gpu: a.gpu === true });
      return out ? out.map((o) => ({ file: o.file, project: o.project, title: o.title })) : { cancelled: true };
    }
    case 'ai_chapters':
      return aiChapters({ mediaId: s(a.media_id), markers: a.markers !== false });
    case 'translate_captions':
      return translateCaptions(String(a.language), { mode: s(a.mode) === 'bilingual' ? 'bilingual' : 'replace', trackId: s(a.track_id) });
    case 'check_captions':
      return a.fix === true ? fixCaptionTrack(s(a.track_id)) : { issues: checkCaptionTrack(s(a.track_id)), missing: missingCaptionWords() };
    case 'list_voices':
      return window.ec.dubVoices();
    case 'dub_captions':
      return dubCaptions({ voiceId: s(a.voice_id), mode: s(a.mode) === 'replace' ? 'replace' : 'mix', trackId: s(a.track_id), maxSpeed: n(a.max_speed) });
    case 'add_watermark': {
      const corner = s(a.corner);
      if (corner && !['tl', 'tr', 'bl', 'br'].includes(corner)) throw new Error('corner: tl, tr, bl ou br');
      return addWatermark({ text: s(a.text), image: s(a.image), corner: corner as Corner | undefined, margin: n(a.margin), opacity: n(a.opacity), size: n(a.size) });
    }
    case 'list_looks':
      return DEV_LOOKS.map((l) => ({ id: l.id, label: l.label, group: l.group }));
    case 'set_caption_style': {
      const patch: Partial<CaptionStyle> = {};
      for (const [k, key] of [['font', 'font'], ['color', 'color'], ['highlight', 'highlight'], ['outline_color', 'outlineColor'], ['box_color', 'boxColor'], ['shadow_color', 'shadowColor'], ['marker', 'marker']] as const) {
        const v = s(a[k]);
        if (v === undefined) continue;
        if (k !== 'font' && !/^#[0-9a-fA-F]{6}$/.test(v)) throw new Error(`${k}: usa uma cor #RRGGBB`);
        patch[key] = v;
      }
      if (n(a.size) !== undefined) patch.size = Math.max(0.02, Math.min(0.14, n(a.size)!));
      if (n(a.outline) !== undefined) patch.outline = Math.max(0, Math.min(0.02, n(a.outline)!));
      if (n(a.y) !== undefined) patch.y = Math.max(0.05, Math.min(0.95, n(a.y)!));
      if (typeof a.box === 'boolean') patch.box = a.box;
      if (typeof a.glow === 'boolean') patch.glow = a.glow;
      if (n(a.shadow) !== undefined) patch.shadow = Math.max(0, Math.min(0.015, n(a.shadow)!));
      if (n(a.spacing) !== undefined) patch.spacing = Math.max(0, Math.min(0.012, n(a.spacing)!));
      const anim = s(a.anim);
      if (anim) {
        if (!ANIMS.includes(anim)) throw new Error(`anim: ${ANIMS.join(', ')}`);
        patch.anim = anim as CaptionStyle['anim'];
      }
      if (typeof a.uppercase === 'boolean') patch.uppercase = a.uppercase;
      const style = s(a.style);
      const known = (id: string) => Boolean(STYLES[id] || S().userStyles[id] || S().project.styles?.[id]);
      if (style && style !== 'custom' && !known(style)) throw new Error(`Estilo: ${Object.keys(STYLES).join(', ')}, custom ou um estilo guardado (list_caption_styles)`);
      if (Object.keys(patch).length) {
        if (style && STYLES[style]) S().setCaptionStyle({ ...STYLES[style]!, ...patch }, true);
        else S().setCaptionStyle(patch);
        return { captions: S().styleAllCaptions(MY_STYLE_ID), style: S().project.styles?.[MY_STYLE_ID] };
      }
      if (!style) throw new Error('Indica style ou uma propriedade do estilo');
      if (style === 'custom' && !known(MY_STYLE_ID)) S().setCaptionStyle({});
      return { captions: S().styleAllCaptions(style) };
    }
    case 'list_caption_styles': {
      const saved = { ...S().project.styles, ...S().userStyles };
      return {
        presets: Object.fromEntries(Object.entries(STYLES).map(([k, v]) => [k, v.label])),
        saved: Object.fromEntries(Object.entries(saved).filter(([k]) => !STYLES[k])),
      };
    }
    case 'save_caption_style': {
      // Start from a preset/saved style (from) or the given style object; fields override it.
      const from = s(a.from);
      const base = from ? (STYLES[from] ?? S().userStyles[from] ?? S().project.styles?.[from]) : null;
      if (from && !base) throw new Error(`Estilo de partida desconhecido: ${from}`);
      const given = a.style && typeof a.style === 'object' ? (a.style as Partial<CaptionStyle>) : {};
      const start = { ...(base ?? STYLES.clean!), ...given, label: s(a.name) ?? given.label ?? base?.label ?? 'Novo estilo' } as CaptionStyle;
      const merged = applyOverride(start, cleanOverride({ font: given.font, color: given.color, keywordColor: s(a.keyword_color), keywordFont: s(a.keyword_font) }));
      const style = validateStyle(merged);
      if (!style) throw new Error('Estilo inválido: precisa de font, size e color (#RRGGBB)');
      const id = s(a.id);
      if (id && STYLES[id]) throw new Error('Não se pode substituir um estilo da app; usa outro id');
      const saved = await S().saveUserStyle(id ?? null, style);
      if (a.apply === true) S().applyCaptionStyle(saved, 'all');
      return { id: saved, style: S().userStyles[saved] };
    }
    case 'delete_caption_style': {
      const id = String(a.id);
      if (STYLES[id]) throw new Error('Os estilos da app não se apagam');
      return { deleted: await S().deleteUserStyle(id) };
    }
    case 'export_srt':
      return { path: await window.ec.writeSrt(String(a.path), toSrt(S().project)) };
    case 'import_srt': {
      const list = parseSrt(await window.ec.readSrt(String(a.path)));
      if (!list.length) throw new Error('O ficheiro não tem legendas SRT');
      return { captions: S().addCaptions(list, a.replace === true, s(a.style) ?? 'clean') };
    }
    case 'set_audio': {
      const patch: { normalize?: boolean; duck?: boolean } = {};
      if (typeof a.normalize === 'boolean') patch.normalize = a.normalize;
      if (typeof a.duck === 'boolean') patch.duck = a.duck;
      S().setAudio(patch);
      return { audio: S().project.audio };
    }
    case 'add_mask':
    case 'update_mask': {
      const clipId = String(a.clip_id);
      const shape = s(a.shape);
      if (shape && !['ellipse', 'rect', 'pen', 'person'].includes(shape)) throw new Error('shape: ellipse, rect, pen ou person');
      const mode = s(a.mode);
      if (mode && !['blur', 'pixelate', 'darken', 'cut', 'front'].includes(mode)) throw new Error('mode: front, blur, pixelate, darken ou cut');
      const free = shape === 'pen' || shape === 'person';
      const id = name === 'add_mask' ? S().addMask(clipId, (shape as Mask['shape']) ?? 'ellipse', (mode as MaskMode) ?? (free ? 'front' : 'blur')) : String(a.mask_id);
      if (name === 'add_mask' && free) S().setMaskTool(null);
      if (Array.isArray(a.points)) {
        const pts = (a.points as unknown[]).filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v))).map(([x, y]) => [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))] as [number, number]);
        if (pts.length < 3) throw new Error('points: pelo menos 3 pontos [x, y] de 0 a 1');
        S().updateMask(clipId, id, { points: pts });
      }
      const patch: Partial<Mask> = {};
      for (const k of ['x', 'y', 'w', 'h', 'feather', 'amount'] as const) if (n(a[k]) !== undefined) patch[k] = n(a[k]);
      if (n(a.to_x) !== undefined) patch.toX = n(a.to_x);
      if (n(a.to_y) !== undefined) patch.toY = n(a.to_y);
      if (typeof a.invert === 'boolean') patch.invert = a.invert;
      if (shape) patch.shape = shape as Mask['shape'];
      if (mode) patch.mode = mode as MaskMode;
      const pick = shape === 'person' || findClip(S().project, clipId)?.clip.masks?.find((m) => m.id === id)?.shape === 'person';
      if (pick && (patch.x !== undefined || patch.y !== undefined)) {
        // Person: x/y is where the person is; cut them out over the whole clip.
        const m = findClip(S().project, clipId)!.clip.masks!.find((mm) => mm.id === id)!;
        await personMatte(clipId, id, patch.x ?? m.x, patch.y ?? m.y);
        delete patch.x;
        delete patch.y;
      }
      if (Object.keys(patch).length) S().updateMask(clipId, id, patch);
      return { mask_id: id };
    }
    case 'remove_mask':
      S().removeMask(String(a.clip_id), String(a.mask_id));
      return { ok: true };
    case 'fusion_add_node': {
      const id = S().addNode(String(a.clip_id), String(a.type) as FNodeType, s(a.after) ?? null);
      if (a.params && typeof a.params === 'object') S().setNodeParams(String(a.clip_id), id, cleanParams(a.params));
      return { node_id: id, fusion: findClipFusion(String(a.clip_id)) };
    }
    case 'fusion_set':
      S().setNodeParams(String(a.clip_id), String(a.node_id), cleanParams(a.params));
      return { ok: true };
    case 'fusion_set_keyframe': {
      const ease = s(a.ease) as Ease | undefined;
      if (ease && !EASES.includes(ease)) throw new Error(`ease: ${EASES.join(', ')}`);
      S().setNodeKey(String(a.clip_id), String(a.node_id), String(a.param), n(a.time) ?? S().playhead, n(a.value) ?? 0, ease);
      return { fusion: findClipFusion(String(a.clip_id)) };
    }
    case 'fusion_remove_keyframes':
      S().removeNodeKey(String(a.clip_id), String(a.node_id), String(a.param), n(a.time));
      return { fusion: findClipFusion(String(a.clip_id)) };
    case 'fusion_link':
      if (s(a.from)) S().linkNodes(String(a.clip_id), String(a.from), String(a.to), n(a.port) ?? 0);
      else S().unlinkPort(String(a.clip_id), String(a.to), n(a.port) ?? 0);
      return { fusion: findClipFusion(String(a.clip_id)) };
    case 'fusion_remove':
      if (s(a.node_id) === 'all') S().resetFusion(String(a.clip_id));
      else S().removeNode(String(a.clip_id), String(a.node_id));
      return { ok: true };
    case 'list_capcut':
      return (await window.ec.capcutList()).map((d) => ({ name: d.name, file: d.file, duration: d.duration, modified: new Date(d.modified).toISOString() }));
    case 'import_capcut': {
      let file = s(a.file) ?? null;
      if (!file) file = (await window.ec.capcutList())[0]?.file ?? null;
      if (!file) throw new Error('Não encontrei projetos do CapCut neste PC');
      return importCapcut(file);
    }
    case 'set_canvas': {
      const preset = String(a.preset) as CanvasPreset;
      if (!PRESETS[preset]) throw new Error('Formato inválido: usa 9:16, 16:9, 1:1 ou 4:5');
      S().setCanvas(preset);
      return { canvas: S().project.canvas };
    }
    case 'generate_voice': {
      const engine = s(a.engine) === 'elevenlabs' ? 'elevenlabs' : 'edge';
      return await generateVoice({ engine, text: String(a.text ?? ''), voice: s(a.voice), rate: n(a.rate), pitch: n(a.pitch), at: n(a.at), captions: Boolean(a.captions) });
    }
    case 'set_timeline_style': {
      const style = s(a.style);
      if (!isTlStyle(style)) throw new Error('Estilo: ae, davinci, premiere ou capcut');
      useTl.getState().setStyle(style);
      return { style, name: TL_STYLE_NAMES[style] };
    }
    case 'show_page': {
      const page = s(a.page);
      if (page !== 'media' && page !== 'cut' && page !== 'edit' && page !== 'fusion' && page !== 'color' && page !== 'sound' && page !== 'captions' && page !== 'deliver' && page !== 'openmontage') throw new Error('Página: media, cut, edit, fusion, color, sound, captions, deliver ou openmontage');
      S().setPage(page);
      return { page };
    }
    case 'seek':
      S().seek(n(a.time) ?? 0);
      return { playhead: S().playhead };
    case 'export_video': {
      const path = s(a.path);
      // Windows (C:\...) or macOS (/Users/...) full path.
      if (path && !/^(?:[a-zA-Z]:[\\/]|\/)/.test(path)) throw new Error('Usa um caminho completo (ex.: C:\\Users\\...\\video.mp4 ou /Users/.../video.mp4)');
      return { path: await exportVideo({ path, gpu: a.gpu === true, ask: false }) };
    }
    case 'youtube_shorts': {
      const r = await window.ec.youtubeDownload(s(a.url) ?? '');
      if (!r.media) throw new Error(r.errors.join(' · ') || 'Não consegui importar o vídeo');
      S().addMedia([r.media]);
      const m = S().project.media.find((x) => x.path === r.file) ?? r.media;
      if (s(a.format) === '16:9') return { video: r.file, ...(await editorialEdit(m, r.title)) };
      const clips = await findHotclips({ mediaId: m.id, count: Math.max(1, Math.min(10, n(a.count) ?? 5)), min: n(a.min) ?? 30, max: n(a.max) ?? 60 });
      if (a.only_find === true || !clips.length) return { video: r.file, title: r.title, moments: clips.map((c) => ({ start: c.start, end: c.end, score: c.score, hook: c.hook })) };
      const outDir = await window.ec.youtubeOutDir(r.title);
      const out = await makeShorts(clips, { mediaId: m.id, outDir, style: s(a.style) ?? 'felipe', reframe: 'face', cards: true, preset: '9:16', gpu: true });
      return { video: r.file, folder: outDir, shorts: (out ?? []).map((x) => ({ file: x.file, project: x.project, hook: x.hook, score: x.score })) };
    }
    case 'lyric_captions':
      return lyricCaptions({ clipId: s(a.clip_id), style: s(a.style), language: s(a.language), maxWords: n(a.max_words) });
    case 'add_shake':
      return applyShake(s(a.shake) ?? '', { clipId: s(a.clip_id), allCuts: a.all_cuts === true, blur: a.blur !== false });
    case 'set_caption_motion': {
      const anim = s(a.anim) ?? '';
      if (!ANIMS.includes(anim)) throw new Error(`anim: ${ANIMS.join(', ')}`);
      // Keyword styles (Felipe, Marta) move their text layer the same way.
      const layer = ({ esquerda: 'esquerda', direita: 'direita', cima: 'cima', baixo: 'rise', drop: 'cima', rise: 'rise', slide: 'rise', popup: 'pop', mola: 'pop', pop: 'pop', zoom: 'pop' } as Record<string, LayerMove>)[anim];
      const ids = Array.isArray(a.clip_ids) ? (a.clip_ids as unknown[]).map(String) : s(a.clip_id) ? [s(a.clip_id)!] : 'all';
      const n = S().setCaptionOverride(ids, { anim: anim as CaptionAnim, ...(layer ? { textAnim: layer } : {}) });
      return { captions: n, anim };
    }
    case 'list_motions':
      return motionCatalogue();
    case 'add_motion': {
      const props = a.props && typeof a.props === 'object' ? { ...(a.props as Record<string, unknown>) } : {};
      if (s(a.code) !== undefined) props.code = s(a.code);
      const tpl = s(a.template) ?? '';
      const r = await applyMotion({ tpl, props, dur: n(a.duration) ?? templateById(tpl)?.dur ?? 3 }, { start: n(a.start), scene: a.scene === true });
      return { clip_id: r.clipId, file: r.file };
    }
    case 'motion_behind_person':
      return motionBehindPerson(s(a.clip_id) ?? '', n(a.x) ?? 0.5, n(a.y) ?? 0.45);
    case 'ring_around_person':
      return ringAroundPerson({ tpl: 'anel3d', props: { ...(a.props && typeof a.props === 'object' ? (a.props as Record<string, unknown>) : {}), text: s(a.text) ?? '' }, dur: n(a.duration) ?? 4 }, n(a.start) ?? S().playhead);
    case 'glue_motion': {
      const id = s(a.clip_id) ?? '';
      if (a.unglue === true) {
        await unglueMotion(id);
        return { clip_id: id, glued: false };
      }
      if (Array.isArray(a.quad) && a.quad.length === 4) {
        const clip = S().project.tracks.flatMap((t) => t.clips).find((c) => c.id === id);
        if (clip?.motion) S().updateClip(id, { motion: { ...clip.motion, props: { ...clip.motion.props, quad: (a.quad as unknown[]).map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [0, 0])) } } });
      }
      return { clip_id: id, glued: true, ...(await glueMotion(id)) };
    }
    case 'pin_motion': {
      const id = s(a.clip_id) ?? '';
      if (a.unpin === true) {
        unpinMotion(id);
        return { clip_id: id, pinned: false };
      }
      return { clip_id: id, pinned: true, ...(await pinMotion(id, { scale: a.scale !== false })) };
    }
    case 'update_motion': {
      const id = s(a.clip_id) ?? '';
      const clip = S().project.tracks.flatMap((t) => t.clips).find((c) => c.id === id);
      if (!clip?.motion) throw new Error('clip_id não é um motion');
      const props = { ...clip.motion.props, ...(a.props && typeof a.props === 'object' ? (a.props as Record<string, unknown>) : {}) };
      if (s(a.code) !== undefined) props.code = s(a.code);
      const r = await applyMotion({ tpl: clip.motion.tpl, props, dur: n(a.duration) ?? clip.motion.dur }, { clipId: id, scene: Boolean(props.bg) });
      return { clip_id: r.clipId, file: r.file };
    }
    case 'open_project': {
      const r = await openProject(s(a.path) ?? undefined);
      return r ? { opened: r.path, name: r.project.name } : { opened: null };
    }
    case 'review_draft':
      return reviewDraft({ frames: n(a.frames), gpu: a.gpu === true });
    case 'new_timeline': {
      S().newTimeline(s(a.name));
      return { id: S().activeTimeline, name: S().project.name };
    }
    case 'list_timelines': {
      const st = S();
      return st.timelines.map((t) => {
        const on = t.id === st.activeTimeline;
        return { id: t.id, name: on ? st.project.name : t.project.name, file: on ? st.filePath : t.filePath, dirty: on ? st.dirty : t.dirty, active: on };
      });
    }
    case 'switch_timeline': {
      const id = s(a.id);
      if (!id || !S().timelines.some((t) => t.id === id)) throw new Error('Timeline não encontrada (usa list_timelines)');
      S().switchTimeline(id);
      return { active: id, name: S().project.name };
    }
    case 'save_project':
      return { path: await saveProject(s(a.path) ?? null) };
    default:
      throw new Error(`Ferramenta desconhecida: ${name}`);
  }
}
