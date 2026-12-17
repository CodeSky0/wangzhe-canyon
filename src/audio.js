import { S } from './state.js';

let ctx = null;
let master = null;
let muted = false;
const lastPlay = {};

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);
}

export function setMuted(v) {
  muted = v;
  if (master) master.gain.value = v ? 0 : 0.55;
}

export function isMuted() { return muted; }

function gate(key, ms) {
  const now = performance.now();
  if (lastPlay[key] && now - lastPlay[key] < ms) return false;
  lastPlay[key] = now;
  return true;
}

function env(node, t0, dur, peak) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  node.connect(g);
  g.connect(master);
  return g;
}

function tone(freq, dur, type = 'sine', peak = 0.14, slide = 0, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t0 + dur);
  env(o, t0, dur, peak);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

function noise(dur, peak = 0.1, filterFreq = 1400, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = filterFreq;
  f.Q.value = 0.9;
  src.connect(f);
  env(f, t0, dur, peak);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

export const SFX = {
  ui() { if (!ctx) return; tone(720, 0.07, 'triangle', 0.06); tone(1080, 0.08, 'triangle', 0.04, 1, 0.04); },
  select() { if (!ctx) return; tone(420, 0.12, 'triangle', 0.07, 1.6); noise(0.14, 0.03, 2600); },
  cast(kind) {
    if (!ctx) return;
    if (!gate('cast', 55)) return;
    if (kind === 'magic') { tone(660, 0.22, 'sine', 0.1, 2.2); noise(0.18, 0.05, 2200); }
    else if (kind === 'dash') { noise(0.2, 0.08, 700); tone(320, 0.16, 'sawtooth', 0.05, 1.8); }
    else { tone(520, 0.15, 'triangle', 0.09, 1.7); noise(0.1, 0.04, 1600); }
  },
  ult() {
    if (!ctx) return;
    tone(160, 0.5, 'sawtooth', 0.1, 2.4);
    noise(0.45, 0.09, 900);
    tone(320, 0.4, 'sine', 0.07, 2, 0.06);
  },
  hit() {
    if (!ctx) return;
    if (!gate('hit', 55)) return;
    noise(0.06, 0.05, 1000);
  },
  hurt() {
    if (!ctx) return;
    if (!gate('hurt', 240)) return;
    tone(190, 0.12, 'square', 0.045, 0.7);
  },
  death() {
    if (!ctx) return;
    tone(330, 0.42, 'sine', 0.1, 0.35);
    noise(0.3, 0.06, 700, 0.05);
  },
  levelUp() {
    if (!ctx) return;
    [523, 659, 784].forEach((f, i) => tone(f, 0.22, 'triangle', 0.07, 1, i * 0.06));
  },
  purchase() {
    if (!ctx) return;
    tone(880, 0.1, 'triangle', 0.06, 1.3);
    tone(1320, 0.12, 'triangle', 0.05, 1.2, 0.05);
  },
  towerDown() {
    if (!ctx) return;
    tone(90, 0.6, 'sine', 0.16, 0.55);
    noise(0.5, 0.12, 300);
  },
  win() {
    if (!ctx) return;
    [392, 523, 659, 784].forEach((f, i) => tone(f, 0.5, 'triangle', 0.1, 1, i * 0.11));
  },
  lose() {
    if (!ctx) return;
    [392, 330, 262].forEach((f, i) => tone(f, 0.6, 'sine', 0.1, 0.95, i * 0.15));
  },
};
