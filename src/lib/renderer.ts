import { emphasisIndex } from "@/lib/quality";
import { wordSoundCues } from "@/lib/sound-words";
import { alignedTimeline, type AlignedScene } from "@/lib/speech-timeline";
// Browser video editor: turns stills into a fast-cut "animated" Short — 1.5–2.5s shots with
// camera moves, punch-ins, shake and whip transitions; flowing narration, synthesized music
// bed + foley, and kinetic one-word captions. Records with MediaRecorder.

export type Camera = "push_in" | "pull_out" | "pan_left" | "pan_right" | "tilt_up" | "tilt_down" | "punch_in" | "orbit" | "hold";

export interface RenderScene {
  image: ImageBitmap;
  text: string;
  sfx: string;
  camera: Camera;
  mood: "tension" | "reveal";
  beat?: string;
}

/** One narration recording covering several consecutive scenes. */
export interface VoiceChunk { audio: ArrayBuffer; scenes: number[]; alignment?: AlignedScene[] }

export interface RenderOptions {
  width: number;
  height: number;
  captions: boolean;
  sfx: boolean;
  targetSec?: number;
  /** Narration pace; defaults to the Atlas Shorts pace, or the calmer long-form pace for landscape videos. */
  wpm?: number;
  hookText?: string; // 3-6 word on-screen hook for the first 3 seconds
  /** AI-animated clips (Gemini Omni engine); each covers a run of consecutive scenes. */
  clips?: { scenes: number[]; video: HTMLVideoElement }[];
  onProgress: (pct: number) => void;
}

export function pickMime() {
  const candidates = [
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return candidates.find((c) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c)) ?? "video/webm";
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** Synthesized foley so videos have impacts without stock libraries. */
function playSfx(ctx: BaseAudioContext, out: AudioNode, kind: string, at: number) {
  const g = ctx.createGain();
  g.connect(out);
  const env = (peak: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  };
  if (kind === "boom" || kind === "thunder") {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(90, at);
    o.frequency.exponentialRampToValueAtTime(30, at + 1.2);
    o.connect(g);
    env(0.7, 0.01, kind === "thunder" ? 2.2 : 1.3);
    o.start(at); o.stop(at + 2.5);
    if (kind === "thunder") {
      const n = ctx.createBufferSource(); n.buffer = noiseBuffer(ctx, 2.5);
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 400;
      n.connect(f); f.connect(g); n.start(at); n.stop(at + 2.5);
    }
    return;
  }
  if (kind === "heartbeat") {
    [0, 0.28, 0.9, 1.18].forEach((t, i) => {
      const o = ctx.createOscillator(); const gg = ctx.createGain();
      o.frequency.value = 55; o.connect(gg); gg.connect(out);
      gg.gain.setValueAtTime(0.0001, at + t);
      gg.gain.exponentialRampToValueAtTime(i % 2 ? 0.35 : 0.5, at + t + 0.02);
      gg.gain.exponentialRampToValueAtTime(0.0001, at + t + 0.2);
      o.start(at + t); o.stop(at + t + 0.25);
    });
    return;
  }
  if (kind === "clang") {
    [523, 1187, 1873, 2711].forEach((fr) => {
      const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = fr; o.connect(g);
      o.start(at); o.stop(at + 1.2);
    });
    env(0.12, 0.003, 1.0);
    return;
  }
  if (kind === "coin") {
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = 2200;
    o.connect(g); env(0.25, 0.005, 0.6); o.start(at); o.stop(at + 0.7);
    return;
  }
  if (kind === "knock") {
    [0, 0.22, 0.44].forEach((t) => {
      const o = ctx.createOscillator(); const gg = ctx.createGain();
      o.frequency.setValueAtTime(180, at + t); o.frequency.exponentialRampToValueAtTime(80, at + t + 0.08);
      o.connect(gg); gg.connect(out);
      gg.gain.setValueAtTime(0.0001, at + t); gg.gain.exponentialRampToValueAtTime(0.6, at + t + 0.004); gg.gain.exponentialRampToValueAtTime(0.0001, at + t + 0.12);
      o.start(at + t); o.stop(at + t + 0.15);
    });
    return;
  }
  if (kind === "siren") {
    const o = ctx.createOscillator(); o.type = "sawtooth"; o.connect(g);
    o.frequency.setValueAtTime(600, at);
    for (let k = 0; k < 4; k++) { o.frequency.linearRampToValueAtTime(950, at + k * 0.6 + 0.3); o.frequency.linearRampToValueAtTime(600, at + k * 0.6 + 0.6); }
    env(0.06, 0.2, 2.2); o.start(at); o.stop(at + 2.5);
    return;
  }
  // noise-based: whoosh, snap, splash, creak, fire, crowd
  const n = ctx.createBufferSource(); n.buffer = noiseBuffer(ctx, 2);
  const f = ctx.createBiquadFilter();
  n.connect(f); f.connect(g);
  const presets: Record<string, [BiquadFilterType, number, number, number, number]> = {
    whoosh: ["bandpass", 900, 0.18, 0.25, 0.6],
    snap: ["highpass", 2500, 0.6, 0.003, 0.15],
    splash: ["lowpass", 1800, 0.4, 0.02, 0.9],
    creak: ["bandpass", 350, 0.3, 0.2, 0.7],
    fire: ["bandpass", 1200, 0.15, 0.3, 1.5],
    crowd: ["bandpass", 600, 0.12, 0.5, 1.6],
    wind: ["bandpass", 700, 0.16, 0.6, 1.8],
    pour: ["lowpass", 500, 0.3, 0.05, 1.2],
    wave: ["lowpass", 900, 0.4, 0.4, 1.6],
    crash: ["lowpass", 2600, 0.6, 0.01, 1.1],
    spray: ["highpass", 3500, 0.35, 0.03, 0.8],
    rustle: ["bandpass", 2200, 0.22, 0.08, 0.7],
    plane: ["lowpass", 300, 0.35, 1.0, 2.2],
    impact: ["lowpass", 1200, 0.7, 0.003, 0.6],
  };
  const [type, freq, peak, a, d] = presets[kind] ?? presets["whoosh"]!;
  f.type = type; f.frequency.value = freq;
  if (kind === "wind") { f.Q.value = 3; f.frequency.setValueAtTime(400, at); f.frequency.linearRampToValueAtTime(1200, at + 1.2); f.frequency.linearRampToValueAtTime(500, at + 2.3); }
  if (kind === "pour") { const lfo = ctx.createOscillator(); const lg = ctx.createGain(); lfo.frequency.value = 9; lg.gain.value = 250; lfo.connect(lg); lg.connect(f.frequency); lfo.start(at); lfo.stop(at + 1.4); }
  if (kind === "plane") { f.frequency.setValueAtTime(150, at); f.frequency.linearRampToValueAtTime(600, at + 1.2); f.frequency.linearRampToValueAtTime(200, at + 3); }
  if (kind === "whoosh") { f.frequency.setValueAtTime(300, at); f.frequency.exponentialRampToValueAtTime(3000, at + 0.5); }
  env(peak, a, d);
  n.start(at); n.stop(at + a + d + 0.1);
}


// ---------------- timing ----------------

const wordWeight = (w: string) => w.replace(/[^\p{L}\p{N}]/gu, "").length + 1.5 + (/[.!?]["']?$/.test(w) ? 4 : /[,;:—-]["']?$/.test(w) ? 2 : 0);

/** Find where speech actually starts/ends so chunks butt together with no dead air. */
function speechBounds(b: AudioBuffer) {
  const d = b.getChannelData(0);
  const th = 0.012;
  let s = 0, e = d.length - 1;
  while (s < d.length && Math.abs(d[s]!) < th) s++;
  while (e > s && Math.abs(d[e]!) < th) e--;
  const pad = b.sampleRate * 0.04;
  return { from: Math.max(0, s - pad) / b.sampleRate, to: Math.min(d.length, e + pad) / b.sampleRate };
}

/** Shortens every pause longer than ~0.16s to 0.1s — fast "no pauses" delivery. */
export function tightenPauses(ctx: BaseAudioContext, b: AudioBuffer, maxPause = 0.16, keep = 0.1): AudioBuffer {
  const d = b.getChannelData(0);
  const win = Math.round(b.sampleRate * 0.01);
  const quiet: boolean[] = [];
  for (let i = 0; i < d.length; i += win) {
    let m = 0;
    for (let j = i; j < Math.min(d.length, i + win); j++) m = Math.max(m, Math.abs(d[j]!));
    quiet.push(m < 0.015);
  }
  const keepWins = Math.round(keep / 0.01), maxWins = Math.round(maxPause / 0.01);
  const segs: [number, number][] = [];
  let i = 0;
  while (i < quiet.length) {
    let j = i;
    while (j < quiet.length && quiet[j] === quiet[i]) j++;
    const len = j - i;
    if (quiet[i] && len > maxWins) { const h = Math.floor(keepWins / 2); segs.push([i, i + h], [j - h, j]); }
    else segs.push([i, j]);
    i = j;
  }
  const total = segs.reduce((a, [x, y]) => a + (y - x) * win, 0);
  const out = ctx.createBuffer(b.numberOfChannels, Math.min(total, d.length), b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const src = b.getChannelData(c), dst = out.getChannelData(c);
    let o = 0;
    for (const [x, y] of segs) {
      const part = src.subarray(x * win, Math.min(src.length, y * win));
      dst.set(part.subarray(0, Math.max(0, dst.length - o)), o);
      o += part.length;
      if (o >= dst.length) break;
    }
  }
  return out;
}

/** WSOLA time-stretch: speeds speech up by `rate` while keeping the voice's pitch. */
export const ATLAS_RATE = 0.85;

export function timeStretch(ctx: BaseAudioContext, b: AudioBuffer, rate: number): AudioBuffer {
  if (Math.abs(rate - 1) <= 0.01) return b;
  const sr = b.sampleRate;
  const N = Math.round(sr * 0.03), Hs = Math.round(N / 2), tol = Math.round(sr * 0.008);
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const src = b.getChannelData(0);
  const outLen = Math.floor(src.length / rate);
  const out = ctx.createBuffer(1, outLen + N, sr);
  const o = out.getChannelData(0);
  let prevEnd = 0; // where the natural continuation of the last copied frame starts in src
  for (let k = 0; k * Hs + N < outLen; k++) {
    const nominal = Math.round(k * Hs * rate);
    let best = nominal;
    if (k > 0) {
      let bestC = -Infinity;
      const lo = Math.max(0, nominal - tol), hi = Math.min(src.length - N, nominal + tol);
      for (let p = lo; p <= hi; p += 2) {
        let c = 0;
        for (let j = 0; j < Hs; j += 4) c += src[p + j]! * src[prevEnd + j]!;
        if (c > bestC) { bestC = c; best = p; }
      }
    }
    if (best + N >= src.length) break;
    const at = k * Hs;
    for (let j = 0; j < N; j++) o[at + j]! += src[best + j]! * win[j]!;
    prevEnd = Math.min(src.length - N - 1, best + Hs);
  }
  return out;
}

export interface Word { text: string; t0: number; t1: number }
export interface SceneTiming { start: number; end: number; words: Word[] }

/** Splits each chunk's spoken time across its scenes and words by weighted length. */
export function timeline(chunks: { scenes: number[]; dur: number; start: number }[], texts: string[]): SceneTiming[] {
  const out: SceneTiming[] = texts.map(() => ({ start: 0, end: 0, words: [] }));
  for (const c of chunks) {
    const words = c.scenes.map((i) => texts[i]!.split(/\s+/).filter(Boolean));
    const total = words.flat().reduce((a, w) => a + wordWeight(w), 0) || 1;
    let t = c.start;
    c.scenes.forEach((si, k) => {
      const sc = out[si]!;
      sc.start = t;
      for (const w of words[k]!) {
        const d = (wordWeight(w) / total) * c.dur;
        sc.words.push({ text: w, t0: t, t1: t + d });
        t += d;
      }
      sc.end = t;
    });
  }
  return out;
}

// ---------------- drawing ----------------

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const easeOut = (x: number) => 1 - (1 - x) ** 3;

interface Shot { scene: number; start: number; end: number; z0: number; z1: number; x0: number; x1: number; y0: number; y1: number; punch: boolean; hold?: boolean }

function buildShots(scenes: RenderScene[], tl: SceneTiming[]): Shot[] {
  const shots: Shot[] = [];
  scenes.forEach((sc, i) => {
    const t = tl[i]!;
    const dur = Math.max(0.6, t.end - t.start);
    // "hold": a sticky full-frame still with a hard cut in and out (Ink explainer); never re-framed, so it stays pin-sharp
    if (sc.camera === "hold") { shots.push({ scene: i, start: t.start, end: t.start + dur, z0: 1, z1: 1, x0: 0, x1: 0, y0: 0, y1: 0, punch: false, hold: true }); return; }
    const n = Math.max(1, Math.round(dur / 3));
    for (let k = 0; k < n; k++) {
      const s = t.start + (dur * k) / n, e = t.start + (dur * (k + 1)) / n;
      const v = (i * 7 + k * 3) % 5;
      // first shot uses the planned move on a wide framing, later shots re-frame tighter
      const cam: Camera = k === 0 ? sc.camera : (["push_in", "pan_right", "tilt_up", "pan_left", "pull_out"] as Camera[])[v]!;
      const base = k === 0 ? 1.05 : 1.3 + (v % 3) * 0.15;
      const fx = k === 0 ? 0 : [-0.5, 0.45, 0, -0.3, 0.35][v]!;
      const fy = k === 0 ? 0 : [-0.35, -0.2, -0.5, 0.2, -0.1][v]!;
      const m = 0.09;
      const sh: Shot = { scene: i, start: s, end: e, z0: base, z1: base, x0: fx, x1: fx, y0: fy, y1: fy, punch: false };
      if (cam === "push_in") sh.z1 = base + 0.16;
      if (cam === "pull_out") { sh.z0 = base + 0.18; }
      if (cam === "pan_left") { sh.x0 = fx + 0.5; sh.x1 = fx - 0.5; sh.z0 = sh.z1 = base + m; }
      if (cam === "pan_right") { sh.x0 = fx - 0.5; sh.x1 = fx + 0.5; sh.z0 = sh.z1 = base + m; }
      if (cam === "tilt_up") { sh.y0 = fy + 0.6; sh.y1 = fy - 0.6; sh.z0 = sh.z1 = base + m; }
      if (cam === "tilt_down") { sh.y0 = fy - 0.6; sh.y1 = fy + 0.6; sh.z0 = sh.z1 = base + m; }
      if (cam === "punch_in") { sh.punch = true; sh.z1 = base + 0.35; }
      if (cam === "orbit") { sh.x0 = fx - 0.4; sh.x1 = fx + 0.4; sh.y0 = fy + 0.25; sh.y1 = fy - 0.25; sh.z0 = base + 0.05; sh.z1 = base + 0.2; }
      shots.push(sh);
    }
  });
  return shots;
}

/** Playback speed that stretches a clip of `clipSec` across `spanSec` (never below half speed, never sped up). */
export function clipRate(clipSec: number, spanSec: number) {
  return Math.max(0.5, Math.min(1, clipSec / Math.max(0.1, spanSec)));
}

function drawImage(ctx: CanvasRenderingContext2D, img: ImageBitmap | HTMLVideoElement, w: number, h: number, zoom: number, panX: number, panY: number, ox = 0, oy = 0) {
  const iw = img instanceof HTMLVideoElement ? img.videoWidth : img.width;
  const ih = img instanceof HTMLVideoElement ? img.videoHeight : img.height;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * scale, dh = ih * scale;
  const x = (w - dw) / 2 + Math.max(-1, Math.min(1, panX)) * (dw - w) / 2 + ox;
  const y = (h - dh) / 2 + Math.max(-1, Math.min(1, panY)) * (dh - h) / 2 + oy;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, x, y, dw, dh);
}

function drawCaption(ctx: CanvasRenderingContext2D, text: string, w: number, h: number, vertical: boolean, pop: number) {
  const size = Math.round(w * (vertical ? 0.088 : 0.05));
  const words = text.split(" ");
  const em = emphasisIndex(words);
  ctx.save();
  const y = vertical ? h * 0.68 : h * 0.8;
  const sc = 1 + 0.25 * (1 - easeOut(Math.min(1, pop)));
  ctx.translate(w / 2, y); ctx.scale(sc, sc);
  ctx.textBaseline = "middle"; ctx.lineJoin = "round"; ctx.textAlign = "left";
  const font = (k: number) => `900 ${Math.round(size * k)}px Manrope, "Arial Black", system-ui, sans-serif`;
  const gap = size * 0.28;
  const widths = words.map((wd, i) => { ctx.font = font(i === em ? 1.25 : 1); return ctx.measureText(wd).width; });
  let x = -(widths.reduce((a, b) => a + b, 0) + gap * (words.length - 1)) / 2;
  words.forEach((wd, i) => {
    const k = i === em ? 1.25 : 1;
    ctx.font = font(k);
    ctx.lineWidth = size * k * 0.24; ctx.strokeStyle = "#000000";
    ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = size * 0.25; ctx.shadowOffsetY = size * 0.06;
    ctx.strokeText(wd, x, 0);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = i === em ? "#FFD60A" : "#FFFFFF";
    ctx.fillText(wd, x, 0);
    x += widths[i]! + gap;
  });
  ctx.restore();
}

function drawHook(ctx: CanvasRenderingContext2D, text: string, w: number, h: number, vertical: boolean, el: number) {
  const a = Math.min(1, el / 0.2) * Math.min(1, Math.max(0, (3 - el) / 0.3));
  if (a <= 0) return;
  const size = Math.round(w * (vertical ? 0.075 : 0.045));
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = `900 ${size}px Manrope, "Arial Black", system-ui, sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  // wrap into max 2 lines
  const words = text.toUpperCase().split(/\s+/);
  const lines: string[] = [""];
  for (const wd of words) {
    const tryL = `${lines[lines.length - 1]} ${wd}`.trim();
    if (ctx.measureText(tryL).width > w * 0.82 && lines[lines.length - 1]) lines.push(wd); else lines[lines.length - 1] = tryL;
  }
  const y0 = h * (vertical ? 0.1 : 0.09); // top of frame, above faces
  lines.forEach((ln, i) => {
    const y = y0 + i * size * 1.15;
    ctx.lineWidth = size * 0.22; ctx.strokeStyle = "#000000"; ctx.strokeText(ln, w / 2, y);
    ctx.fillStyle = "#FFFFFF"; ctx.fillText(ln, w / 2, y);
  });
  ctx.restore();
}

/** Caption groups: one word at a time, pairing tiny words with their neighbour. */
function captionWords(words: Word[]): Word[] {
  const out: Word[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const clean = (x: string) => x.replace(/^["'“‘(]+|["'”’)]+$/g, "");
    const next = words[i + 1];
    if (next && clean(w.text).length <= 3 && clean(next.text).length <= 7) {
      out.push({ text: `${clean(w.text)} ${clean(next.text)}`, t0: w.t0, t1: next.t1 }); i++;
    } else out.push({ text: clean(w.text), t0: w.t0, t1: w.t1 });
  }
  return out;
}

// ---------------- music ----------------

const NOTE = (m: number) => 440 * 2 ** ((m - 69) / 12);
const TENSION = [[45, 48, 52], [41, 45, 48], [43, 47, 50], [40, 44, 47]]; // Am F G E
const REVEAL = [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]]; // C G Am F

function scheduleMusic(ctx: BaseAudioContext, out: AudioNode, at: number, step: number, mood: "tension" | "reveal") {
  const bar = Math.floor(step / 8) % 4;
  const chord = (mood === "tension" ? TENSION : REVEAL)[bar]!;
  const dur = 60 / 128 / 2;
  // staccato strings / plucks
  const o = ctx.createOscillator(); const g = ctx.createGain(); const f = ctx.createBiquadFilter();
  o.type = mood === "tension" ? "sawtooth" : "triangle";
  o.frequency.value = NOTE(chord[step % 3]! + (mood === "tension" ? 12 : 24));
  f.type = "lowpass"; f.frequency.value = mood === "tension" ? 1400 : 3000;
  o.connect(f); f.connect(g); g.connect(out);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(mood === "tension" ? 0.22 : 0.16, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur * 0.9);
  o.start(at); o.stop(at + dur);
  // bass + kick on beats
  if (step % 2 === 0) {
    const b = ctx.createOscillator(); const bg = ctx.createGain();
    b.type = "sine"; b.frequency.value = NOTE(chord[0]! - 12); b.connect(bg); bg.connect(out);
    bg.gain.setValueAtTime(0.0001, at); bg.gain.exponentialRampToValueAtTime(0.35, at + 0.01); bg.gain.exponentialRampToValueAtTime(0.0001, at + dur * 1.8);
    b.start(at); b.stop(at + dur * 2);
  }
  if (step % 4 === 0) {
    const k = ctx.createOscillator(); const kg = ctx.createGain();
    k.frequency.setValueAtTime(120, at); k.frequency.exponentialRampToValueAtTime(40, at + 0.15);
    k.connect(kg); kg.connect(out);
    kg.gain.setValueAtTime(0.5, at); kg.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    k.start(at); k.stop(at + 0.25);
  }
}

// ---------------- render ----------------

export interface RenderStats { lufs: number; lra: number; avgShotSec: number; wordsPerSec: number }

/** Atlas pace per beat: a touch faster in action, slower at the reveal. */
export function beatRate(beat: string | undefined) {
  if (beat === "countdown" || beat === "climax" || beat === "defeat" || beat === "try" || beat === "fail" || beat === "escalation") return 0.9;
  if (beat === "reveal" || beat === "proof" || beat === "analogy") return 0.82;
  return ATLAS_RATE;
}

export const PRE_REVEAL_PAUSE = 0.4;
export const ATLAS_WPM = 153;
/** Long-form documentary narrator: same voice, calmer storytelling pace. */
export const LONG_WPM = 142;
export const narrationWpm = (width: number, height: number) => (width > height ? LONG_WPM : ATLAS_WPM);
/** Stretch factor that brings a take of `actual` seconds to `target` seconds (limited so the voice stays natural). */
export function paceRate(actual: number, target: number) {
  return Math.max(0.8, Math.min(1.45, actual / Math.max(0.5, target)));
}

/** Voice pacing + timeline shared by the live recorder and the offline still-cut renderer. */
async function prepareTimeline(actx: BaseAudioContext, scenes: RenderScene[], voice: VoiceChunk[], o: Pick<RenderOptions, "width" | "height" | "wpm">) {
  let buffers = await Promise.all(voice.map((v) => actx.decodeAudioData(v.audio.slice(0))));
  // Fit every take to the approved Atlas pace (~153 wpm), a touch faster in action and slower at the reveal.
  const wpm = o.wpm ?? narrationWpm(o.width, o.height);
  buffers = buffers.map((b, i) => {
    // Measured Ink timing is bound to this exact waveform. Preserve its expressive pauses and pace.
    if (voice[i]?.alignment) return b;
    const tb = tightenPauses(actx, b, 0.35, 0.25);
    const words = voice[i]!.scenes.reduce((a, si) => a + scenes[si]!.text.split(/\s+/).filter(Boolean).length, 0);
    const bd = speechBounds(tb);
    const target = ((words * 60) / wpm) * (ATLAS_RATE / beatRate(scenes[voice[i]!.scenes[0]!]?.beat));
    return timeStretch(actx, tb, paceRate(bd.to - bd.from, target));
  });
  const LEAD = 0.15, JOIN = 0.06;
  let t = LEAD;
  let voiceRms = 0, voiceN = 0;
  const chunks = buffers.map((b, i) => {
    const bd = speechBounds(b);
    const first = scenes[voice[i]!.scenes[0]!];
    if (i > 0 && first?.beat === "reveal") t += PRE_REVEAL_PAUSE; // silent beat before the answer
    const c = { scenes: voice[i]!.scenes, dur: bd.to - bd.from, start: t, from: bd.from, buf: b, alignment: voice[i]?.alignment };
    const d = b.getChannelData(0);
    for (let k = Math.floor(bd.from * b.sampleRate); k < bd.to * b.sampleRate; k += 4) { voiceRms += d[k]! * d[k]!; voiceN++; }
    t += c.dur + JOIN;
    return c;
  });
  // loudness: bring speech to about -17 dBFS RMS so the full mix lands near -14 LUFS
  const rmsDb = 10 * Math.log10(voiceRms / Math.max(1, voiceN) + 1e-12);
  const voiceGain = Math.min(4, Math.max(0.3, 10 ** ((-19 - rmsDb) / 20)));
  const total = t + 0.3; // final silence never longer than 0.3s
  const tl = voice.some(v => v.alignment) ? alignedTimeline(chunks, scenes.map(s => s.text)) : timeline(chunks, scenes.map((s) => s.text));
  tl[0]!.start = 0; tl[tl.length - 1]!.end = total;
  for (let i = 1; i < tl.length; i++) tl[i]!.start = tl[i - 1]!.end;
  const shots = buildShots(scenes, tl);
  const revealAt = tl[scenes.findIndex((s) => s.mood === "reveal")]?.start ?? Infinity;
  const payoffIdx = scenes.findIndex((s) => s.beat === "payoff");
  return { chunks, voiceGain, total, tl, shots, revealAt, payoffIdx };
}

type Timeline = Awaited<ReturnType<typeof prepareTimeline>>;

/** Narration, ducked music bed and foley on any audio context (live or offline). Returns the music bus for step scheduling. */
/** A real recorded effect (AI Image Video's ElevenLabs sounds) on one spoken word. */
export interface RealSound { scene: number; word: number; buf: AudioBuffer; gain: number }

function buildMix(actx: BaseAudioContext, out: AudioNode, t0: number, scenes: RenderScene[], T: Timeline, sfx: boolean, real: RealSound[] = []) {
  const { chunks, voiceGain, total, tl, shots, revealAt, payoffIdx } = T;
  const master = actx.createDynamicsCompressor();
  master.threshold.value = -10; master.knee.value = 6; master.ratio.value = 12; master.attack.value = 0.003; master.release.value = 0.15;
  const makeup = actx.createGain(); makeup.gain.value = 1;
  master.connect(makeup); makeup.connect(out);
  const voiceBus = actx.createGain(); voiceBus.gain.value = 0.9 * voiceGain; voiceBus.connect(master);
  const sfxBus = actx.createGain(); sfxBus.gain.value = 0.45; sfxBus.connect(master);
  const wordSfx = actx.createGain(); wordSfx.gain.value = 0.32; wordSfx.connect(master);
  const musicLp = actx.createBiquadFilter(); musicLp.type = "lowpass"; musicLp.frequency.value = 18000; musicLp.connect(master);
  const musicLift = actx.createGain(); musicLift.gain.value = 1; musicLift.connect(musicLp);
  const musicBus = actx.createGain(); musicBus.gain.value = sfx ? 0.13 : 0; musicBus.connect(musicLift);
  chunks.forEach((c) => {
    const src = actx.createBufferSource(); src.buffer = c.buf; src.connect(voiceBus);
    src.start(t0 + c.start, c.from, c.dur);
    // duck music under the voice
    if (sfx) {
      musicBus.gain.setTargetAtTime(0.06, t0 + c.start - 0.05, 0.08);
      musicBus.gain.setTargetAtTime(0.13, t0 + c.start + c.dur, 0.15);
    }
  });
  if (sfx) {
    if (Number.isFinite(revealAt)) {
      // muffled dip into the reveal, then open up
      musicLp.frequency.setValueAtTime(18000, t0 + Math.max(0, revealAt - 1.6));
      musicLp.frequency.exponentialRampToValueAtTime(350, t0 + revealAt - 0.1);
      musicLp.frequency.exponentialRampToValueAtTime(18000, t0 + revealAt + 0.6);
    }
    const cued = new Set(real.map((r) => r.scene));
    scenes.forEach((sc, i) => {
      const at = t0 + tl[i]!.start;
      if (i > 0 && shots.some((s) => s.scene === i && s.punch)) playSfx(actx, sfxBus, "whoosh", at - 0.12);
      if (cued.has(i)) return;
      if (sc.sfx && sc.sfx !== "none") playSfx(actx, sfxBus, sc.sfx === "crash" ? "splash" : sc.sfx, at + 0.05);
      if (sc.sfx === "crash") playSfx(actx, sfxBus, "boom", at + 0.05);
    });
    if (real.length) {
      // Recorded effects land on the measured onset of the word that names them; the synthesized word sounds step aside.
      const realBus = actx.createGain(); realBus.gain.value = 0.55; realBus.connect(master);
      for (const r of real) {
        const sc = tl[r.scene];
        if (!sc) continue;
        const at = sc.words[r.word]?.t0 ?? sc.start;
        const g = actx.createGain(); g.gain.value = r.gain; g.connect(realBus);
        const src = actx.createBufferSource(); src.buffer = r.buf; src.connect(g);
        src.start(t0 + Math.max(0, at - 0.03));
      }
    } else {
      // sound on the spoken word: "spray" -> spray hiss, "crash" -> crash, ...
      for (const cue of wordSoundCues(tl.flatMap((x) => x.words))) playSfx(actx, wordSfx, cue.kind === "crash" ? "splash" : cue.kind, t0 + cue.at);
    }
    if (payoffIdx >= 0) {
      const pa = t0 + tl[payoffIdx]!.start;
      playSfx(actx, sfxBus, "whoosh", pa - 0.5);
      playSfx(actx, sfxBus, "boom", pa + 0.05);
      // music lift at the payoff
      musicLift.gain.setValueAtTime(1, pa - 0.6);
      musicLift.gain.linearRampToValueAtTime(1.9, pa + 0.4);
    }
    playSfx(actx, sfxBus, "boom", t0 + Math.max(0, total - 1.2));
  }
  return { musicBus, makeup };
}

/** True when every scene is a sticky hard-cut still: the video can be cut frame-exact offline instead of recorded live. */
export function allHeld(scenes: { camera: string }[], clips?: unknown[]) {
  return scenes.length > 0 && scenes.every((s) => s.camera === "hold") && !(clips?.length);
}

/**
 * Offline renderer for hard-cut stills (Ink explainer): mixes the full soundtrack faster than real time and returns
 * an exact cut list, so the encoder places each original image for its precise spoken span (no recorder drift, no
 * canvas recompression, pin-sharp pictures).
 */
export async function renderStillCuts(scenes: { text: string; sfx: string; camera: Camera; mood: "tension" | "reveal"; beat?: string }[], voice: VoiceChunk[], o: Omit<RenderOptions, "clips" | "onProgress"> & { sounds?: { scene: number; word: number; audio: ArrayBuffer; gain: number }[] }) {
  if (voice.some(v => !v.alignment)) throw new Error('Sticky still cuts require measured speech timing');
  const rs = scenes as RenderScene[];
  const SR = 48000;
  const probe = new OfflineAudioContext(1, 1, SR);
  const T = await prepareTimeline(probe, rs, voice, o);
  const off = new OfflineAudioContext(2, Math.ceil((T.total + 0.05) * SR), SR);
  const real: RealSound[] = [];
  for (const snd of o.sfx ? o.sounds ?? [] : []) real.push({ scene: snd.scene, word: snd.word, gain: snd.gain, buf: await off.decodeAudioData(snd.audio.slice(0)) });
  const { musicBus } = buildMix(off, off.destination, 0, rs, T, o.sfx, real);
  const stepLen = 60 / 128 / 2;
  if (o.sfx) for (let k = 0; k * stepLen < T.total - 1; k++) scheduleMusic(off, musicBus, k * stepLen, k, k * stepLen >= T.revealAt ? "reveal" : "tension");
  const mix = await off.startRendering();
  // integrated loudness estimate over 400ms blocks (same gating as the live meter)
  const blocks: number[] = [];
  const L = mix.getChannelData(0), R = mix.getChannelData(1), win = Math.round(0.4 * SR);
  for (let b = 0; b + win <= L.length; b += win) { let a = 0; for (let k = b; k < b + win; k += 2) a += (L[k]! * L[k]! + R[k]! * R[k]!) / 2; blocks.push(10 * Math.log10(a / (win / 2) + 1e-12) - 0.691 + 3); }
  const gated = blocks.filter((x) => x > -50);
  const lufs = gated.length ? 10 * Math.log10(gated.reduce((a, x) => a + 10 ** (x / 10), 0) / gated.length) : -60;
  const cuts = T.tl.map((x, i) => ({ scene: i, start: x.start, end: x.end }));
  const words = rs.reduce((a, s) => a + s.text.split(/\s+/).filter(Boolean).length, 0);
  return { wav: encodeWav(mix), cuts, duration: T.total, stats: { lufs, lra: 0, avgShotSec: T.total / cuts.length, wordsPerSec: words / T.total } };
}

function encodeWav(b: AudioBuffer): Blob {
  const ch = b.numberOfChannels, n = b.length, out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) out.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); str(8, "WAVE"); str(12, "fmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
  out.setUint16(22, ch, true); out.setUint32(24, b.sampleRate, true); out.setUint32(28, b.sampleRate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  str(36, "data"); out.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => b.getChannelData(c));
  let p = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, data[c]![i]!)); out.setInt16(p, v < 0 ? v * 0x8000 : v * 0x7fff, true); p += 2; }
  return new Blob([out.buffer], { type: "audio/wav" });
}

export async function renderVideo(scenes: RenderScene[], voice: VoiceChunk[], o: RenderOptions): Promise<{ blob: Blob; mime: string; duration: number; stats: RenderStats }> {
  const actx = new AudioContext();
  await actx.resume();
  const T = await prepareTimeline(actx, scenes, voice, o);
  const { total, tl, shots, revealAt } = T;
  const caps = tl.map((x) => captionWords(x.words)).flat();
  const clipOf = new Map<number, { scenes: number[]; video: HTMLVideoElement; started?: boolean }>();
  for (const c of o.clips ?? []) { const e = { ...c }; c.scenes.forEach((i) => clipOf.set(i, e)); }

  const canvas = document.createElement("canvas");
  canvas.width = o.width; canvas.height = o.height;
  const ctx = canvas.getContext("2d")!;
  const dest = actx.createMediaStreamDestination();
  const t0 = actx.currentTime + 0.15;
  const { musicBus, makeup } = buildMix(actx, dest, t0, scenes, T, o.sfx);
  const meter = actx.createAnalyser(); meter.fftSize = 2048; makeup.connect(meter);

  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mime = pickMime();
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: o.width > 1500 || o.height > 1500 ? 14_000_000 : 6_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  const vertical = o.height > o.width;

  rec.start(1000);
  const stepLen = 60 / 128 / 2;
  let nextStep = 0;
  const loud: number[] = [];
  const mbuf = new Float32Array(meter.fftSize);

  const drawShot = (sh: Shot, el: number, alpha: number) => {
    const sc = scenes[sh.scene]!;
    const local = Math.max(0, el - sh.start);
    const p = Math.min(1, local / Math.max(0.1, sh.end - sh.start));
    const pe = sh.punch ? (local < 0.28 ? easeOut(local / 0.28) * 0.8 : 0.8 + 0.2 * p) : ease(p);
    let zoom = sh.z0 + (sh.z1 - sh.z0) * pe + (sh.punch ? Math.max(0, 1 - local / 0.22) * 0.06 : 0);
    let ox = sh.hold ? 0 : Math.sin(el * 1.1) * o.width * 0.003, oy = sh.hold ? 0 : Math.cos(el * 0.9) * o.height * 0.002;
    const sceneLocal = el - tl[sh.scene]!.start;
    if (!sh.hold && ["boom", "thunder", "clang", "snap", "splash", "crash", "wave"].includes(sc.sfx) && sceneLocal < 0.5) {
      const a = (1 - sceneLocal / 0.5) * o.width * 0.014;
      ox += (Math.random() - 0.5) * a; oy += (Math.random() - 0.5) * a; zoom += 0.02;
    }
    ctx.globalAlpha = alpha;
    const clip = clipOf.get(sh.scene);
    if (clip) {
      const first = clip.scenes[0]!, last = clip.scenes[clip.scenes.length - 1]!;
      const cs = tl[first]!.start, span = Math.max(0.5, tl[last]!.end - cs);
      if (!clip.started) {
        clip.started = true;
        clip.video.currentTime = 0;
        // Short clips are slowed (down to half speed) to cover their whole scene run.
        clip.video.playbackRate = clipRate(clip.video.duration || span, span);
        void clip.video.play().catch(() => undefined);
      }
      // Keep it moving if the browser paused it early; once it ends, its last frame
      // holds while a slow push-in continues so the run never looks frozen.
      if (clip.video.paused && !clip.video.ended) void clip.video.play().catch(() => undefined);
      const cp = Math.min(1, Math.max(0, (el - cs) / span));
      drawImage(ctx, clip.video, o.width, o.height, 1.02 + 0.1 * ease(cp), 0, 0, ox * 0.5, oy * 0.5);
    } else {
      drawImage(ctx, sc.image, o.width, o.height, zoom, sh.x0 + (sh.x1 - sh.x0) * pe, sh.y0 + (sh.y1 - sh.y0) * pe, ox, oy);
    }
    ctx.globalAlpha = 1;
    if (sh.punch && local < 0.08) { ctx.fillStyle = "rgba(255,255,255,0.3)"; ctx.fillRect(0, 0, o.width, o.height); }
  };

  const DISSOLVE = 0.35;
  const ticker = backgroundTicker(1000 / 30);
  const tick = ticker.next;
  await new Promise<void>((resolve) => {
    let si = 0, ci = 0, lastMeter = 0, acc = 0, accN = 0;
    const frame = () => {
      const el = actx.currentTime - t0;
      if (el >= total) { resolve(); return; }
      while (o.sfx && nextStep * stepLen < Math.min(el + 0.5, total - 1)) {
        const at = nextStep * stepLen;
        scheduleMusic(actx, musicBus, t0 + at, nextStep, at >= revealAt ? "reveal" : "tension");
        nextStep++;
      }
      while (si < shots.length - 1 && el >= shots[si]!.end) si++;
      const sh = shots[Math.min(si, shots.length - 1)]!;
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, o.width, o.height);
      const local = el - sh.start;
      const prev = si > 0 ? shots[si - 1] : undefined;
      if (prev && !sh.punch && !sh.hold && local < DISSOLVE) {
        drawShot(prev, el, 1);
        drawShot(sh, el, easeOut(local / DISSOLVE));
      } else drawShot(sh, el, 1);
      if (!sh.hold) {
        const g = ctx.createRadialGradient(o.width / 2, o.height / 2, Math.min(o.width, o.height) * 0.4, o.width / 2, o.height / 2, Math.max(o.width, o.height) * 0.8);
        g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.3)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, o.width, o.height);
      }
      if (o.hookText && el < 3) drawHook(ctx, o.hookText, o.width, o.height, vertical, el);
      if (o.captions) {
        while (ci < caps.length - 1 && el >= caps[ci]!.t1) ci++;
        const c = caps[ci];
        if (c && el >= c.t0 - 0.02 && el <= c.t1 + 0.05) drawCaption(ctx, c.text, o.width, o.height, vertical, (el - c.t0) / 0.1);
      }
      // loudness meter (approximate, 400ms blocks)
      meter.getFloatTimeDomainData(mbuf);
      for (let k = 0; k < mbuf.length; k += 2) { acc += mbuf[k]! * mbuf[k]!; accN++; }
      if (el - lastMeter >= 0.4) { loud.push(10 * Math.log10(acc / Math.max(1, accN) + 1e-12) - 0.691 + 3); acc = 0; accN = 0; lastMeter = el; }
      o.onProgress(Math.min(100, (el / total) * 100));
      tick(frame);
    };
    frame();
  });
  ticker.stop();

  rec.stop();
  await stopped;
  stream.getTracks().forEach((tr) => tr.stop());
  await actx.close();
  o.clips?.forEach((c) => c.video.pause());
  const gated = loud.filter((x) => x > -50).sort((a, b) => a - b);
  const lufs = gated.length ? 10 * Math.log10(gated.reduce((a, x) => a + 10 ** (x / 10), 0) / gated.length) : -60;
  // LRA from 3s short-term windows (~7 blocks)
  const st: number[] = [];
  for (let i = 0; i + 7 <= loud.length; i++) st.push(10 * Math.log10(loud.slice(i, i + 7).reduce((a, x) => a + 10 ** (x / 10), 0) / 7));
  const sts = st.filter((x) => x > lufs - 20).sort((a, b) => a - b);
  const lra = sts.length > 4 ? sts[Math.floor(sts.length * 0.95) - 1]! - sts[Math.floor(sts.length * 0.1)]! : 0;
  const words = scenes.reduce((a, s) => a + s.text.split(/\s+/).filter(Boolean).length, 0);
  const base = mime.split(";")[0] ?? "video/webm";
  return { blob: new Blob(parts, { type: base }), mime: base, duration: total, stats: { lufs, lra, avgShotSec: total / shots.length, wordsPerSec: words / total } };
}

/** Frame timer that keeps full speed when the tab is hidden or minimised.
 *  Browsers throttle page timers in background tabs; timers inside a Web Worker are not throttled. */
export function backgroundTicker(ms: number) {
  let worker: Worker | null = null;
  let pending: (() => void) | null = null;
  try {
    const src = `let t=null;onmessage=(e)=>{if(e.data==="stop"){clearTimeout(t);close();return;}t=setTimeout(()=>postMessage(0),e.data);}`;
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    worker.onmessage = () => { const f = pending; pending = null; f?.(); };
  } catch { worker = null; }
  return {
    next(fn: () => void) {
      if (worker) { pending = fn; worker.postMessage(ms); } else setTimeout(fn, ms);
    },
    stop() { worker?.postMessage("stop"); worker = null; },
  };
}
