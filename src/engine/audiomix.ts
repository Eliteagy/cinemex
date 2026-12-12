// Live sound of the preview, like Resolve's Fairlight mixer: every playing media element goes through
// its track's bus (high-pass, voice band, 4-band EQ, compressor, reverb, pan, fader) and the master
// (gain, limiter) with meters on each bus and on the master. Same settings as the export
// (src/lib/audiofx.js). Effects that need an offline pass (noise reduction, de-esser, gate) are heard
// exactly with "Ouvir com efeitos" on the Sound page (electron/audiomix.cjs).
import type { Project, Track } from '../types';
import { cleanMaster, cleanMix, dbToLin } from '../lib/audiofx.js';

type El = HTMLMediaElement;
interface Bus {
  input: GainNode;
  hp: BiquadFilterNode;
  vhp: BiquadFilterNode;
  vlp: BiquadFilterNode;
  eq: BiquadFilterNode[];
  comp: DynamicsCompressorNode;
  makeup: GainNode;
  dry: GainNode;
  wet: GainNode;
  conv: ConvolverNode;
  pan: StereoPannerNode;
  fader: GainNode;
  meter: [AnalyserNode, AnalyserNode];
  size: number;
}

const peakDb = (a: AnalyserNode, buf: Float32Array<ArrayBuffer>) => {
  a.getFloatTimeDomainData(buf);
  let p = 0;
  for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]!));
  return p > 1e-6 ? 20 * Math.log10(p) : -90;
};
const rms = (a: AnalyserNode, buf: Float32Array<ArrayBuffer>) => {
  a.getFloatTimeDomainData(buf);
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i]! * buf[i]!;
  return s / buf.length;
};

class Mixer {
  private ctx: AudioContext | null = null;
  private failed = false;
  private buses = new Map<string, Bus>();
  private sources = new WeakMap<El, { node: MediaElementAudioSourceNode; gain: GainNode; track: string }>();
  private masterIn!: GainNode;
  private limiter!: DynamicsCompressorNode;
  private masterGain!: GainNode;
  private masterMeter!: [AnalyserNode, AnalyserNode];
  private buf = new Float32Array(2048);
  private lufsBuf = new Float32Array(8192);
  private shortTerm: number[] = [];

  private ensure(): AudioContext | null {
    if (this.ctx || this.failed) return this.ctx;
    try {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      this.masterIn = ctx.createGain();
      this.masterGain = ctx.createGain();
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.knee.value = 0;
      this.limiter.ratio.value = 20;
      this.limiter.attack.value = 0.002;
      this.limiter.release.value = 0.05;
      const split = ctx.createChannelSplitter(2);
      this.masterMeter = [ctx.createAnalyser(), ctx.createAnalyser()];
      for (const a of this.masterMeter) a.fftSize = 8192;
      this.masterIn.connect(this.masterGain).connect(this.limiter).connect(ctx.destination);
      this.limiter.connect(split);
      split.connect(this.masterMeter[0], 0);
      split.connect(this.masterMeter[1], 1);
      this.ctx = ctx;
    } catch {
      this.failed = true;
    }
    return this.ctx;
  }

  private bus(id: string): Bus | null {
    const ctx = this.ensure();
    if (!ctx) return null;
    let b = this.buses.get(id);
    if (b) return b;
    const biq = (type: BiquadFilterType, f: number) => {
      const n = ctx.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      return n;
    };
    const input = ctx.createGain();
    const hp = biq('highpass', 10);
    const vhp = biq('highpass', 10);
    const vlp = biq('lowpass', 22000);
    const eq = [biq('lowshelf', 120), biq('peaking', 500), biq('peaking', 3000), biq('highshelf', 9000)];
    for (const e of eq) e.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = 0;
    comp.ratio.value = 1;
    const makeup = ctx.createGain();
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    wet.gain.value = 0;
    const conv = ctx.createConvolver();
    const pan = ctx.createStereoPanner();
    const fader = ctx.createGain();
    const split = ctx.createChannelSplitter(2);
    const meter: [AnalyserNode, AnalyserNode] = [ctx.createAnalyser(), ctx.createAnalyser()];
    for (const a of meter) a.fftSize = 2048;
    let n: AudioNode = input.connect(hp).connect(vhp).connect(vlp);
    for (const e of eq) n = n.connect(e);
    n.connect(comp).connect(makeup);
    makeup.connect(dry).connect(pan);
    makeup.connect(conv).connect(wet).connect(pan);
    pan.connect(fader).connect(this.masterIn);
    fader.connect(split);
    split.connect(meter[0], 0);
    split.connect(meter[1], 1);
    b = { input, hp, vhp, vlp, eq, comp, makeup, dry, wet, conv, pan, fader, meter, size: -1 };
    this.buses.set(id, b);
    return b;
  }

  /** A reverb tail made of decaying noise (size 0..1 = 0.6..2.6 s). */
  private impulse(ctx: AudioContext, size: number) {
    const len = Math.round(ctx.sampleRate * (0.6 + 2 * size));
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return ir;
  }

  /** Mix settings of every track and the master. Called when the project changes. */
  update(project: Project) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const solo = project.tracks.some((x) => x.mix?.solo);
    for (const track of project.tracks) {
      const b = this.buses.get(track.id);
      if (!b) continue;
      const m = cleanMix(track.mix);
      const heard = !track.muted && (!solo || m.solo);
      b.hp.frequency.setTargetAtTime(m.hp > 0 ? m.hp : 10, t, 0.02);
      b.vhp.frequency.setTargetAtTime(m.voice.on ? 90 : 10, t, 0.02);
      b.vlp.frequency.setTargetAtTime(m.voice.on ? 11000 : 22000, t, 0.02);
      m.eq.bands.forEach((band, i) => {
        const e = b.eq[i]!;
        e.type = band.type;
        e.frequency.setTargetAtTime(band.f, t, 0.02);
        e.Q.setTargetAtTime(band.q, t, 0.02);
        e.gain.setTargetAtTime(m.eq.on ? band.g : 0, t, 0.02);
      });
      b.comp.threshold.value = m.comp.on ? m.comp.threshold : 0;
      b.comp.ratio.value = m.comp.on ? m.comp.ratio : 1;
      b.comp.attack.value = m.comp.attack / 1000;
      b.comp.release.value = m.comp.release / 1000;
      b.makeup.gain.setTargetAtTime(m.comp.on ? dbToLin(m.comp.makeup) : 1, t, 0.02);
      if (m.reverb.on && b.size !== m.reverb.size) {
        b.conv.buffer = this.impulse(this.ctx, m.reverb.size);
        b.size = m.reverb.size;
      }
      b.wet.gain.setTargetAtTime(m.reverb.on ? m.reverb.mix * 0.6 : 0, t, 0.02);
      b.pan.pan.setTargetAtTime(m.pan, t, 0.02);
      b.fader.gain.setTargetAtTime(heard ? dbToLin(m.gain) : 0, t, 0.02);
    }
    const ms = cleanMaster(project.master);
    this.masterGain.gain.setTargetAtTime(dbToLin(ms.gain), t, 0.02);
    this.limiter.threshold.value = ms.limiter ? ms.ceiling : 0;
    this.limiter.ratio.value = ms.limiter ? 20 : 1;
  }

  /** An element the player let go: its nodes leave the graph (connected nodes are never collected). */
  forget(el: El) {
    const s = this.sources.get(el);
    if (!s) return;
    try {
      s.node.disconnect();
      s.gain.disconnect();
    } catch {
      /* already gone */
    }
    this.sources.delete(el);
  }

  /**
   * Sends a playing element through its track's bus with a clip gain (volume x fade x gain line).
   * Returns false when Web Audio is not available (the caller then sets the element's own volume).
   */
  route(el: El, track: Track, gain: number, playing: boolean): boolean {
    const ctx = this.ensure();
    if (!ctx) return false;
    let s = this.sources.get(el);
    try {
      if (!s) {
        const node = ctx.createMediaElementSource(el);
        const g = ctx.createGain();
        node.connect(g);
        s = { node, gain: g, track: '' };
        this.sources.set(el, s);
      }
      if (s.track !== track.id) {
        const b = this.bus(track.id);
        if (!b) return false;
        s.gain.disconnect();
        s.gain.connect(b.input);
        s.track = track.id;
      }
    } catch {
      return false;
    }
    s.gain.gain.setTargetAtTime(Math.max(0, gain), ctx.currentTime, 0.01);
    if (playing && ctx.state === 'suspended') void ctx.resume();
    return true;
  }

  /** Peak level of a track's bus (dB, left and right), -90 when silent or unknown. */
  trackLevel(id: string): [number, number] {
    const b = this.buses.get(id);
    if (!b) return [-90, -90];
    return [peakDb(b.meter[0], this.buf), peakDb(b.meter[1], this.buf)];
  }

  /** Master peak (dB) and an approximate short-term loudness (LUFS, 3 s, no K-weighting). */
  masterLevel(): { l: number; r: number; lufs: number | null } {
    if (!this.ctx) return { l: -90, r: -90, lufs: null };
    const l = peakDb(this.masterMeter[0], this.buf);
    const r = peakDb(this.masterMeter[1], this.buf);
    const ms = (rms(this.masterMeter[0], this.lufsBuf) + rms(this.masterMeter[1], this.lufsBuf)) / 2;
    this.shortTerm.push(ms);
    if (this.shortTerm.length > 180) this.shortTerm.shift();
    const avg = this.shortTerm.reduce((a, b) => a + b, 0) / this.shortTerm.length;
    return { l, r, lufs: avg > 1e-9 ? -0.691 + 10 * Math.log10(avg * 2) : null };
  }
}

export const mixer = new Mixer();
