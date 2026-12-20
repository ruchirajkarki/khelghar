/**
 * Ludo's sounds, made in the browser with Web Audio (no audio files, made
 * for Khelghar): a bone die rattled in the hand and clacking on a wooden
 * board, wooden tokens tapping along, a whoosh and thud for a capture, a
 * small temple bell for a token reaching home, and a short tune for the win.
 */

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function audio() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // A gentle limiter so stacked clacks never clip.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function noise(ac: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function env(ac: AudioContext, t0: number, peak: number, attack: number, decay: number) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  g.connect(out as GainNode);
  return g;
}

/** A filtered noise burst. */
function burst(
  ac: AudioContext,
  t0: number,
  o: {
    freq: number;
    q?: number;
    type?: BiquadFilterType;
    gain: number;
    decay: number;
    to?: number;
  },
) {
  const src = ac.createBufferSource();
  src.buffer = noise(ac);
  const f = ac.createBiquadFilter();
  f.type = o.type ?? "bandpass";
  f.frequency.setValueAtTime(o.freq, t0);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + o.decay);
  f.Q.value = o.q ?? 1;
  const g = env(ac, t0, o.gain, 0.002, o.decay);
  src.connect(f).connect(g);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + o.decay + 0.05);
}

/** A pitched tone with a quick attack and an exponential tail. */
function tone(
  ac: AudioContext,
  t0: number,
  o: {
    freq: number;
    to?: number;
    wave?: OscillatorType;
    gain: number;
    decay: number;
    attack?: number;
  },
) {
  const osc = ac.createOscillator();
  osc.type = o.wave ?? "sine";
  osc.frequency.setValueAtTime(o.freq, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + o.decay * 0.6);
  const g = env(ac, t0, o.gain, o.attack ?? 0.003, o.decay);
  osc.connect(g);
  osc.start(t0);
  osc.stop(t0 + (o.attack ?? 0.003) + o.decay + 0.05);
}

export interface LudoSounds {
  /** The die shaken in a cupped hand, just before the throw. */
  rattle(volume?: number): void;
  /** One shake of the die in a closed hand. */
  shake(volume?: number): void;
  /** The die strikes the board; strength 0..1. */
  clack(strength: number, volume?: number): void;
  /** A six came up. */
  six(volume?: number): void;
  /** A token taps onto the next square; `i` alternates the pitch a little. */
  step(i: number, volume?: number): void;
  /** A token comes out of the yard. */
  enter(volume?: number): void;
  capture(volume?: number): void;
  home(volume?: number): void;
  /** Your turn to roll. */
  yourTurn(volume?: number): void;
  win(volume?: number): void;
}

export const ludoSounds: LudoSounds = {
  rattle(v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.005;
    // Bone on fingers: a few dry ticks, uneven like a real shake.
    for (const [at, g] of [
      [0, 0.5],
      [0.045, 0.32],
      [0.075, 0.42],
      [0.12, 0.28],
      [0.15, 0.36],
    ] as const) {
      burst(ac, t + at + Math.random() * 0.01, {
        freq: 3200 + Math.random() * 1400,
        q: 4,
        gain: g * 0.55 * v,
        decay: 0.025,
      });
    }
  },

  shake(v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.003;
    // The die knocks around the palm: two or three quick dry ticks.
    const n = 2 + Math.round(Math.random());
    for (let i = 0; i < n; i++) {
      burst(ac, t + i * (0.018 + Math.random() * 0.014), {
        freq: 2600 + Math.random() * 1800,
        q: 5,
        gain: (0.42 - i * 0.1) * v,
        decay: 0.022,
      });
    }
    tone(ac, t, { freq: 240, to: 160, wave: "sine", gain: 0.08 * v, decay: 0.04 });
  },

  clack(strength, v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.003;
    const s = Math.max(0.08, Math.min(1, strength)) * v;
    // The sharp click of bone on lacquered wood...
    burst(ac, t, { freq: 2600 + Math.random() * 600, q: 3.5, gain: 0.9 * s, decay: 0.035 });
    // ...the board's hollow knock...
    tone(ac, t, { freq: 190 + Math.random() * 30, to: 120, gain: 0.55 * s, decay: 0.09 });
    // ...and a short woody ring.
    tone(ac, t, { freq: 820 + Math.random() * 80, wave: "triangle", gain: 0.12 * s, decay: 0.06 });
    // After a strong hit the die skids a little.
    if (strength > 0.5)
      burst(ac, t + 0.03, { freq: 1500, q: 0.8, gain: 0.08 * s, decay: 0.12, to: 700 });
  },

  six(v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.02;
    tone(ac, t, { freq: 1568, wave: "sine", gain: 0.13 * v, decay: 0.35 });
    tone(ac, t + 0.07, { freq: 2093, wave: "sine", gain: 0.1 * v, decay: 0.45 });
  },

  step(i, v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.003;
    const pitch = i % 2 === 0 ? 1 : 1.12;
    // A turned-wood token set down on the board: tok.
    tone(ac, t, {
      freq: 620 * pitch,
      to: 430 * pitch,
      wave: "triangle",
      gain: 0.32 * v,
      decay: 0.07,
    });
    tone(ac, t, { freq: 170 * pitch, to: 110, gain: 0.3 * v, decay: 0.06 });
    burst(ac, t, { freq: 3800, q: 2, gain: 0.12 * v, decay: 0.012 });
  },

  enter(v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.003;
    // Out of the yard: a little rising "pop".
    tone(ac, t, { freq: 330, to: 660, wave: "triangle", gain: 0.25 * v, decay: 0.12 });
    tone(ac, t + 0.06, { freq: 988, wave: "sine", gain: 0.12 * v, decay: 0.2 });
    ludoSounds.step(0, 0.7 * v);
  },

  capture(v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.003;
    // The captured token is knocked off and flies home: whoosh, then a thud.
    burst(ac, t, { freq: 400, to: 2400, q: 1.4, gain: 0.35 * v, decay: 0.32 });
    tone(ac, t, { freq: 880, to: 220, wave: "triangle", gain: 0.12 * v, decay: 0.3 });
    tone(ac, t + 0.36, { freq: 140, to: 70, gain: 0.6 * v, decay: 0.16 });
    burst(ac, t + 0.36, { freq: 900, q: 1, gain: 0.25 * v, decay: 0.05 });
  },

  home(v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.01;
    // A small brass bell: a struck tone with inharmonic partials and a long tail.
    for (const [ratio, g, d] of [
      [1, 0.2, 1.4],
      [2.76, 0.07, 0.8],
      [5.4, 0.04, 0.4],
      [8.93, 0.02, 0.25],
    ] as const) {
      tone(ac, t, { freq: 784 * ratio, gain: g * v, decay: d, attack: 0.002 });
    }
    tone(ac, t + 0.14, { freq: 1175, gain: 0.12 * v, decay: 1.1, attack: 0.002 });
  },

  yourTurn(v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.01;
    // Two soft wooden knocks.
    tone(ac, t, { freq: 520, to: 400, wave: "triangle", gain: 0.16 * v, decay: 0.08 });
    tone(ac, t + 0.12, { freq: 700, to: 540, wave: "triangle", gain: 0.16 * v, decay: 0.1 });
  },

  win(v = 1) {
    const ac = audio();
    if (!ac) return;
    const t = ac.currentTime + 0.02;
    // A rising pentatonic phrase (Sa Re Ga Pa Sa'), ending on a bell.
    const notes = [523, 587, 659, 784, 1047];
    notes.forEach((f, i) => {
      tone(ac, t + i * 0.12, { freq: f, wave: "triangle", gain: 0.2 * v, decay: 0.32 });
      tone(ac, t + i * 0.12, { freq: f * 2, wave: "sine", gain: 0.05 * v, decay: 0.25 });
    });
    const end = t + notes.length * 0.12;
    for (const [ratio, g, d] of [
      [1, 0.22, 1.8],
      [2.76, 0.08, 1],
      [5.4, 0.04, 0.5],
    ] as const) {
      tone(ac, end, { freq: 1047 * ratio, gain: g * v, decay: d, attack: 0.002 });
    }
    tone(ac, end, { freq: 131, wave: "triangle", gain: 0.18 * v, decay: 0.9 });
  },
};
