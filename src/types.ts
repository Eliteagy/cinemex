// Cinemex project model. Saved as readable JSON (.ecproj). Times are in seconds.

export interface Word {
  w: string;
  s: number;
  e: number;
}

export type MediaKind = 'video' | 'audio' | 'image';

/** Viewer proxy of a heavy video (electron/proxy.cjs). */
export interface ProxyState {
  status: 'queued' | 'making' | 'ready' | 'failed' | 'cancelled';
  progress: number;
  proxy: string | null;
  error?: string | null;
}
export type ProxyMedia = Pick<Media, 'path' | 'kind' | 'width' | 'height' | 'duration'>;

/** Vídeo IA (electron/aivideo-gen.cjs). */
export interface AiVideoModel {
  id: string;
  label: string;
  note: string;
}
export interface AiVideoShot {
  prompt: string;
  duration: number;
  voice: string;
  stock: string;
}
export interface AiVideoPlan {
  title: string;
  ratio: string;
  shots: AiVideoShot[];
}
export interface AiVideoResult {
  title: string;
  ratio: string;
  dir: string;
  shots: (AiVideoShot & { path: string | null; cached?: boolean; error?: string })[];
}

/** A video the Gui made (or a project) on the Biblioteca page (electron/library.cjs). */
export interface LibraryItem {
  id: string;
  path: string;
  kind: 'export' | 'short' | 'ia' | 'fonte' | 'project';
  name: string;
  /** When it was made/saved (ms). */
  at: number;
  duration?: number;
  width?: number;
  height?: number;
  /** Where the Gui stopped watching (s), 0 = not started or finished. */
  progress: number;
  /** Cached poster (path), null until made. */
  thumb: string | null;
  project?: string;
}

export interface Media {
  id: string;
  path: string;
  name: string;
  kind: MediaKind;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  thumb?: string | null;
  /** Word-level transcript of the whole file (source time), cached after the first transcription. */
  transcript?: Word[];
  /** Options the transcript was made with (model|language|task|prompt); a change transcribes again. */
  transcriptKey?: string;
  /** Notes made from the transcript (src/lib/notes.js): 5-point summary, key points, chapters. */
  notes?: import('./lib/notes').Notes;
  /** Audio peaks, 100 per second, 0-255, base64 (waveform). */
  peaks?: string;
}

/** fade, slide (existing) and whip, zoom, spin, flash, dip, blur (src/lib/fx.js). */
export type TransitionType = 'fade' | 'slide' | 'whip' | 'zoom' | 'spin' | 'flash' | 'dip' | 'blur' | 'bflash';
export interface Transition {
  type: TransitionType;
  /** Seconds on the timeline. */
  d: number;
}

/** Interpolation of the segment that starts at a keyframe (src/lib/anim.js), like After Effects. */
export type Ease = 'smooth' | 'linear' | 'hold' | 'easy' | 'easy_in' | 'easy_out' | 'apple' | 'apple_out' | 'apple_pop' | 'bezier';
/** A keyframe: t is seconds from the clip start (timeline), v the value. */
export interface Keyframe {
  t: number;
  v: number;
  /** How the value travels to the next keyframe (default smooth). */
  ease?: Ease;
  /** ease 'bezier': cubic-bezier [x1, y1, x2, y2] (AE graph editor / CSS). */
  bz?: [number, number, number, number];
}

/** Expression-like modifier of an animated property (AE wiggle, loopOut, overshoot). */
export type Modifier =
  | { type: 'wiggle'; freq: number; amp: number; seed?: string }
  | { type: 'loop'; mode: 'cycle' | 'pingpong' }
  | { type: 'overshoot'; amp: number; freq: number; decay: number };

/** Blend mode of a clip over what is underneath (AE layer modes). */
export type BlendMode = 'normal' | 'darken' | 'multiply' | 'colorburn' | 'linearburn' | 'lighten' | 'screen' | 'colordodge' | 'add' | 'overlay' | 'softlight' | 'hardlight' | 'vividlight' | 'linearlight' | 'pinlight' | 'hardmix' | 'difference' | 'exclusion' | 'subtract' | 'divide' | 'reflect' | 'glow' | 'negation';

/** Track matte (AE): the clip shows only inside a text, or inside the alpha/brightness of a media file. */
export type Matte =
  | { kind: 'text'; text: string; font?: string; size?: number; x?: number; y?: number; invert?: boolean }
  | { kind: 'media'; mediaId: string; mode: 'alpha' | 'luma'; invert?: boolean };

/** Layer effects (AE effect stack). Lengths are fractions of the frame's shorter side; colours #RRGGBB. */
export type Effect =
  | { id: string; type: 'shadow'; color: string; opacity: number; distance: number; angle: number; softness: number }
  | { id: string; type: 'glow'; radius: number; intensity: number }
  | { id: string; type: 'sweep'; color: string; angle: number; width: number; intensity: number; start: number; duration: number }
  | { id: string; type: 'gradient'; c0: string; c1: string; x0: number; y0: number; x1: number; y1: number; opacity: number }
  /** Photoshop layer styles (src/lib/pslayer.js): sizes are fractions of the frame's shorter side. */
  | { id: string; type: 'stroke'; color: string; size: number; position: 'outside' | 'inside' | 'center'; opacity: number }
  | { id: string; type: 'innerShadow'; color: string; opacity: number; distance: number; angle: number; softness: number }
  | { id: string; type: 'outerGlow'; color: string; opacity: number; size: number; spread: number }
  | { id: string; type: 'innerGlow'; color: string; opacity: number; size: number; spread: number };
/** rotate in degrees (-180..180), opacity 0..1. */
export type KeyProp = 'zoom' | 'x' | 'y' | 'rotate' | 'opacity' | 'scale' | 'px' | 'py';

/** Colour grade of a clip. All sliders -1..1 (0 = untouched); vignette 0..1. */
export interface Grade {
  exposure?: number;
  contrast?: number;
  saturation?: number;
  temperature?: number;
  vignette?: number;
  /** Path of a .cube LUT applied after the sliders (composed into the same 3D LUT as the grade). */
  lut?: string;
  /** Lightroom-style develop settings (LightCraft units, src/lib/develop.js). */
  dev?: import('./lib/develop.js').DevSettings;
}

/** Mask (like Premiere's): a shape on the frame that limits an effect, or cuts the clip out. */
/** front = this part of the clip is drawn again over the captions (captions go behind it). */
export type MaskMode = 'cut' | 'blur' | 'pixelate' | 'darken' | 'front';
export interface Mask {
  id: string;
  /** ellipse / rect; pen = drawn shape (points); person = the person cut out by the matte engine. */
  shape: 'ellipse' | 'rect' | 'pen' | 'person';
  /** pen: corners of the drawn shape, fractions of the frame, closed. */
  points?: [number, number][];
  /** person: grey matte video (white = person) for the source range [in, out], made by engine/matte.py; px/py = where the Gui clicked. */
  matte?: { file: string; in: number; out: number; px: number; py: number };
  /** Centre and size as fractions of the frame (0..1). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Soft edge, fraction of the frame's shorter side (0..0.2). */
  feather: number;
  invert: boolean;
  mode: MaskMode;
  /** Strength of blur/pixelate/darken, 0..1. */
  amount: number;
  /** Optional movement: centre at the clip's end (linear from x/y). */
  toX?: number;
  toY?: number;
}

/** Fusion (node compositing, like DaVinci's): nodes and the links between them. */
export type FNodeType = 'mediaIn' | 'mediaOut' | 'media' | 'background' | 'merge' | 'transform' | 'chroma' | 'rectangle' | 'ellipse' | 'blur' | 'glow' | 'color' | 'grain' | 'letterbox' | 'tiltshift' | 'irisblur' | 'lensflare' | 'relight';
export interface FNode {
  id: string;
  type: FNodeType;
  /** Position in the node editor (pixels). */
  x: number;
  y: number;
  p: Record<string, number | string | boolean>;
  /** Keyframes of the node's numeric settings (t = seconds from the clip start): the setting is animated, like in Resolve's Fusion. */
  k?: Record<string, Keyframe[]>;
}
/** Output of `from` goes into input number `port` of `to`. */
export interface FLink {
  from: string;
  to: string;
  port: number;
}
export interface Fusion {
  nodes: FNode[];
  links: FLink[];
}

export interface AudioSettings {
  /** Loudness normalisation for social media (-14 LUFS). */
  normalize?: boolean;
  /** Lower the music while someone speaks (sidechain). */
  duck?: boolean;
}
/** Adjustment layer (its grade applies to what is under it), solid colour, Fusion composition. */
export type GenKind = 'adjustment' | 'solid' | 'fusion';
export type Keyframes = Partial<Record<KeyProp, Keyframe[]>>;

/** 'text' is the old captions track: such tracks become video tracks when a project is opened (texts are clips on video tracks). */
export type TrackKind = 'video' | 'text' | 'audio';

/** Background behind a framed clip: nothing (the tracks below show), one colour, or a two-colour gradient. */
export type FrameBg = { kind: 'none' } | { kind: 'color'; color?: string } | { kind: 'gradient'; preset?: string; from?: string; to?: string; angle?: number };
export interface Frame {
  /** Margin on each side, fraction of the canvas (0..0.35). */
  padding: number;
  /** Corner radius, fraction of the picture's short side (0..0.5). */
  radius: number;
  /** Shadow strength, 0..1. */
  shadow: number;
  /** Outline width, fraction of the canvas's short side (0..0.02). */
  border: number;
  borderColor: string;
  bg: FrameBg;
}

/** A motion of the Motion page: template id, its props, length (s) and whether it is an overlay or a scene. */
export interface MotionSpec {
  tpl: string;
  props: Record<string, unknown>;
  dur: number;
}

/** Brand kit of a client (electron/brands.cjs): colours #RRGGBB, font family, logo file. */
export interface BrandKit {
  name: string;
  primary: string;
  secondary: string;
  text: string;
  font: string;
  logo?: string;
}

/** earshot critique of the mix (electron/earshot.cjs). */
export interface EarshotReport {
  verdict: string;
  score: number | null;
  duration: number;
  actions: { weight: string; metric: string; text: string }[];
  tips: string[];
  metrics: { metric: string; label: string; value: number | null; unit: string; status: string; weight: string; range: [number | null, number | null] | null }[];
}

/** A sound effect: Cinemex's own (synthesised) or one of the SFX Kit (id "kit:…", CC0, with metadata). */
export interface SfxItem {
  id: string;
  label: string;
  path: string;
  duration: number;
  category?: string;
  description?: string;
  useFor?: string[];
  avoidFor?: string[];
  tags?: string[];
  /** Seconds from the file start to the moment that must meet the cut or word. */
  syncAt?: number;
}

/** One answer of "Gerar com IA" (electron/motiongen.cjs). */
export interface MotionGenResult {
  provider: 'claude' | 'gemini' | 'gpt';
  label: string;
  ok: boolean;
  motion?: MotionSpec & { why?: string };
  error?: string;
  ms?: number;
}

export interface Clip {
  id: string;
  /** Flag colour on the timeline (Resolve's clip flags). */
  flag?: string;
  /** Graphics: the spoken word this graphic should land on (sync check, src/lib/mistakes.js). */
  anchor?: string;
  mediaId?: string;
  /** Position on the timeline. */
  start: number;
  /** In/out points in the source (text clips: 0 and their duration). */
  in: number;
  out: number;
  volume?: number;
  /** Clip gain line: keyframes in dB, t = seconds from the clip start (Sound page). */
  gainKeys?: { t: number; db: number }[];
  /** Picture and sound of the same footage: a video clip and its sound clip on an audio track share this id (src/lib/links.js). */
  link?: string;
  /** Generator (Efeitos > Geradores, as in Resolve): a clip made by the app instead of a file (src/lib/generators.js). */
  gen?: GenKind;
  /** Colour of a solid colour generator, #RRGGBB. */
  genColor?: string;
  /** Video clip that plays no sound of its own: the sound is its linked clip on an audio track (or was removed). */
  silent?: boolean;
  fit?: 'fill' | 'fit';
  /** Source orientation, degrees counter-clockwise like Resolve's rotation (0, 90, 180, 270): footage shot sideways. Applied before framing. */
  orient?: 0 | 90 | 180 | 270;
  /** Reframe a filled clip (Resolve's Pan/Tilt on a crop): which part of a wider/taller picture shows, -1 (left/top edge) to 1 (right/bottom edge), 0 = centre. */
  frameX?: number;
  frameY?: number;
  /** Playback speed (0.25-4). Timeline duration = (out - in) / speed. */
  speed?: number;
  transitionIn?: Transition | null;
  transitionOut?: Transition | null;
  /** Zoom (1 = framed, up to 4) and pan (x/y, -0.5..0.5 of the frame), animated. */
  keyframes?: Keyframes;
  /** Modifiers per animated property (wiggle, loop, overshoot). */
  mods?: Partial<Record<KeyProp, Modifier>>;
  /** Blend mode over the tracks underneath (default normal). */
  blend?: BlendMode;
  /** Blend If (Photoshop): soft grey ranges [blackLo, blackHi, whiteLo, whiteHi] (0..255) of this layer and of what is under it. */
  blendIf?: { this?: [number, number, number, number]; under?: [number, number, number, number] };
  /** Color to Alpha (Photoshop): removes this colour (FX on black/white become transparent). threshold 0..1. */
  colorToAlpha?: { color: string; threshold?: number };
  matte?: Matte;
  effects?: Effect[];
  /** Parent clip or null object (AE parenting): inherits its position, scale and rotation. */
  parent?: string;
  /** Null object (AE): invisible clip on a video track whose transform drives its children. */
  null?: boolean;
  /** Time remap (AE): keys of local timeline time t -> source time v (seconds); replaces speed. */
  remap?: Keyframe[];
  /** Motion blur (AE): shutter angle in degrees and samples per frame. */
  motionBlur?: { shutter: number; samples?: number };
  /** Text animator (AE range selector): letters or words come in one after the other. */
  textAnim?: TextAnim;
  color?: Grade;
  masks?: Mask[];
  /** Moldura e fundo: the picture smaller, rounded, over a background (src/lib/frame.js). */
  frame?: Frame;
  fusion?: Fusion;
  /** Motion page (Remotion): the template and props this clip's file was rendered from, to edit it again. */
  motion?: MotionSpec;
  text?: string;
  style?: string;
  /** Words relative to the clip start (captions with word highlight). */
  words?: Word[];
  /** Caption made by auto_captions (replaced when captions are generated again). */
  auto?: boolean;
  /** Keyword of an emphasis caption: index into its words, -1 = none, unset = automatic. */
  keyword?: number;
  /** This caption's own look over its style (src/lib/capstyle.js applyOverride). */
  override?: CaptionOverride;
  /** Felipe/Marta: each line moved on its own (base = top words, kw = keyword, rest = Marta's stack), fractions of the frame. */
  lines?: Partial<Record<'base' | 'kw' | 'rest', { x: number; y: number }>>;
  x?: number;
  y?: number;
  size?: number;
  /** Graphic (lower third, title, label, progress bar, Apple headline / reveal / glass card) instead of a caption (src/lib/graphics.js). */
  graphic?: Graphic;
}

/** Per-letter / per-word animator of a text clip. from = the look each unit starts with; it reaches the style in `dur` s, units `stagger` s apart; accel > 1 starts slowly (ASS 	 accel). */
export interface TextAnim {
  unit: 'char' | 'word';
  stagger: number;
  dur: number;
  accel?: number;
  from: { opacity?: number; scaleY?: number; blur?: number; color?: string };
}

export type GraphicKind = 'lower' | 'title' | 'label' | 'progress' | 'headline' | 'reveal' | 'glass';
export interface Graphic {
  kind: GraphicKind;
  title?: string;
  subtitle?: string;
  /** #RRGGBB: accent (bars, boxes), text colour and dark colour (boxes, text on accent). */
  accent?: string;
  color?: string;
  dark?: string;
  font?: string;
  /** Anchor, fractions of the frame. */
  x?: number;
  y?: number;
  scale?: number;
}

/** A best moment found by the AI (src/lib/aivideo.js parseHotclips): times in source seconds, text cut from the real transcript. */
export interface Hotclip {
  start: number;
  end: number;
  duration: number;
  score: number;
  hook: string;
  outro: string;
  why: string;
  title: string;
  hashtags: string[];
  text: string;
}

/** Post-render review (electron/qc.cjs). */
export interface QcReport {
  file: string;
  ok: boolean;
  warnings: number;
  checks: { id: string; label: string; ok: boolean; level: 'erro' | 'aviso'; detail: string }[];
  measures: { duration: number; width: number; height: number; lufs: number | null; peak: number | null };
  frames: { at: number; file: string }[];
  /** Contact sheet (one picture, 6 frames per row) and the time of each frame. */
  sheet?: { file: string; times: number[] };
}

/** Herk motion cards (motion/herk/index.json, electron/cards.cjs). Slot text uses *word* for the accent. */
export interface HerkCard {
  id: string;
  style: 'vox' | 'kallaway';
  tier: 'tier1' | 'tier2';
  purpose: string;
  name: string;
  about: string;
  file: string;
  comp: string;
  transparent: boolean;
  slots: { name: string; text: string; hint?: string }[];
  knobs: { attr: string; on: string; range: string; def: number }[];
}
export interface HerkCardOptions { slots?: Record<string, string>; knobs?: Record<string, number>; accent?: string; fps?: number; width?: number }

/** Cost control of paid AI calls (electron/costs.cjs). */
export interface CostConfig { mode: 'observar' | 'avisar' | 'limite'; perAction: number; budget: number }
export interface CostCheck { usd: number | null; note: string; seconds?: number; spentProject?: number; overAction?: boolean; overBudget?: boolean; blocked?: boolean; needsConfirm?: boolean; mode?: CostConfig['mode']; reason?: string }
export interface CostEntry { at: string; project: string; service: string; model: string; kind: string; usd: number; note: string }
export interface CostSummary { total: number; project: number; month: number; byProject: Record<string, number>; byModel: Record<string, number>; byMonth: Record<string, number>; config: CostConfig; currentProject: string; recent: CostEntry[] }

/** Timeline marker (all three editors have them); beats found in music are markers too. */
export interface Marker {
  id: string;
  t: number;
  label?: string;
  color?: string;
  beat?: boolean;
}

/** Effects generator (electron/effectgen.cjs): a recipe of allow-listed editor tools. */
export type EffectCategory = 'fusion' | 'legendas' | 'titulos' | 'movimento' | 'modelo';
export type EffectProvider = 'claude' | 'gemini' | 'gpt';
export interface EffectRecipe {
  id?: string;
  name: string;
  description: string;
  category: EffectCategory;
  steps: { tool: string; args: Record<string, unknown> }[];
  /** Category 'modelo': the generated caption model. */
  model?: CaptionModel;
  provider?: EffectProvider | null;
  prompt?: string;
  created?: string;
}
export interface EffectResult {
  provider: EffectProvider;
  label: string;
  ok: boolean;
  recipe?: EffectRecipe;
  error?: string;
  ms: number;
}

/** Ready-to-paste texts per network (src/lib/aivideo.js publishPosts). */
export interface PublishPosts {
  instagram: string;
  tiktok: string;
  youtube: { title: string; description: string };
  warnings: string[];
}

/** Edit pack ("Pacotes de edição", src/lib/editpacks.js). */
export interface EditPack {
  id?: string;
  builtin?: boolean;
  label: string;
  captionModel: string;
  keywordAI: boolean;
  punch: number;
  sfx: boolean;
  music: 'off' | 'auto' | 'calma' | 'media' | 'forte';
  broll: boolean;
  progress: boolean;
  cta: string;
  effects: string[];
  /** Transitions on the main track's cuts: 'flash-whip' = brightness flash and whip, alternating (Estilo Miami). */
  cuts?: 'none' | 'flash-whip';
}

/** A background music track (electron/music.cjs). */
export interface MusicTrack {
  path: string;
  name: string;
  mood: 'calma' | 'media' | 'forte' | null;
  duration: number;
  source: 'pasta' | 'elevenlabs';
  /** Tracks downloaded from Openverse: their attribution (credit is '' for CC0 / public domain). */
  title?: string;
  creator?: string;
  license?: string;
  credit?: string;
  page?: string;
}

/** A track found online (electron/musiconline.cjs, Openverse: CC0, PD, CC BY, CC BY-SA only). */
export interface OnlineTrack {
  id: string;
  title: string;
  creator: string;
  license: string;
  licenseLabel: string;
  licenseUrl: string;
  page: string;
  source: string;
  url: string;
  ext: string;
  duration: number;
  mood: 'calma' | 'media' | 'forte' | null;
  tags: string[];
  credit: string;
}

/** What the app learned from the Gui's corrections (electron/learn.cjs). */
export interface Learned {
  words: { from: string; to: string; n: number }[];
  keywords: { block: string; word: string }[];
}

/** Caption model ("Modelos de legendas", src/lib/capmodels.js). */
/** Voice generator request (electron/tts.cjs checks every field). */
export interface VoiceRequest {
  engine?: 'edge' | 'elevenlabs' | 'piper';
  text: string;
  voice?: string;
  /** -50..100 % */
  rate?: number;
  /** -20..20 Hz */
  pitch?: number;
}

export interface CaptionModel {
  id?: string;
  builtin?: boolean;
  label: string;
  kind: 'atras-frente' | 'gigante' | 'duas-linhas' | 'editorial' | 'cinematico';
  maxWords: number;
  /** editorial: a key moment (stacked gold title) every this many caption blocks; cinematico: at most one giant word every this many seconds. */
  every?: number;
  /** cinematico: seconds a giant word stays on screen (less when the next one comes sooner). */
  hold?: number;
  /** cinematico: a pop on the sound track under each giant word (default on). */
  sfx?: boolean;
  /** atras-frente: 'cinema' = serif capitals with a gold gradient and glow (styles atras-cinema / frente-cinema). */
  look?: 'cinema';
  /** italic (cinematico): font of the accent words, in Title case. */
  back: { font: string; italic?: string; color: string; width: number; maxSize: number; lift: number };
  front?: { font: string; color: string; size: number; drop: number };
  accent?: { color: string; numbers: boolean; words: string[] };
}

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  muted?: boolean;
  hidden?: boolean;
  /** Locked (Resolve's track lock): no edit changes its clips. */
  locked?: boolean;
  /** Audio track that holds the sound of this video track (its id): V1 -> A1 (src/lib/links.js). */
  of?: string;
  /** Texts on this track are drawn over the person cut out by "front" masks (the rest pass behind). */
  front?: boolean;
  /** Sound page: fader, pan, solo and effects of the track (src/lib/audiofx.js). */
  mix?: Partial<import('./lib/audiofx.js').TrackMix>;
  clips: Clip[];
}

export interface Canvas {
  w: number;
  h: number;
  fps: number;
  preset: CanvasPreset;
}

export type CanvasPreset = '9:16' | '16:9' | '1:1' | '4:5';

export interface Project {
  version: 1;
  name: string;
  canvas: Canvas;
  media: Media[];
  /** Render order: earlier tracks are drawn first (bottom). */
  tracks: Track[];
  /** The project's own caption style, used by clips with style 'custom'. */
  captionStyle?: CaptionStyle;
  /** Saved caption styles used by this project, embedded so it renders the same on another PC. */
  styles?: Record<string, CaptionStyle>;
  audio?: AudioSettings;
  /** Sound page master: gain, limiter ceiling (src/lib/audiofx.js). */
  master?: Partial<import('./lib/audiofx.js').MasterMix>;
  markers?: Marker[];
  /** The client's brand kit (copy), used by motions and the AI. */
  brand?: BrandKit;
}

/** Per-caption changes over its style. Colours #RRGGBB. */
export interface CaptionOverride {
  color?: string;
  /** Spoken-word colour; also the keyword colour of Felipe/Marta captions unless keywordColor is set. */
  highlight?: string;
  outlineColor?: string;
  font?: string;
  keywordColor?: string;
  keywordFont?: string;
  /** Felipe/Marta layout: 'stack' = keyword on its own line (the style's way), 'line' = every word on one line. */
  layout?: 'stack' | 'line';
  /** Space between the lines, times the style's own (0.3-3). */
  lineGap?: number;
  /** How the words / the keyword come in: reveal (left to right as spoken), rise (slide up), none (all at once). */
  textAnim?: LayerMove;
  keywordAnim?: LayerMove;
  /** Movement of this caption (plain styles): replaces the style's effect. */
  anim?: CaptionAnim;
  /** A colour per word: word index -> #RRGGBB (src/lib/capcolor.js). */
  wordColors?: Record<string, string>;
  /** Gradient on chosen words (or all): h = letter by letter, v = top to bottom. */
  gradient?: { from: string; to: string; dir: 'h' | 'v'; words?: number[] };
}

/** A font the caption font picker offers. */
export interface FontInfo {
  family: string;
  /** bundled with the app, installed for all users, or installed for this user only */
  source: 'app' | 'system' | 'user';
}

export interface CaptionStyle {
  label: string;
  font: string;
  size: number;
  color: string;
  highlight: string;
  outline: number;
  outlineColor: string;
  box: boolean;
  uppercase: boolean;
  y: number;
  /** Box colour (CSS) when box is on. */
  boxColor?: string;
  /** Effect (src/lib/capanim.js, drawn by src/engine/caption.ts and exported by electron/render.cjs). */
  anim?: CaptionAnim;
  /** Gallery group (Básicas, Reels/TikTok, Karaoke…). */
  category?: string;
  /** Soft glow in the outline colour instead of a hard shadow. */
  glow?: boolean;
  /** Shadow offset (fraction of the frame height) and colour #RRGGBB. */
  shadow?: number;
  shadowColor?: string;
  /** Marker-pen colour of the spoken word (anim marker). */
  marker?: string;
  /** Letter spacing, fraction of the frame height. */
  spacing?: number;
  /** Keyword captions (Felipe, Marta): base words + one keyword in a second font (src/lib/emphasis.js). */
  emphasis?: Emphasis;
}

/** One text look inside an emphasis style. Lengths are fractions of the frame height. */
export interface TextLayer {
  font: string;
  /** libass font size (line height). */
  size: number;
  color: string;
  /** Vertical gradient: color at grad[0] to color2 at grad[1] (fractions of the line box, 0 = top). */
  color2?: string;
  grad?: [number, number];
  /** Fill opacity 0..1. */
  alpha?: number;
  /** Horizontal squeeze (0.75 = 75 % width). */
  squeezeX?: number;
  /** Letter spacing (negative = tighter). */
  tracking?: number;
  glow?: { color: string; alpha: number; blur: number };
  shadow?: { color: string; alpha: number; blur: number; x: number; y: number };
  /** reveal: letters appear left to right as each word is spoken; rise: the line rises in with blur. */
  anim?: 'reveal' | 'rise' | 'none';
  rise?: { dist: number; dur: number; blur: number; dx?: number; pop?: number };
  uppercase?: boolean;
}

export interface Emphasis {
  /** rows: lines stacked from the anchor (Felipe); slots: fixed places per role (Marta). */
  mode: 'rows' | 'slots';
  pitch?: number;
  /** Every word on one line (keyword inline in its own font) instead of stacked. */
  oneLine?: boolean;
  /** Draw the keyword over the base words (Felipe) instead of under them (Marta). */
  kwOnTop?: boolean;
  slots?: Partial<Record<'base' | 'kw' | 'rest', { dx: number; dy: number }>>;
  /** Grouping used by auto captions with this style. */
  maxWords?: number;
  maxChars?: number;
  base: TextLayer;
  keyword: TextLayer;
  rest?: TextLayer;
}

/** How a keyword-style layer comes in: reveal, rise (from below), from the left / right / top, pop, or all at once. */
export type LayerMove = 'reveal' | 'rise' | 'none' | 'esquerda' | 'direita' | 'cima' | 'pop';

export type CaptionAnim =
  | 'pop'
  | 'fade'
  | 'slide'
  | 'words'
  | 'bounce'
  | 'karaoke'
  | 'marker'
  | 'typewriter'
  | 'blur'
  | 'zoom'
  | 'flip'
  | 'stretch'
  | 'drop'
  | 'rise'
  | 'shake'
  | 'glitch'
  | 'colorsweep'
  | 'scaleword'
  | 'popin'
  | 'esquerda'
  | 'direita'
  | 'cima'
  | 'baixo'
  | 'popup'
  | 'mola';

/** Gallery groups of the caption styles (styles.json category). */
export type CaptionCategory = 'Básicas' | 'Reels/TikTok' | 'Karaoke' | 'Destaque' | 'Néon' | 'Cinema' | 'Caixa' | 'Palavra-chave' | 'Gaming' | 'Minimal';

/** Transcription options (from AutoSubs): Whisper model, language ('auto' detects), translate to English, prompt. */
export interface TranscribeOptions {
  model?: string;
  language?: string;
  translate?: boolean;
  prompt?: string;
}

/** Grouping options (from AutoSubs): density or max characters per line, lines, case, punctuation, censored words. */
export interface CaptionOptions {
  style?: string;
  maxWords?: number;
  density?: 'single' | 'less' | 'standard' | 'more' | 'custom';
  maxChars?: number;
  maxLines?: number;
  textCase?: 'none' | 'lower' | 'upper' | 'title';
  stripPunct?: boolean;
  censor?: string[];
}

/** The model behind the chat panel. */
// ---- OpenMontage (electron/openmontage.cjs)
export type OmRatio = '9:16' | '16:9' | '1:1';
export interface OmRequest {
  brief: string;
  title?: string;
  pipeline: string;
  ratio?: OmRatio;
  seconds?: number;
  sources?: string[];
  paid?: boolean;
  budget?: number;
}
export interface OmStatus {
  installed: boolean;
  claude: boolean;
  dir: string;
  busy: { kind: 'run' | 'install'; id: string | null } | null;
  paidReady: boolean;
  pipelines: { id: string; label: string; source?: boolean }[];
}
export interface OmItem {
  id: string;
  title: string;
  pipeline: string;
  running: boolean;
  waiting: string | null;
  error: string;
  ready: boolean;
  thumb: string | null;
  created: number;
  updated: number;
}
export interface OmScene {
  id: string;
  start: number;
  end: number;
  about: string;
  text: string;
  thumb: string | null;
  cost: number;
}
export interface OmState extends Omit<OmItem, 'ready' | 'thumb'> {
  stages: { id: string; label: string; gate: boolean; status: string; error?: string }[];
  scenes: OmScene[];
  script: { start: number; end: number; text: string }[];
  renders: string[];
  spent: number;
  ratio: OmRatio;
  seconds: number;
  paid: boolean;
  budget: number;
  needsSpend: boolean;
  brief: string;
  text: string;
  denials: string[];
}
export interface OmImport {
  id: string;
  title: string;
  ratio: OmRatio;
  pieces: { path: string; track: string; start: number; in: number; out: number | null; speed?: number; volume?: number }[];
  warnings: string[];
  credits: { id: string; license: string; url: string }[];
}
export type OmEvent =
  | { type: 'install'; text: string }
  | { type: 'installed'; ok: boolean; error?: string }
  | { type: 'message'; id: string }
  | { type: 'text'; id: string; delta: string }
  | { type: 'tool'; id: string; name: string; about: string }
  | { type: 'done'; id: string; ok: boolean; text: string; error?: string; denials: string[] };

export type AiProvider = 'claude' | 'gemini' | 'gpt';

export type ClaudeEvent = { runId: number; who?: AiProvider } & (
  | { type: 'init'; sessionId: string; model: string; mcp: string; tools: number }
  | { type: 'text'; delta: string; messageId: string | null }
  | { type: 'tool'; id: string; name: string; tool: string; area: string; input: Record<string, unknown> }
  | { type: 'tool_result'; id: string; ok: boolean }
  | { type: 'done'; ok: boolean; text?: string; sawText?: boolean; error?: string; code?: string; costUsd?: number; turns?: number }
  | { type: 'exit' }
);

export interface EcBridge {
  importDialog(): Promise<{ media: Media[]; errors: string[] }>;
  pathForFile(file: File): string;
  importPaths(paths: string[]): Promise<{ media: Media[]; errors: string[] }>;
  allowMedia(paths: string[]): Promise<boolean>;
  transcribe(file: string, opts?: TranscribeOptions): Promise<{ language: string; model: string; words: Word[] }>;
  userFont(name: string): Promise<Uint8Array<ArrayBuffer> | null>;
  /** Fonts installed on this PC (system and per-user folders), cached. */
  listFonts(): Promise<{ family: string; user: boolean; upem: number; a: number; d: number }[]>;
  /** Bytes of an installed font family (regular face), for the preview. */
  fontFile(family: string): Promise<Uint8Array<ArrayBuffer> | null>;
  listCaptionStyles(): Promise<Record<string, CaptionStyle>>;
  saveCaptionStyle(id: string | null, style: CaptionStyle): Promise<{ id: string; style: CaptionStyle }>;
  deleteCaptionStyle(id: string): Promise<boolean>;
  captionClips(clip: Clip, words: Word[], opts: CaptionOptions): Promise<Omit<Clip, 'id'>[]>;
  /** Person matte for a clip's source range (x/y: keep only the person under that point). Resolves with the matte file. */
  matte(req: { id?: string; file: string; tin: number; tout: number; x?: number; y?: number }): Promise<string>;
  generateEffects(category: EffectCategory, request: string, opts?: { providers?: EffectProvider[]; canvas?: { w: number; h: number }; clipDuration?: number; imagePath?: string }): Promise<EffectResult[]>;
  pickEffectImage(): Promise<string | null>;
  cancelEffects(): Promise<void>;
  onEffectResult(cb: (r: EffectResult) => void): () => void;
  listEffects(): Promise<(EffectRecipe & { id: string; created: string; thumb?: string })[]>;
  saveEffect(recipe: EffectRecipe, name?: string, thumb?: string | null): Promise<EffectRecipe & { id: string }>;
  renameEffect(id: string, name: string): Promise<boolean>;
  deleteEffect(id: string): Promise<boolean>;
  learned(): Promise<Learned>;
  learnWord(from: string, to: string): Promise<Learned>;
  learnKeyword(block: string, word: string): Promise<Learned>;
  forget(kind: 'words' | 'keywords', index: number): Promise<Learned>;
  forgetAll(): Promise<Learned>;
  musicLibrary(): Promise<{ folder: string; tracks: MusicTrack[] }>;
  scanFolder(folder: string | null, opts?: { count?: number; min?: number; max?: number; context?: string }): Promise<{ folder: string; clips: (Hotclip & { video: string; name: string })[] } | null>;
  buildFolder(items: (Hotclip & { video: string })[], opts?: Record<string, unknown>): Promise<(Hotclip & { file: string; project: string; name: string; cover?: string | null; posts?: PublishPosts })[]>;
  onBatchProgress(cb: (p: { step: number; of: number; video: string; phase: string }) => void): () => void;
  openUpload(network: 'instagram' | 'tiktok' | 'youtube'): Promise<boolean>;
  listEditPacks(): Promise<(EditPack & { id: string; builtin: boolean; thumb?: string })[]>;
  saveEditPack(id: string | null, pack: EditPack, thumb?: string | null): Promise<{ id: string; pack: EditPack }>;
  deleteEditPack(id: string): Promise<boolean>;
  brollStatus(): Promise<{ folder: string; pexels: boolean }>;
  openBrollFolder(): Promise<string>;
  planBroll(words: Word[], from: number, to: number): Promise<{ at: number; len: number; path: string; name: string; duration: number; source: string }[]>;
  pickMusic(mood: string, seed?: string): Promise<MusicTrack | null>;
  searchMusic(q: string, opts?: { mood?: string | null; page?: number }): Promise<{ total: number; tracks: OnlineTrack[] }>;
  downloadMusic(id: string, mood?: string | null): Promise<{ path: string; title: string; credit: string; mood: string }>;
  musicStarter(): Promise<{ tracks: { path: string; title: string; credit: string; mood: string }[]; errors: string[] }>;
  libFavs(): Promise<{ sfx: string[]; music: string[] }>;
  setLibFavs(favs: { sfx: string[]; music: string[] }): Promise<boolean>;
  openMusicFolder(): Promise<string>;
  renderMotion(req: { id?: string; tpl: string; props: Record<string, unknown>; w: number; h: number; fps: number; dur: number; engine?: 'remotion' | 'raea' }): Promise<{ file: string; cached: boolean; alpha: boolean; engine?: string }>;
  hasRaea(): Promise<boolean>;
  trackMotion(sub: Project, x: number, y: number, quad?: [number, number][]): Promise<{ fps: number; w: number; h: number; keys: { t: number; x: number; y: number; s: number; h?: number[] }[] }>;
  imageTool(op: 'fundo' | 'editar' | 'luz' | 'capa' | 'animar', input: string, opts?: Record<string, unknown>): Promise<{ file: string; kind: 'image' | 'video'; media: Media | null }>;
  imageCancel(): Promise<void>;
  saveFrame(dataUrl: string): Promise<Media | null>;
  listBrands(): Promise<Record<string, BrandKit>>;
  saveBrand(id: string | null, kit: BrandKit): Promise<{ id: string; kit: BrandKit }>;
  deleteBrand(id: string): Promise<void>;
  pickBrandLogo(): Promise<string | null>;
  cancelMotion(): Promise<void>;
  youtubeDownload(url: string): Promise<{ file: string; title: string; duration: number; media: Media | null; errors: string[] }>;
  youtubeCancel(): Promise<void>;
  youtubeVersion(): Promise<string | null>;
  youtubeOutDir(title: string): Promise<string>;
  onYoutubeProgress(cb: (p: { stage: 'download'; progress: number; title?: string }) => void): () => void;
  generateMotions(request: string, opts: { providers?: string[]; catalogue: unknown[]; canvas: { w: number; h: number }; style?: string }): Promise<MotionGenResult[]>;
  cancelGenerateMotions(): Promise<void>;
  onMotionGenResult(cb: (r: MotionGenResult) => void): () => void;
  onMotionProgress(cb: (p: { id?: string; stage: 'bundle' | 'render'; progress: number }) => void): () => void;
  detectFace(req: { file: string; tin: number; tout: number; w: number; h: number }): Promise<{ faceX: number | null; faceY: number | null; faceH: number | null }>;
  listCaptionModels(): Promise<(CaptionModel & { id: string; builtin: boolean; thumb?: string })[]>;
  saveCaptionModel(id: string | null, model: CaptionModel, thumb?: string | null): Promise<{ id: string; model: CaptionModel }>;
  deleteCaptionModel(id: string): Promise<boolean>;
  onMatteProgress(cb: (m: { id?: string; progress?: number; status?: string }) => void): () => void;
  exportVideo(project: Project, opts: { path?: string; gpu?: boolean; ask?: boolean; quality?: 'alta' | 'media' | 'leve'; draft?: boolean }): Promise<string | null>;
  cancelExport(): Promise<void>;
  /** One-shot Claude call (no tools) that answers JSON. */
  aiAsk(prompt: string, opts?: { model?: 'opus' | 'sonnet' | 'haiku' }): Promise<unknown>;
  findHotclips(words: Word[], opts?: { count?: number; min?: number; max?: number; chapters?: { start: number }[]; context?: string; model?: string }): Promise<Hotclip[]>;
  cancelAi(): Promise<void>;
  dubVoices(): Promise<{ id: string; name: string; labels: Record<string, string> }[]>;
  /** Voice generator: Edge voices always, ElevenLabs ones when the key is set. */
  ttsVoices(): Promise<{ edge: { id: string; name: string; lang: string }[]; elevenlabs: { id: string; name: string }[]; piper?: { id: string; name: string; lang: string }[] }>;
  ttsSpeak(req: VoiceRequest): Promise<{ file: string; engine: string; voice: string; cached: boolean; warn?: string }>;
  dub(cues: { start: number; end: number; text: string }[], opts: { total: number; voiceId?: string; maxSpeed?: number }): Promise<{ file: string; lines: number; sped: number; overflow: number }>;
  onAiProgress(cb: (p: { step: number; of: number }) => void): () => void;
  buildShorts(media: Media, clips: Hotclip[], opts?: { outDir?: string; style?: string; reframe?: 'cover' | 'fit' | 'face'; layout?: 'atras'; model?: string | CaptionModel; pack?: string; cards?: boolean; preset?: CanvasPreset; gpu?: boolean }): Promise<(Hotclip & { file: string; project: string; name: string; cover?: string | null; posts?: PublishPosts })[] | null>;
  onShortsProgress(cb: (p: { index: number; of: number; progress: number; name: string; status?: string }) => void): () => void;
  onExportProgress(cb: (p: number) => void): () => void;
  saveProject(project: Project, file?: string | null): Promise<string | null>;
  openProject(file?: string): Promise<{ project: Project; path: string } | null>;
  capcutList(): Promise<{ name: string; file: string; modified: number; duration: number }[]>;
  capcutImport(file?: string | null): Promise<{ project: Project; warnings: string[] } | null>;
  peaks(file: string): Promise<string | null>;
  saveText(name: string, content: string, ext: string): Promise<string | null>;
  proxyAuto(list: ProxyMedia[]): Promise<Record<string, ProxyState>>;
  proxyMake(list: ProxyMedia[]): Promise<Record<string, ProxyState>>;
  proxyStatus(): Promise<{ files: Record<string, ProxyState>; bytes: number; busy: boolean }>;
  proxyCancel(): Promise<void>;
  proxyRemove(paths?: string[] | null): Promise<number>;
  onProxyProgress(cb: (p: ProxyState & { path: string }) => void): () => void;
  aiVideoStatus(): Promise<{ replicate: boolean; pexels: boolean; models: AiVideoModel[]; folder: string }>;
  aiVideoEstimate(plan: AiVideoPlan, model: string): Promise<CostCheck | null>;
  costsSummary(): Promise<CostSummary>;
  cardsList(): Promise<HerkCard[]>;
  qcReview(file: string, ctx?: { expectedDuration?: number; captions?: number; speech?: boolean; sheet?: number }): Promise<QcReport>;
  cardsStill(id: string, opts?: HerkCardOptions, at?: number): Promise<string>;
  cardsRender(id: string, opts?: HerkCardOptions): Promise<{ path: string; cached: boolean; transparent: boolean; duration?: number }>;
  cardsCancel(): Promise<void>;
  onCardsProgress(cb: (p: { id: string; p: number }) => void): () => void;
  costsSetConfig(c: Partial<CostConfig>): Promise<CostConfig>;
  costsSetPrices(p: unknown): Promise<unknown>;
  costsSetProject(name: string): Promise<void>;
  costsClear(): Promise<void>;
  costsEstimate(kind: 'video' | 'tts' | 'music', a: { model?: string; seconds?: number; chars?: number }): Promise<CostCheck>;
  aiVideoSetKey(key: string): Promise<boolean>;
  aiVideoPlan(brief: string, opts?: { shots?: number; ratio?: string; style?: string }): Promise<AiVideoPlan>;
  aiVideoGenerate(plan: AiVideoPlan, opts: { model: string; confirm?: boolean }): Promise<AiVideoResult>;
  aiVideoCancel(): Promise<void>;
  onAiVideoProgress(cb: (p: { i: number; state: string; path?: string; error?: string }) => void): () => void;
  /** OpenMontage page: the separate engine (electron/openmontage.cjs). */
  omStatus(): Promise<OmStatus>;
  omInstall(): Promise<boolean>;
  omList(): Promise<OmItem[]>;
  omState(id: string): Promise<OmState>;
  omStart(a: OmRequest): Promise<{ id: string }>;
  omReply(id: string, a: { approve?: boolean; text?: string; spend?: boolean }): Promise<{ id: string }>;
  omCancel(): Promise<boolean>;
  omImport(id: string, mode: 'video' | 'assets'): Promise<OmImport>;
  onOmEvent(cb: (ev: OmEvent) => void): () => void;
  libraryList(): Promise<LibraryItem[]>;
  libraryThumb(file: string): Promise<string | null>;
  libraryProgress(file: string, seconds: number, duration?: number): Promise<void>;
  libraryForget(file: string): Promise<void>;
  openText(ext: string): Promise<{ path: string; content: string } | null>;
  pickLut(): Promise<string | null>;
  writeSrt(file: string, content: string): Promise<string>;
  readSrt(file: string): Promise<string>;
  reveal(file: string): Promise<void>;
  mcpInfo(): Promise<{ url: string }>;
  /** Claude chat (local Claude Code CLI driving the editor's own MCP). */
  /** Opens or closes G1's ear (speech to text on this PC). */
  g1Ear(on: boolean): Promise<void>;
  g1Hear(pcm16k: Uint8Array, mode: 'wake' | 'command'): Promise<{ text: string; sure: boolean }>;
  claudeStatus(who?: AiProvider): Promise<{ installed: boolean; running: boolean }>;
  claudeSend(projectKey: string, text: string, who?: AiProvider): Promise<{ runId: number }>;
  claudeCancel(who?: AiProvider): Promise<boolean>;
  claudeReset(projectKey: string, who?: AiProvider): Promise<boolean>;
  onClaudeEvent(cb: (ev: ClaudeEvent) => void): () => void;
  /** Built-in sound effects (made on first use in the app's data folder). */
  sfxList(): Promise<SfxItem[]>;
  /** A still of one frame of a video (PNG in the app's data folder) for freeze frames. */
  freezeFrame(file: string, time: number): Promise<string>;
  /** Voice command recording -> temp file path (allowed for transcribe). */
  saveVoice(bytes: Uint8Array): Promise<string>;
  /** Sound page: WAV of [from, from+len] with every effect, loudness of the mix, voice-over recording. */
  soundPreview(project: Project, from: number, len: number): Promise<string>;
  soundMeasure(project: Project): Promise<{ lufs: number | null; lra: number | null; truePeak: number | null }>;
  soundEarshot(project: Project, len: number): Promise<EarshotReport>;
  earshotOk(): Promise<boolean>;
  soundRecord(bytes: Uint8Array): Promise<string>;
  onMcpCall(handler: (name: string, args: Record<string, unknown>, agent?: string) => Promise<unknown>): () => void;
  /** G1's editing team: one job of one agent. Rejects with "Parado." after teamStop. */
  teamRun(id: 'corte' | 'legendas' | 'som' | 'revisor', task: string): Promise<{ text: string; costUsd?: number }>;
  teamStop(): Promise<boolean>;
  onTeamEvent(cb: (ev: { agent: string; type: 'tool' | 'tool_result'; id: string; tool?: string; ok?: boolean }) => void): () => void;
  /** Ligação: live link with the other computer (see electron/collab.cjs). */
  collabGet(): Promise<CollabView>;
  collabSet(patch: { name?: string; relayUrl?: string; autoConnect?: boolean; sharedRoot?: null }): Promise<CollabView>;
  collabPickFolder(): Promise<CollabView>;
  collabMakeFolder(): Promise<CollabView>;
  collabNewCode(): Promise<string>;
  collabGetCode(): Promise<string | null>;
  /** The invite link to send to the other person (creates the code the first time). */
  collabInvite(): Promise<string>;
  collabUseLink(link: string): Promise<CollabView>;
  onCollabOpen(cb: () => void): () => void;
  collabSetCode(code: string | null): Promise<CollabView>;
  collabConnect(): Promise<CollabView>;
  collabDisconnect(): Promise<CollabView>;
  collabSend(msg: CollabOut): Promise<boolean>;
  onCollabStatus(cb: (s: CollabStatus) => void): () => void;
  onCollabMessage(cb: (m: CollabIn) => void): () => void;
  updateInfo(opts?: { fetch?: boolean }): Promise<UpdateInfo>;
  updateApply(): Promise<{ changed: boolean; from?: string; to?: string }>;
  onUpdateStep(cb: (step: string) => void): () => void;
  relaunch(): Promise<void>;
}

export interface CollabStatus {
  state: 'off' | 'connecting' | 'online' | 'error';
  error: string | null;
  me: string | null;
  peers: string[];
}
export interface CollabView {
  config: { relayUrl: string; name: string; sharedRoot: string | null; autoConnect: boolean };
  hasCode: boolean;
  sharedRoot: string | null;
  googleDrive: string | null;
  os: string;
  defaultName: string;
  status: CollabStatus;
}
export interface CommitInfo {
  hash: string;
  subject: string;
  author: string;
  date: string;
}
export type UpdateInfo =
  | { git: false }
  | { git: true; local: CommitInfo | null; remote: CommitInfo | null; behind: number; ahead: number; dirty: boolean; fetched: boolean; fetchError: string | null };

/** What one Cinemex tells the others about itself. */
export interface PeerHello {
  name: string;
  os: string;
  version: string | null;
  session: { id: string; name: string } | null;
}
/** Where the other person is looking: drawn on the timeline in their colour. */
export interface PeerPresence {
  session: string | null;
  playhead: number;
  selected: string | null;
  page: string;
  playing: boolean;
}
export type CollabOut =
  | ({ kind: 'hello'; reply?: boolean } & PeerHello)
  | ({ kind: 'presence' } & PeerPresence)
  | { kind: 'op'; session: string; op: import('./lib/collab').ProjectOp }
  | { kind: 'snapshot'; session: string; name: string; project: Project; to?: string }
  | { kind: 'want'; session: string }
  | { kind: 'stop'; session: string };
export type CollabIn = (CollabOut & { from: string }) | { kind: 'join'; peer: string; from?: string } | { kind: 'leave'; peer: string; from?: string };

declare global {
  interface Window {
    ec: EcBridge;
  }
}
