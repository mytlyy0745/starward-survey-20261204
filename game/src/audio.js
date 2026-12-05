// STARWARD SURVEY — audio.js
// Standalone WebAudio synth module: generative ambient music + sound effects.
// Pure WebAudio oscillators only. No samples, no external files, no network,
// no imports, no DOM access (the AudioContext is the only browser object used).
// All original: the pad progression and every effect were composed for this game.
//
// Drop-in API (replaces the stub in game/src/audio.js):
//   init()        create/resume the AudioContext on first user gesture, start music
//   setMuted(b)   mute / unmute everything
//   thrust(on)    continuous engine hum while thrusting
//   scan()        sonar-like ping
//   pickup()      crystal chime
//   alarm()       low hull warning
//   win()         mission-complete fanfare
//   lose()        somber descending phrase
//
// Safety contract: every public function is guarded so that a missing or
// blocked AudioContext (old browser, autoplay policy, headless test) never
// throws and never breaks the game loop. Sounds are simply skipped.

const MASTER_VOLUME = 0.9; // master bus level; mute multiplies this to 0
const PAD_VOLUME = 0.045; // ambient pad: deliberately very quiet
const SFX_VOLUME = 0.5; // effects bus level

// Generative pad progression — slow chord drift, one chord per bar.
// Cmaj9 -> Am9 -> Fmaj9 -> G6. Frequencies in Hz (equal temperament, A4 = 440).
const PAD_CHORDS = [
  [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9: C3 E3 G3 B3 D4
  [110.0, 130.81, 164.81, 196.0, 246.94], // Am9:   A2 C3 E3 G3 B3
  [87.31, 110.0, 130.81, 164.81, 196.0], // Fmaj9:  F2 A2 C3 E3 G3
  [98.0, 123.47, 146.83, 164.81, 196.0], // G6:     G2 B2 D3 E3 G3
];
const CHORD_SECONDS = 8; // one chord every 8 s: slow enough to drift, not loop
const PAD_ATTACK = 3.0; // slow fade-in per chord so changes melt, never jump

let ctx = null; // AudioContext, created lazily by init()
let master = null; // master GainNode -> destination
let sfxBus = null; // effects GainNode -> master
let padBus = null; // ambient GainNode -> master
let muted = false;
let ambientStarted = false;
let padTimer = null;
let padChordIndex = 0;
let padVoices = []; // oscillators of the chord currently sounding

// Thrust (engine hum) nodes, built once and kept alive; gain follows on/off.
let thrustNodes = null;

/** Resolve the AudioContext constructor without touching the DOM. */
function audioContextCtor() {
  try {
    const g = typeof globalThis !== 'undefined' ? globalThis : null;
    if (!g) return null;
    return g.AudioContext || g.webkitAudioContext || null;
  } catch {
    return null;
  }
}

/** Current context time, or 0 when there is no context yet. */
function now() {
  try {
    return ctx ? ctx.currentTime : 0;
  } catch {
    return 0;
  }
}

/** Fade a gain to a target without clicks. */
function glide(param, value, t, tau) {
  try {
    param.setTargetAtTime(value, t, tau);
  } catch {
    // A dead parameter must never break the game.
  }
}

/** One-shot tone: oscillator -> gain envelope -> destination bus. */
function tone(opts) {
  if (!ctx) return;
  try {
    const t0 = now() + (opts.delay || 0);
    const dur = opts.dur || 0.3;
    const osc = ctx.createOscillator();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.freq || 440, t0);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.slideTo), t0 + dur);
    }
    if (opts.vibrato) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = opts.vibrato;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = opts.vibratoDepth || 4;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + dur + 0.05);
    }
    const gain = ctx.createGain();
    const peak = opts.gain == null ? 0.2 : opts.gain;
    const attack = opts.attack == null ? 0.005 : opts.attack;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(opts.bus || sfxBus || master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  } catch {
    // Sound failure is never a game failure.
  }
}

/** Start one pad chord: a stack of soft, slightly detuned triangle voices. */
function startPadChord(freqs, t0) {
  if (!ctx || !padBus) return;
  try {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t0);
    filter.frequency.linearRampToValueAtTime(1400, t0 + CHORD_SECONDS);
    filter.Q.value = 0.4;
    const chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, t0);
    chordGain.gain.exponentialRampToValueAtTime(PAD_VOLUME, t0 + PAD_ATTACK);
    // Crossfade out as the next chord fades in.
    chordGain.gain.setValueAtTime(PAD_VOLUME, t0 + CHORD_SECONDS - PAD_ATTACK);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, t0 + CHORD_SECONDS + 0.5);
    filter.connect(chordGain);
    chordGain.connect(padBus);

    const voices = [];
    for (const freq of freqs) {
      for (const detune of [-4, 3]) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        osc.connect(filter);
        osc.start(t0);
        osc.stop(t0 + CHORD_SECONDS + 0.6);
        voices.push(osc);
      }
    }
    // One slow LFO breathing on the filter: the "drift".
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 250;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start(t0);
    lfo.stop(t0 + CHORD_SECONDS + 0.6);
    voices.push(lfo);

    // Retire the previous chord's voices once its fade-out is done.
    const old = padVoices;
    padVoices = voices;
    const retireAt = (t0 + CHORD_SECONDS + 0.7 - now()) * 1000;
    setTimeout(() => {
      for (const v of old) {
        try {
          v.stop();
        } catch {
          // Already stopped.
        }
        try {
          v.disconnect();
        } catch {
          // Already disconnected.
        }
      }
    }, Math.max(0, retireAt));
  } catch {
    // Ambient failure must never break the game.
  }
}

/** Begin the generative pad scheduler (called once, from init). */
function startAmbient() {
  if (!ctx || ambientStarted) return;
  try {
    ambientStarted = true;
    padChordIndex = 0;
    startPadChord(PAD_CHORDS[0], now() + 0.1);
    padChordIndex = 1;
    padTimer = setInterval(() => {
      try {
        if (!ctx) return;
        if (ctx.state === 'suspended') return; // wait out a suspended context
        startPadChord(PAD_CHORDS[padChordIndex % PAD_CHORDS.length], now() + 0.1);
        padChordIndex += 1;
      } catch {
        // Scheduler failure must never break the game.
      }
    }, CHORD_SECONDS * 1000);
  } catch {
    ambientStarted = false;
  }
}

/** Build the persistent thrust nodes (sawtooth hum + filtered noise). */
function buildThrust() {
  if (!ctx || thrustNodes) return;
  try {
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    out.connect(sfxBus || master);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 52;
    const oscFilter = ctx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.value = 320;
    oscFilter.Q.value = 1.2;
    const oscGain = ctx.createGain();
    oscGain.gain.value = 0.5;
    osc.connect(oscFilter);
    oscFilter.connect(oscGain);
    oscGain.connect(out);

    // Noise is generated in code (a 1 s buffer of random samples), not a file.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 480;
    noiseFilter.Q.value = 0.8;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.35;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(out);

    osc.start();
    noise.start();
    thrustNodes = { out, osc, noiseFilter };
  } catch {
    thrustNodes = null;
  }
}

/**
 * Create the AudioContext lazily on first user gesture and start the music.
 * Safe to call repeatedly: later calls only resume a suspended context.
 * Returns true when audio is live, false when no AudioContext is available.
 * Call from the first keydown / pointerdown handler in main.js.
 */
export function init() {
  try {
    if (!ctx) {
      const Ctor = audioContextCtor();
      if (!Ctor) return false;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : MASTER_VOLUME;
      master.connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = SFX_VOLUME;
      sfxBus.connect(master);
      padBus = ctx.createGain();
      padBus.gain.value = 1;
      padBus.connect(master);
    }
    if (ctx.state === 'suspended') {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
    }
    startAmbient();
    return true;
  } catch {
    return false;
  }
}

/** Mute (true) or unmute (false) everything. Safe before init(). */
export function setMuted(b) {
  try {
    muted = !!b;
    if (ctx && master) {
      master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, now(), 0.02);
    }
  } catch {
    // Mute failure must never break the game.
  }
}

/**
 * Continuous engine hum while thrusting.
 * thrust(true) fades the hum in, thrust(false) fades it out.
 * Safe before init() (no-op) and safe to call every frame.
 */
export function thrust(on) {
  try {
    if (!ctx) return;
    if (ctx.state === 'suspended') return;
    buildThrust();
    if (!thrustNodes) return;
    const t = now();
    if (on) {
      glide(thrustNodes.osc.frequency, 68, t, 0.15);
      glide(thrustNodes.noiseFilter.frequency, 700, t, 0.15);
      glide(thrustNodes.out.gain, 0.12, t, 0.12);
    } else {
      glide(thrustNodes.osc.frequency, 52, t, 0.2);
      glide(thrustNodes.noiseFilter.frequency, 480, t, 0.2);
      glide(thrustNodes.out.gain, 0.0001, t, 0.18);
    }
  } catch {
    // Engine failure must never break the game.
  }
}

/** Sonar-like ping: a sine sweep down with a quiet echo. */
export function scan() {
  try {
    if (!ctx || ctx.state === 'suspended') return;
    tone({ freq: 1250, slideTo: 320, dur: 0.9, type: 'sine', gain: 0.22, attack: 0.01 });
    tone({ freq: 1250, slideTo: 320, dur: 0.9, type: 'sine', gain: 0.07, attack: 0.01, delay: 0.38 });
    tone({ freq: 2500, dur: 0.12, type: 'sine', gain: 0.05, attack: 0.005 });
  } catch {
    // Sound failure is never a game failure.
  }
}

/** Crystal chime: a bright two-note pluck (E6 -> B6) with a shimmer harmonic. */
export function pickup() {
  try {
    if (!ctx || ctx.state === 'suspended') return;
    tone({ freq: 1318.51, dur: 0.35, type: 'triangle', gain: 0.25, attack: 0.004 });
    tone({ freq: 1975.53, dur: 0.55, type: 'triangle', gain: 0.22, attack: 0.004, delay: 0.09 });
    tone({ freq: 2637.02, dur: 0.4, type: 'sine', gain: 0.06, attack: 0.004, delay: 0.09 });
  } catch {
    // Sound failure is never a game failure.
  }
}

/** Low hull warning: two short two-tone buzzes (220 Hz <-> 175 Hz square). */
export function alarm() {
  try {
    if (!ctx || ctx.state === 'suspended') return;
    const buzz = (delay, freq) => {
      tone({ freq, dur: 0.16, type: 'square', gain: 0.1, attack: 0.01, delay });
    };
    buzz(0, 220);
    buzz(0.16, 174.61);
    buzz(0.34, 220);
    buzz(0.5, 174.61);
    tone({ freq: 110, dur: 0.7, type: 'sawtooth', gain: 0.05, attack: 0.02 });
  } catch {
    // Sound failure is never a game failure.
  }
}

/** Mission-complete fanfare: a rising major arpeggio, ~2 s. */
export function win() {
  try {
    if (!ctx || ctx.state === 'suspended') return;
    // C major, rising: C5 E5 G5 C6 E6 G6 — original, no borrowed melody.
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((freq, i) => {
      tone({ freq, dur: 0.5, type: 'triangle', gain: 0.2, attack: 0.008, delay: i * 0.16 });
      tone({ freq: freq * 2, dur: 0.35, type: 'sine', gain: 0.04, attack: 0.008, delay: i * 0.16 });
    });
    tone({ freq: 1046.5, dur: 1.1, type: 'triangle', gain: 0.16, attack: 0.01, delay: 0.96 });
    tone({ freq: 1318.51, dur: 1.1, type: 'triangle', gain: 0.14, attack: 0.01, delay: 0.96 });
    tone({ freq: 1567.98, dur: 1.2, type: 'triangle', gain: 0.16, attack: 0.01, delay: 0.96 });
  } catch {
    // Sound failure is never a game failure.
  }
}

/** Somber descending phrase: A4 -> F4 -> D4 -> A3, slow and low. */
export function lose() {
  try {
    if (!ctx || ctx.state === 'suspended') return;
    const notes = [440.0, 349.23, 293.66, 220.0];
    notes.forEach((freq, i) => {
      tone({
        freq,
        dur: 0.7,
        type: 'sine',
        gain: 0.18,
        attack: 0.03,
        delay: i * 0.42,
        vibrato: 4.5,
        vibratoDepth: 5,
      });
    });
    tone({ freq: 110.0, dur: 1.9, type: 'triangle', gain: 0.08, attack: 0.05, delay: 1.26 });
  } catch {
    // Sound failure is never a game failure.
  }
}

export default { init, setMuted, thrust, scan, pickup, alarm, win, lose };

// Named object export for main.js (`import { audio } from "./audio.js"`).
export const audio = { init, setMuted, thrust, scan, pickup, alarm, win, lose };
