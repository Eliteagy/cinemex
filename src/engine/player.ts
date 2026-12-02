// Preview engine: draws the frame at the playhead on a canvas. One <video>/<audio> element per
// clip, seeked or played in sync with the timeline clock; images and captions drawn directly.
import type { Clip, Media, Project, Track } from '../types';
import { activeClip, end, gradeMath, isGraded, mediaUrl, projectDuration, speedOf, srcTime, styleOf, audioFade } from '../lib/project';
import type { CaptionStyle } from '../types';
import { drawCaption, loadFonts, onFontsChanged } from './caption';
import { applyMasks, frontLayer, type Mattes } from './mask';
import { evalFusion, hasFusion } from './fusion';
import { BFLASH, transitionState as fxState } from '../lib/fx.js';
import { drawGraphic } from './graphics';
import { propAt } from '../lib/anim.js';
import { BLEND_CANVAS } from '../lib/layerfx.js';
import { applyLayerFx } from './layerfx';
import { applyFrame } from './frame';
import { hasFrame } from '../lib/frame.js';
import { colorGL, needsLut, rememberSource } from './glcolor';
import { blendGL, colorToAlphaGL } from './glblend';
import { blendIfActive } from '../lib/pslayer.js';
import { genMedia } from '../lib/generators.js';
import { transformed, xformAt } from '../lib/xform.js';
import { audibleTracks, dbToLin, gainAt } from '../lib/audiofx.js';
import { mixer } from './audiomix';
import { proxyOf } from '../proxies';

type El = HTMLVideoElement | HTMLAudioElement;


/** Clip the Motion page is editing (its live preview replaces the rendered file in the viewer). */
export const motionHide = { id: '' };

/** Playback health of every player while it plays (read by tests through window.__cinemexPlayback):
 *  frames drawn, frames where a visible clip had no picture yet (stalls), how far video lags the clock. */
const playbackStats = { playing: false, t: 0, ticks: 0, frames: 0, stalls: 0, lagMaxMs: 0, lagSumMs: 0, lagN: 0, reset() { this.frames = this.stalls = this.lagMaxMs = this.lagSumMs = this.lagN = 0; } };
(globalThis as unknown as { __cinemexPlayback?: unknown }).__cinemexPlayback = playbackStats;

export class Player {
  private ctx: CanvasRenderingContext2D;
  private els = new Map<string, El>();
  private mixedProject: Project | null = null;
  private imgs = new Map<string, HTMLImageElement>();
  private raf = 0;
  private wallStart = 0;
  private tStart = 0;
  private lastPlaying = false;
  private lastEmitted = 0;
  private dirty = true;
  private offFonts: () => void = () => {};
  private layerCanvas: HTMLCanvasElement | null = null;
  /** Last frame where every visible video clip was ready: shown instead of black while the next one loads. */
  private lastVideo: HTMLCanvasElement | null = null;
  /** Video clips visible in the last frame drawn while playing (null when paused: scrubbing never waits). */
  private shown: Set<string> | null = null;
  /** Playback health while playing (read by tests through window.__cinemexPlayback): frames drawn,
   *  frames where a visible clip had no picture yet (stalls), and how far the video lags the clock. */
  readonly stats = playbackStats;

  constructor(
    private canvas: HTMLCanvasElement,
    private get: () => { project: Project; playhead: number; playing: boolean; shuttle?: number; userStyles?: Record<string, CaptionStyle> },
    private onTime: (t: number) => void,
    private onEnd: () => void,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    void loadFonts().then(() => (this.dirty = true));
    this.offFonts = onFontsChanged(() => (this.dirty = true));
    const loop = () => {
      this.tick();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Transparent canvas-sized layer for masked clips. */
  /** Picture of a generator clip: one colour, or nothing (a Fusion composition starts transparent). */
  private gens = new Map<string, HTMLCanvasElement>();
  private genPicture(clip: Clip, color: string | null, w: number, h: number) {
    let c = this.gens.get(clip.id);
    if (!c) {
      if (this.gens.size > 64) this.gens.clear();
      this.gens.set(clip.id, (c = document.createElement('canvas')));
    }
    const key = `${color}:${w}x${h}`;
    if (c.dataset.key !== key) {
      c.width = Math.max(2, w);
      c.height = Math.max(2, h);
      const x = c.getContext('2d')!;
      x.clearRect(0, 0, c.width, c.height);
      if (color) {
        x.fillStyle = color;
        x.fillRect(0, 0, c.width, c.height);
      }
      c.dataset.key = key;
    }
    return c;
  }

  /**
   * Adjustment layer: grades everything drawn so far (the tracks under it) with the layer's colour,
   * mixed by its opacity and its fade transitions. Same LUT as a graded clip, same order as the export.
   */
  private adjustCopy: HTMLCanvasElement | null = null;
  private adjust(clip: Clip, t: number, cw: number, ch: number, project: Project) {
    const local = t - clip.start;
    const tr = fxState(clip, local, end(clip) - clip.start);
    const mix = Math.max(0, Math.min(1, propAt(clip, 'opacity', local, 1))) * tr.alpha;
    // What is under the layer is what the Cor page measures for it (histogram, pickers).
    rememberSource(clip.id, this.canvas);
    if (mix < 0.004 || !isGraded(clip.color)) return;
    const ctx = this.ctx;
    const copy = (this.adjustCopy ??= document.createElement('canvas'));
    if (copy.width !== cw || copy.height !== ch) {
      copy.width = cw;
      copy.height = ch;
    }
    const cx = copy.getContext('2d')!;
    cx.globalCompositeOperation = 'copy';
    cx.drawImage(this.canvas, 0, 0);
    let pic: CanvasImageSource | null = null;
    if (clip.color && needsLut(clip.color)) pic = colorGL().apply(copy, cw, ch, clip.color, () => (this.dirty = true), { long: Math.max(cw, ch), frame: Math.floor(local * (project.canvas.fps || 30)) });
    const g = gradeMath(clip.color);
    ctx.save();
    ctx.globalAlpha = mix;
    if (pic) ctx.drawImage(pic, 0, 0, cw, ch);
    else {
      // Without WebGL: the canvas filters of the old grade.
      ctx.filter = `brightness(${g.bright}) contrast(${g.contrast}) saturate(${g.saturation})`;
      ctx.drawImage(copy, 0, 0);
      ctx.filter = 'none';
    }
    if (g.vignette > 0) {
      const r = Math.hypot(cw, ch) / 2;
      const grad = ctx.createRadialGradient(cw / 2, ch / 2, r * (0.75 - g.vignette * 0.35), cw / 2, ch / 2, r);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${0.35 + g.vignette * 0.5})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cw, ch);
    }
    ctx.restore();
  }

  private layer(w: number, h: number) {
    const c = (this.layerCanvas ??= document.createElement('canvas'));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const x = c.getContext('2d')!;
    x.clearRect(0, 0, w, h);
    return x;
  }

  private fusionPool = new Map<string, HTMLCanvasElement>();
  private fusionInput: HTMLCanvasElement | null = null;

  /** Run the clip's node graph on the layer (MediaIn = the framed clip). */
  private runFusion(clip: Clip, local: number, cw: number, ch: number, media: Map<string, Media>, playing: boolean, used: Set<string>) {
    const layer = this.layerCanvas!;
    const input = (this.fusionInput ??= document.createElement('canvas'));
    input.width = cw;
    input.height = ch;
    input.getContext('2d')!.drawImage(layer, 0, 0);
    const out = evalFusion(
      clip.fusion!,
      {
        w: cw,
        h: ch,
        local,
        input,
        media: (node, mediaId) => {
          const m = media.get(mediaId);
          if (!m) return null;
          if (m.kind === 'image') {
            const img = this.image(m);
            return img.naturalWidth ? img : null;
          }
          // A Media node plays its file from the start of the clip, looping.
          const key = `${clip.id}/${node.id}`;
          const el = this.element({ id: key }, m) as HTMLVideoElement;
          used.add(key);
          const t = m.duration > 0 ? local % m.duration : local;
          this.sync(el, t, playing, 0, 1);
          return el.readyState >= 2 ? el : null;
        },
        mediaSize: (_node, mediaId) => {
          const m = media.get(mediaId);
          return m ? { w: m.width || 1920, h: m.height || 1080 } : null;
        },
      },
      this.fusionPool,
    );
    const lx = layer.getContext('2d')!;
    lx.clearRect(0, 0, cw, ch);
    if (out) lx.drawImage(out, 0, 0);
  }

  private probe: CanvasRenderingContext2D | null = null;
  /** True when the video element has no picture to give yet (draws fully transparent). */
  private emptyFrame(v: HTMLVideoElement) {
    if (!this.probe) {
      const c = document.createElement('canvas');
      c.width = 2;
      c.height = 2;
      this.probe = c.getContext('2d', { willReadFrequently: true });
    }
    const p = this.probe;
    if (!p) return false;
    p.clearRect(0, 0, 2, 2);
    try {
      p.drawImage(v, 0, 0, 2, 2);
      const d = p.getImageData(0, 0, 2, 2).data;
      return d[3] === 0 && d[7] === 0 && d[11] === 0 && d[15] === 0;
    } catch {
      return false;
    }
  }

  invalidate() {
    this.dirty = true;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.offFonts();
    for (const el of this.els.values()) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    this.els.clear();
  }

  /** sound=true: only the sound of the media is needed (footage sound on an audio track). */
  private element(clip: Clip | { id: string }, m: Media, sound = false): El {
    let el = this.els.get(clip.id);
    // Heavy footage plays from its proxy when there is one (src/proxies.ts); the export uses the original.
    const file = (m.kind === 'video' && proxyOf(m.path)) || m.path;
    this.lastUse.set(clip.id, performance.now());
    if (!el || el.dataset.src !== file) {
      if (el) this.release(clip.id);
      el = document.createElement(m.kind === 'audio' || sound ? 'audio' : 'video');
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      el.dataset.src = file;
      el.src = mediaUrl(file);
      if (el instanceof HTMLVideoElement) el.playsInline = true;
      el.addEventListener('seeked', () => (this.dirty = true));
      el.addEventListener('loadeddata', () => (this.dirty = true));
      this.els.set(clip.id, el);
    }
    return el;
  }

  /** When each element was last needed: idle ones are let go (each holds a decoder and a file). */
  private lastUse = new Map<string, number>();
  private release(id: string) {
    const el = this.els.get(id);
    if (!el) return;
    el.pause();
    mixer.forget(el);
    el.removeAttribute('src');
    el.load();
    this.els.delete(id);
    this.lastUse.delete(id);
  }

  private image(m: Media) {
    let img = this.imgs.get(m.id);
    if (!img) {
      img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => (this.dirty = true);
      img.src = mediaUrl(m.path);
      this.imgs.set(m.id, img);
    }
    return img;
  }

  private lastRate = 0;
  private tick() {
    const { project, playhead, playing, shuttle } = this.get();
    if (this.canvas.isConnected && this.canvas.width > 0) {
      playbackStats.ticks++;
      playbackStats.playing = playing;
      playbackStats.t = playhead;
    }
    // JKL shuttle: any speed other than 1x forward is drawn as a fast scrub (the media elements are
    // paused and seek each frame), so reverse and 2x-8x work on every kind of media.
    const rate = playing ? (shuttle || 1) : 0;
    const scrubbing = playing && rate !== 1;
    if (rate !== this.lastRate) {
      this.lastRate = rate;
      this.lastPlaying = false;
    }
    let t = playhead;
    if (playing) {
      // Started, or the user moved the playhead while playing: restart the clock from there.
      if (!this.lastPlaying || Math.abs(playhead - this.lastEmitted) > 0.05) {
        this.wallStart = performance.now();
        this.tStart = playhead;
      }
      t = this.tStart + ((performance.now() - this.wallStart) / 1000) * rate;
      const total = projectDuration(project);
      if (t >= total) {
        t = total;
        this.onEnd();
      } else if (t <= 0 && rate < 0) {
        // Only reverse play (JKL) stops at the start: forward play from 0:00 has t = 0 on its first
        // frame and used to stop at once ("play does nothing").
        t = 0;
        this.onEnd();
      }
      this.lastEmitted = t;
      this.onTime(t);
    } else if (this.lastPlaying) this.dirty = true;
    if (!playing && Math.abs(t - this.tStart) > 1e-6) {
      this.tStart = t;
      this.dirty = true;
    }
    this.lastPlaying = playing;
    if (playing || this.dirty) this.draw(project, t, playing && !scrubbing);
  }

  private sync(el: El, target: number, playing: boolean, volume: number, rate = 1) {
    if (el.playbackRate !== rate) el.playbackRate = rate;
    el.preservesPitch = true;
    el.volume = Math.max(0, Math.min(1, volume));
    el.muted = volume <= 0;
    if (playing) {
      if (el.paused) {
        el.currentTime = target;
        void el.play().catch(() => {});
      } else if (Math.abs(el.currentTime - target) > 0.3) el.currentTime = target;
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - target) > 0.02 && !el.seeking) el.currentTime = target;
    }
  }

  private byIdCache: Map<string, Clip> | null = null;
  private draw(project: Project, t: number, playing: boolean) {
    this.dirty = false;
    this.byIdCache = null;
    const { w: W, h: H } = project.canvas;
    const scale = Math.min(1, 1280 / Math.max(W, H)); // preview resolution cap
    const cw = Math.round(W * scale);
    const ch = Math.round(H * scale);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    const ctx = this.ctx;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cw, ch);
    const media = new Map(project.media.map((m) => [m.id, m]));
    const used = new Set<string>();
    // Parts of clips that go over the captions ("front" masks), drawn after the text.
    const fronts: { canvas: HTMLCanvasElement; alpha: number; slide: number }[] = [];
    let missing = false;
    const nowShown = new Set<string>();

    const heard = audibleTracks(project.tracks);
    if (project !== this.mixedProject) {
      this.mixedProject = project;
      mixer.update(project);
    }
    for (const track of project.tracks) {
      const found = track.hidden && track.kind === 'video' ? null : activeClip(track, t);
      // The Motion page draws the clip it is editing live on top: the rendered file is skipped meanwhile.
      const clip = found && found.id === motionHide.id ? null : found;
      // Audio of every active media clip, also on hidden video tracks.
      const audible = track.kind === 'audio' || track.kind === 'video' ? activeClip(track, t) : null;
      if (audible) {
        const m = media.get(audible.mediaId ?? '');
        if (m && m.kind !== 'image') {
          const el = this.element(audible, m, track.kind === 'audio');
          used.add(audible.id);
          const fade = audioFade(audible, t - audible.start);
          // A silent video clip plays no sound: its sound is the linked clip on an audio track.
          const quiet = !heard.has(track.id) || (track.kind === 'video' && audible.silent);
          const gain = quiet ? 0 : (audible.volume ?? 1) * fade * dbToLin(gainAt(audible.gainKeys, t - audible.start));
          // Through the track's bus (EQ, compressor, pan, fader, meters); plain element volume if Web Audio is missing.
          const routed = mixer.route(el, track, gain, playing);
          this.sync(el, srcTime(audible, t), playing, routed ? (gain > 0 ? 1 : 0) : Math.min(1, gain), speedOf(audible));
        }
      }
      if (!clip || track.kind !== 'video') continue;
      // Adjustment layer: no picture of its own, its grade changes what is already drawn under it.
      if (clip.gen === 'adjustment' && !clip.mediaId) {
        this.adjust(clip, t, cw, ch, project);
        continue;
      }
      // A solid colour or a Fusion composition is a picture the size of the canvas (src/lib/generators.js).
      const gen = clip.mediaId ? null : genMedia(clip, project.canvas);
      const m = media.get(clip.mediaId ?? '') ?? gen;
      if (!m) continue;
      const src: CanvasImageSource | null = gen ? this.genPicture(clip, gen.gen === 'solid' ? gen.color : null, cw, ch) : m.kind === 'image' ? this.image(m) : (this.els.get(clip.id) as HTMLVideoElement | undefined) ?? null;
      // An image that has not finished decoding would draw nothing (black): treat it as still loading.
      if (src instanceof HTMLImageElement && !src.complete) {
        missing = true;
        this.dirty = true;
        continue;
      }
      const sw = src instanceof HTMLVideoElement ? src.videoWidth : src instanceof HTMLImageElement ? src.naturalWidth : src instanceof HTMLCanvasElement ? src.width : 0;
      const sh = src instanceof HTMLVideoElement ? src.videoHeight : src instanceof HTMLImageElement ? src.naturalHeight : src instanceof HTMLCanvasElement ? src.height : 0;
      // A clip that just became visible waits for its first presented frame (requestVideoFrameCallback),
      // at most 250 ms, so the cut never shows an empty frame.
      if (src instanceof HTMLVideoElement && this.shown !== null && !this.shown.has(clip.id)) {
        src.dataset.vfc = String(performance.now());
        src.dataset.since = src.dataset.vfc;
        // Wait for a presented frame of the right moment (a stale frame from the parked position does not count).
        const want = srcTime(clip, t);
        const cb: VideoFrameRequestCallback = (_now, md) => {
          if (Math.abs(md.mediaTime - want) < 0.3 || !src.dataset.vfc) {
            src.dataset.vfc = '';
            this.dirty = true;
          } else src.requestVideoFrameCallback(cb);
        };
        src.requestVideoFrameCallback?.(cb);
      }
      nowShown.add(clip.id);
      const waiting = src instanceof HTMLVideoElement && Boolean(src.dataset.vfc) && performance.now() - Number(src.dataset.vfc) < 400;
      // Right after a cut the decoder can hand over an empty picture: probe it on a 2x2 canvas
      // (an empty frame draws nothing, alpha 0; real black footage is opaque).
      const fresh = src instanceof HTMLVideoElement && performance.now() - Number(src.dataset.since || 0) < 400;
      const empty = fresh && src instanceof HTMLVideoElement && src.readyState >= 2 && !src.seeking && this.emptyFrame(src);
      if (!src || !sw || !sh || waiting || empty || (src instanceof HTMLVideoElement && (src.readyState < 2 || src.seeking))) {
        if (playing) this.stats.stalls++;
        missing = true;
        this.dirty = true;
        continue;
      }
      if (playing && src instanceof HTMLVideoElement) {
        const lag = Math.abs(src.currentTime - srcTime(clip, t)) * 1000;
        this.stats.lagSumMs += lag;
        this.stats.lagN++;
        if (lag > this.stats.lagMaxMs) this.stats.lagMaxMs = lag;
      }
      // Sideways footage: framing uses the rotated size (export: transpose before scale).
      const orient = clip.orient ?? 0;
      const side = orient === 90 || orient === 270;
      const ow = side ? sh : sw;
      const oh = side ? sw : sh;
      const k = clip.fit === 'fit' ? Math.min(cw / ow, ch / oh) : Math.max(cw / ow, ch / oh);
      const dw = ow * k;
      const dh = oh * k;
      // Reframing a filled clip: slide the picture inside its overflow (frameX/Y -1..1), as the export's crop x/y.
      const fillX = clip.fit === 'fit' ? 0 : (-Math.max(-1, Math.min(1, clip.frameX ?? 0)) * Math.max(0, dw - cw)) / 2;
      const fillY = clip.fit === 'fit' ? 0 : (-Math.max(-1, Math.min(1, clip.frameY ?? 0)) * Math.max(0, dh - ch)) / 2;
      const local = t - clip.start;
      const tr = fxState(clip, local, end(clip) - clip.start);
      // Zoom/pan keyframes: the frame point (cx, cy) goes to the centre, scaled by z (as the export's zoompan).
      const z = Math.max(1, propAt(clip, 'zoom', local, 1)) * tr.zoom;
      const rot = ((propAt(clip, 'rotate', local, 0) + tr.rotate) * Math.PI) / 180;
      const opacity = Math.max(0, Math.min(1, propAt(clip, 'opacity', local, 1)));
      const blurPx = tr.blur * Math.min(cw, ch);
      const cx = Math.max(0.5 / z, Math.min(1 - 0.5 / z, 0.5 + propAt(clip, 'x', local, 0)));
      const cy = Math.max(0.5 / z, Math.min(1 - 0.5 / z, 0.5 + propAt(clip, 'y', local, 0)));
      // Masked or Fusion clips are drawn on their own layer (no slide/fade), processed, then composited.
      const fused = hasFusion(clip.fusion);
      // Rotation, opacity, transition blur and flash/dip are applied when the clip layer is
      // composited (after masks and Fusion), in the same order as the export.
      // Picture-in-picture / split screen (scale, px, py; parents): applied when the layer is composited,
      // after masks and crop, like the export (xform.js).
      const byId = (this.byIdCache ??= new Map(project.tracks.flatMap((tk) => tk.clips.map((c) => [c.id, c] as [string, Clip]))));
      const xf = transformed(clip, byId) ? xformAt(clip, local, byId, W, H) : null;
      const masked = Boolean(xf) || Boolean(clip.masks?.length) || fused || Math.abs(rot) > 1e-4 || opacity < 0.999 || blurPx > 0.3 || tr.white > 0 || tr.black > 0 || tr.bright > 0 || Boolean(clip.effects?.length) || Boolean(clip.matte) || Boolean(clip.blend && clip.blend !== 'normal') || blendIfActive(clip.blendIf) || Boolean(clip.colorToAlpha) || hasFrame(clip.frame);
      const x = masked ? this.layer(cw, ch) : ctx;
      const alpha = masked ? 1 : tr.alpha;
      const slide = masked ? 0 : tr.slide;
      x.save();
      x.globalAlpha = alpha;
      x.beginPath();
      x.rect(slide * cw, 0, cw, ch);
      x.clip();
      x.translate(cw / 2 + slide * cw, ch / 2);
      x.scale(z, z);
      x.translate(-cx * cw, -cy * ch);
      const graded = isGraded(clip.color);
      // Colour: the same 3D LUT as the export (src/lib/develop.js), applied on the GPU at the size the
      // frame is drawn (never above the source). Without WebGL it falls back to the old canvas filters.
      let pic: CanvasImageSource = src;
      let gpu = false;
      rememberSource(clip.id, src);
      if (clip.color && needsLut(clip.color)) {
        const sc = Math.min(1, k * z);
        // Detail tools size themselves on the canvas's long edge, in this picture's pixels (the export
        // works on the framed W×H clip, before zoom).
        const long = (Math.max(cw, ch) / k) * sc;
        const out = colorGL().apply(src as TexImageSource, Math.max(2, sw * sc), Math.max(2, sh * sc), clip.color, () => (this.dirty = true), { long, frame: Math.floor(local * (project.canvas.fps || 30)) });
        if (out) {
          pic = out;
          gpu = true;
        }
      }
      const g = graded ? gradeMath(clip.color) : null;
      const legacy = g && !gpu;
      if (legacy) x.filter = `brightness(${g.bright}) contrast(${g.contrast}) saturate(${g.saturation})`;
      if (orient) {
        x.save();
        x.translate(cw / 2, ch / 2);
        x.rotate((-orient * Math.PI) / 180);
        x.drawImage(pic, (-sw * k) / 2 + fillX, (-sh * k) / 2 + fillY, sw * k, sh * k);
        x.restore();
      } else x.drawImage(pic, (cw - dw) / 2 + fillX, (ch - dh) / 2 + fillY, dw, dh);
      x.filter = 'none';
      if (legacy) {
        // Temperature: multiply by a warm/cool tint (same factors as the export's colorchannelmixer).
        if (g.warm.some((w) => Math.abs(w - 1) > 1e-3)) {
          const top = Math.max(...g.warm);
          x.globalCompositeOperation = 'multiply';
          x.fillStyle = `rgb(${g.warm.map((w) => Math.round((w / top) * 255)).join(',')})`;
          x.fillRect((cw - dw) / 2 + fillX, (ch - dh) / 2 + fillY, dw, dh);
          x.globalCompositeOperation = 'source-over';
          x.globalAlpha = alpha;
        }
      }
      x.restore();
      if (g && g.vignette > 0) {
        x.save();
        x.globalAlpha = alpha;
        const r = Math.hypot(cw, ch) / 2;
        const grad = x.createRadialGradient(cw / 2, ch / 2, r * (0.75 - g.vignette * 0.35), cw / 2, ch / 2, r);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(0,0,0,${0.35 + g.vignette * 0.5})`);
        x.fillStyle = grad;
        x.fillRect(0, 0, cw, ch);
        x.restore();
      }
      if (masked) {
        if (fused) this.runFusion(clip, local, cw, ch, media, playing, used);
        // Person mattes: their grey video framed exactly like the clip (same fit, zoom and pan).
        const mattes: Mattes = new Map();
        for (const mk of clip.masks ?? []) {
          if (mk.shape !== 'person' || !mk.matte) continue;
          const key = `matte:${clip.id}:${mk.id}`;
          const el = this.element({ id: key }, { id: key, path: mk.matte.file, kind: 'video' } as Media) as HTMLVideoElement;
          used.add(key);
          this.sync(el, Math.max(0, srcTime(clip, t) - mk.matte.in), playing, 0, speedOf(clip));
          if (el.readyState < 2) continue;
          const mc = document.createElement('canvas');
          mc.width = cw;
          mc.height = ch;
          const mx = mc.getContext('2d')!;
          mx.fillStyle = '#000';
          mx.fillRect(0, 0, cw, ch);
          mx.translate(cw / 2, ch / 2);
          mx.scale(z, z);
          mx.translate(-cx * cw, -cy * ch);
          // The matte is made from the source as recorded (sideways footage stays sideways), so it is
          // turned like the picture (export: the same transpose in `geo`).
          if (orient) {
            mx.translate(cw / 2, ch / 2);
            mx.rotate((-orient * Math.PI) / 180);
            mx.drawImage(el, (-sw * k) / 2 + fillX, (-sh * k) / 2 + fillY, sw * k, sh * k);
          } else mx.drawImage(el, (cw - dw) / 2 + fillX, (ch - dh) / 2 + fillY, dw, dh);
          mattes.set(mk.id, mc);
        }
        if (clip.masks?.length) {
          applyMasks(this.layerCanvas!, clip.masks, local, end(clip) - clip.start, mattes);
          const fr = frontLayer(this.layerCanvas!, clip.masks, local, end(clip) - clip.start, mattes);
          if (fr) fronts.push({ canvas: fr, alpha: tr.alpha, slide: tr.slide });
        }
        // Color to Alpha before the effects (export: first step of layerFx).
        if (clip.colorToAlpha) colorToAlphaGL(this.layerCanvas!, clip.colorToAlpha);
        if (clip.effects?.length || clip.matte) {
          applyLayerFx(this.layerCanvas!, clip, local, W, H, (mediaId) => {
            const mm = media.get(mediaId);
            if (!mm) return null;
            if (mm.kind === 'image') {
              const img = this.image(mm);
              return img.complete && img.naturalWidth ? img : null;
            }
            // A video matte plays from the clip's start, looping (same as the export).
            const key = `${clip.id}/matte`;
            const el = this.element({ id: key }, mm) as HTMLVideoElement;
            used.add(key);
            this.sync(el, mm.duration > 0 ? local % mm.duration : local, playing, 0, 1);
            return el.readyState >= 2 ? el : null;
          });
        }
        // Moldura e fundo: after everything that works on the picture, before it is composited.
        if (hasFrame(clip.frame)) applyFrame(this.layerCanvas!, clip.frame, W, H);
        const layer = this.layerCanvas!;
        // Blend modes: the clip is drawn into its own layer, then blended with what is under it on the
        // GPU with the export's formulas (glblend.ts). Without WebGL: the canvas's own operations.
        const bif = blendIfActive(clip.blendIf);
        const bm = clip.blend && clip.blend !== 'normal' ? clip.blend : bif ? 'normal' : null;
        const gb = bm && !blendGL().failed ? blendGL() : null;
        const d = gb ? gb.target(cw, ch) : ctx;
        d.save();
        d.globalCompositeOperation = gb ? 'source-over' : (BLEND_CANVAS[clip.blend ?? 'normal'] ?? 'source-over');
        d.globalAlpha = tr.alpha * opacity;
        d.translate(cw / 2 + tr.slide * cw + (xf ? (xf.x * cw) / W : 0), ch / 2 + (xf ? (xf.y * ch) / H : 0));
        if (xf) d.scale(xf.s, xf.s);
        d.rotate(rot + (xf ? (xf.pr * Math.PI) / 180 : 0));
        d.beginPath();
        d.rect(-cw / 2, -ch / 2, cw, ch);
        d.clip();
        if (blurPx > 0.3 && tr.blurDir) {
          // Horizontal motion blur (whip): average of shifted copies, like gblur with sigmaV ~ 0.
          const n = 9;
          const a0 = d.globalAlpha;
          for (let i = 0; i < n; i++) {
            d.globalAlpha = a0 / (i + 1);
            d.drawImage(layer, -cw / 2 + (i / (n - 1) - 0.5) * 4 * blurPx, -ch / 2);
          }
          d.globalAlpha = a0;
        } else {
          if (blurPx > 0.3) d.filter = `blur(${blurPx}px)`;
          d.drawImage(layer, -cw / 2, -ch / 2);
          d.filter = 'none';
        }
        d.globalCompositeOperation = 'source-over';
        if (gb) {
          d.restore();
          if (!gb.composite(ctx, bm!, clip.blendIf)) ctx.drawImage(gb.layer, 0, 0);
          // The flashes below draw on the result with the clip's own transform.
          ctx.save();
          ctx.globalAlpha = tr.alpha * opacity;
          ctx.translate(cw / 2 + tr.slide * cw + (xf ? (xf.x * cw) / W : 0), ch / 2 + (xf ? (xf.y * ch) / H : 0));
          if (xf) ctx.scale(xf.s, xf.s);
          ctx.rotate(rot + (xf ? (xf.pr * Math.PI) / 180 : 0));
          ctx.beginPath();
          ctx.rect(-cw / 2, -ch / 2, cw, ch);
          ctx.clip();
        }
        ctx.globalCompositeOperation = 'source-over';
        if (tr.bright > 0) {
          // Brightness Flash: add the picture again (gain) and white (lift); 'lighter' adds and clips like the export.
          const a0 = ctx.globalAlpha;
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a0 * Math.min(1, BFLASH.gain * tr.bright);
          ctx.drawImage(layer, -cw / 2, -ch / 2);
          ctx.globalAlpha = a0;
          ctx.fillStyle = `rgba(255,255,255,${BFLASH.lift * tr.bright})`;
          ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
          ctx.globalCompositeOperation = 'source-over';
        }
        if (tr.white > 0 || tr.black > 0) {
          ctx.fillStyle = tr.white > 0 ? `rgba(255,255,255,${tr.white})` : `rgba(0,0,0,${tr.black})`;
          ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
        }
        ctx.restore();
      }
    }

    // Preload: the next clip of every video track is opened and parked on its first frame, so the
    // cut does not wait for a 4K file to load (that wait showed black at every cut).
    for (const track of project.tracks) {
      if (track.kind !== 'video' || track.hidden) continue;
      const next = track.clips.find((c) => c.start > t + 1e-3 && c.start - t < 2.5);
      const m = next ? media.get(next.mediaId ?? '') : undefined;
      if (next && m?.kind === 'image') {
        const img = this.image(m);
        if (!img.dataset.decoding) {
          img.dataset.decoding = '1';
          void img.decode().catch(() => {});
        }
        continue;
      }
      if (!next || !m || m.kind !== 'video' || used.has(next.id)) continue;
      const el = this.element(next, m);
      used.add(next.id);
      this.sync(el, next.in, false, 0, 1);
    }
    // The same for sound: the next clip of each audio track is opened and parked at its start, so the
    // cut does not wait for the file (a cold open + seek in a 4K file made the sound and picture stutter).
    for (const track of project.tracks) {
      if (track.kind !== 'audio') continue;
      const next = track.clips.find((c) => c.start > t + 1e-3 && c.start - t < 2.5);
      const m = next ? media.get(next.mediaId ?? '') : undefined;
      if (!next || !m || m.kind === 'image' || used.has(next.id)) continue;
      const el = this.element(next, m, true);
      used.add(next.id);
      this.sync(el, next.in, false, 0, 1);
    }
    const now = performance.now();
    for (const [id, el] of this.els) {
      if (used.has(id)) continue;
      if (!el.paused) el.pause();
      if (now - (this.lastUse.get(id) ?? 0) > 5000) this.release(id);
    }

    this.shown = playing ? nowShown : null;
    if (playing) this.stats.frames++;
    // A clip that is still loading keeps the last good picture instead of flashing black.
    const last = (this.lastVideo ??= document.createElement('canvas'));
    if (missing && last.width === cw && last.height === ch) ctx.drawImage(last, 0, 0);
    else if (!missing) {
      if (last.width !== cw || last.height !== ch) {
        last.width = cw;
        last.height = ch;
      }
      last.getContext('2d')!.drawImage(this.canvas, 0, 0);
    }

    // Texts (titles, captions, graphics) are clips on the video tracks, drawn over the picture.
    // Tracks marked `front` go over the person cut out by "front" masks (same order as the export).
    const split = fronts.length > 0;
    for (const track of project.tracks) if (track.kind !== 'audio' && !track.hidden && !(split && track.front)) this.drawText(track, t, cw, ch, project);
    for (const f of fronts) {
      ctx.save();
      ctx.globalAlpha = f.alpha;
      ctx.drawImage(f.canvas, f.slide * cw, 0);
      ctx.restore();
    }
    if (split) for (const track of project.tracks) if (track.kind !== 'audio' && !track.hidden && track.front) this.drawText(track, t, cw, ch, project);
  }

  private drawText(track: Track, t: number, cw: number, ch: number, project: Project) {
    const userStyles = this.get().userStyles;
    for (const c of track.clips) {
      if (t < c.start || t >= end(c)) continue;
      if (c.graphic) {
        drawGraphic(this.ctx, c.graphic, t - c.start, end(c) - c.start, project.canvas.w, project.canvas.h, cw, ch, this.lastVideo);
        continue;
      }
      if (!c.text) continue;
      drawCaption(this.ctx, { text: c.text, words: c.words, keyword: c.keyword, x: c.x, y: c.y, size: c.size, lines: c.lines, override: c.override }, styleOf(c, project, userStyles), t - c.start, end(c) - c.start, cw, ch);
    }
  }
}
