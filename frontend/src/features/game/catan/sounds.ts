// Sound effects, synthesised with Web Audio: there are no audio files.

export interface SoundSettings {
  muted: boolean;
  volume: number; // 0 to 1
}

const KEY = 'catan-sound';
let settings: SoundSettings = { muted: false, volume: 0.6 };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  if (saved && typeof saved.muted === 'boolean' && saved.volume >= 0 && saved.volume <= 1) {
    settings = { muted: saved.muted, volume: saved.volume };
  }
} catch {
  // Storage can be unavailable or hold something else; keep the defaults.
}

const listeners = new Set<() => void>();
export const getSound = () => settings;
export const onSoundChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let hiss: AudioBuffer | null = null;

// Squared, because loudness is not linear.
const level = () => (settings.muted ? 0 : settings.volume ** 2);

export function setSound(next: Partial<SoundSettings>) {
  settings = { ...settings, ...next };
  if (master && ctx) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.02);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Not saved, but it still applies until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

/** Null until the page may make noise (browsers need a click or key first). */
function ready(): { ctx: AudioContext; out: AudioNode } | null {
  if (level() === 0 || typeof AudioContext === 'undefined') return null;
  if (!(navigator.userActivation?.hasBeenActive ?? true)) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = level();
    const limiter = ctx.createDynamicsCompressor();
    master.connect(limiter).connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return { ctx, out: master! };
}

interface Tone {
  at?: number;
  time?: number;
  gain?: number;
  type?: OscillatorType;
  to?: number; // slide to this pitch
  attack?: number;
}

function tone(pitch: number, { at = 0, time = 0.3, gain = 0.2, type = 'triangle', to, attack = 0.005 }: Tone = {}) {
  const audio = ready();
  if (!audio) return;
  const start = audio.ctx.currentTime + at;
  const osc = audio.ctx.createOscillator();
  const env = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(pitch, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + time);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(gain, start + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, start + time);
  osc.connect(env).connect(audio.out);
  osc.start(start);
  osc.stop(start + time + 0.02);
}

interface Noise {
  at?: number;
  time?: number;
  gain?: number;
  type?: BiquadFilterType;
  q?: number;
  to?: number;
}

function noise(cutoff: number, { at = 0, time = 0.06, gain = 0.3, type = 'bandpass', q = 1, to }: Noise = {}) {
  const audio = ready();
  if (!audio) return;
  const start = audio.ctx.currentTime + at;
  const source = audio.ctx.createBufferSource();
  source.buffer = hiss;
  const filter = audio.ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(cutoff, start);
  if (to) filter.frequency.exponentialRampToValueAtTime(to, start + time);
  const env = audio.ctx.createGain();
  env.gain.setValueAtTime(gain, start);
  env.gain.exponentialRampToValueAtTime(0.0001, start + time);
  source.connect(filter).connect(env).connect(audio.out);
  source.start(start, Math.random() * 0.5, time + 0.02);
}

function knock(at: number, pitch = 190, gain = 0.4) {
  tone(pitch, { at, time: 0.11, gain, type: 'sine', to: pitch * 0.5 });
  noise(1100, { at, time: 0.045, gain: gain * 0.8 });
}

function bell(pitch: number, at = 0, gain = 0.16) {
  tone(pitch, { at, time: 0.9, gain, type: 'sine' });
  tone(pitch * 2.01, { at, time: 0.5, gain: gain * 0.4, type: 'sine' });
  tone(pitch * 3.02, { at, time: 0.25, gain: gain * 0.2, type: 'sine' });
}

const swish = (at = 0) => noise(900, { at, time: 0.18, gain: 0.22, q: 0.8, to: 4200 });
const arpeggio = (pitches: number[], gap: number, gain = 0.15) =>
  pitches.forEach((p, i) => bell(p, i * gap, gain));

const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

export const sounds = {
  dice() {
    // Rattles that slow down and settle.
    for (let i = 0, at = 0; i < 9; i++, at += 0.05 + i * 0.011) {
      noise(1800 + Math.random() * 1500, { at, time: 0.05, gain: 0.4 - i * 0.025, q: 2.5 });
      tone(320 + Math.random() * 160, { at, time: 0.05, gain: 0.1, type: 'square', to: 160 });
    }
    knock(0.84, 150, 0.28);
    knock(0.9, 130, 0.22);
  },
  collect(step: number, mine: boolean) {
    const pitch = SCALE[step % SCALE.length];
    tone(pitch, { time: 0.28, gain: mine ? 0.26 : 0.07 });
    tone(pitch * 2, { time: 0.16, gain: mine ? 0.09 : 0.02, type: 'sine' });
  },
  blocked() {
    tone(95, { time: 0.4, gain: 0.35, type: 'sine', to: 48 });
    noise(260, { time: 0.22, gain: 0.35, type: 'lowpass' });
  },
  road() {
    knock(0.12, 210);
    knock(0.26, 180, 0.3);
  },
  settlement() {
    knock(0.3, 170);
    knock(0.48, 200, 0.32);
    knock(0.62, 230, 0.28);
  },
  city() {
    [0.25, 0.4, 0.52, 0.62].forEach((at, i) => knock(at, 130 + i * 25, 0.36));
    [392, 523.25, 659.25].forEach((p, i) => bell(p, 0.75 + i * 0.09, 0.13));
  },
  card() {
    swish();
    bell(880, 0.14, 0.08);
  },
  play() {
    swish();
    arpeggio([440, 554.37, 659.25], 0.08, 0.12);
  },
  robber() {
    tone(150, { time: 0.8, gain: 0.16, type: 'sawtooth', to: 70 });
    tone(158, { time: 0.8, gain: 0.12, type: 'sawtooth', to: 74 });
    noise(300, { at: 0.65, time: 0.25, gain: 0.4, type: 'lowpass' });
  },
  discard() {
    [520, 430, 350].forEach((p, i) => tone(p, { at: i * 0.09, time: 0.18, gain: 0.14 }));
  },
  offer() {
    tone(587.33, { time: 0.16, gain: 0.16 });
    tone(783.99, { at: 0.12, time: 0.24, gain: 0.16 });
  },
  trade() {
    arpeggio([523.25, 659.25, 783.99], 0.09, 0.12);
    noise(5200, { at: 0.05, time: 0.12, gain: 0.08, q: 4 });
  },
  turn() {
    bell(659.25, 0, 0.18);
    bell(987.77, 0.16, 0.15);
  },
  award() {
    arpeggio([523.25, 659.25, 783.99, 1046.5], 0.1);
  },
  win() {
    arpeggio([392, 523.25, 659.25, 783.99, 1046.5, 1318.5], 0.13, 0.17);
    [523.25, 659.25, 783.99].forEach((p) => tone(p, { at: 0.85, time: 1.6, gain: 0.1, attack: 0.05 }));
  },
  lose() {
    [523.25, 466.16, 392, 311.13].forEach((p, i) => tone(p, { at: i * 0.2, time: 0.5, gain: 0.14 }));
  },
  chat() {
    tone(1174.66, { time: 0.1, gain: 0.07, type: 'sine', to: 1480 });
  },
};
