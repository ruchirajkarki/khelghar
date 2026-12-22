/**
 * A wobblekin's voice, worked out from its body. Air from a reed-like throat
 * goes down a tube as long as the creature and out through a mouth that opens
 * and shuts: the way real animals call, so big ones honk and small ones peep
 * without anyone choosing notes.
 */

export interface VoiceBody {
  mass: number;
  length: number;
  chest: number;
  jelly: number;
  seed: number;
}

const RATE = 22050;

/** Sound samples at 22,050 a second. `mood` bends the call: a squeak, a cheer or a sigh. */
export function makeCall(b: VoiceBody, mood: "call" | "cheer" | "sigh"): Float32Array<ArrayBuffer> {
  let seed = (b.seed * 7919 + 13) >>> 0;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Heavier throats beat slower; soft ones waver.
  const base = 640 / b.mass ** 0.62;
  const waver = 0.012 + b.jelly * 0.045;
  const long = (mood === "sigh" ? 0.62 : mood === "cheer" ? 0.34 : 0.24) * (0.8 + b.length * 0.22);
  const beats = mood === "cheer" ? 3 : 1 + Math.floor(rnd() * 2);
  const n = Math.floor(long * beats * RATE);
  const out = new Float32Array(n);

  // The tube: short sections, each a little wider or narrower than the last.
  const cells = Math.max(9, Math.min(34, Math.round(8 + b.length * 12)));
  const right = new Float64Array(cells + 1);
  const left = new Float64Array(cells + 1);
  const area = new Float64Array(cells + 1);
  let phase = 0;
  let breath = 0;
  let low = 0;
  let last = 0;
  const lean = rnd() * 0.24 - 0.12;
  const rate = 5 + rnd() * 5;
  for (let i = 0; i < n; i++) {
    const beat = Math.floor((i / n) * beats);
    const t = (i / n) * beats - beat;
    // One "mwip": swell, open wide, close.
    const loud = Math.sin(Math.PI * Math.min(1, t * 1.06)) ** 0.7 * (t < 0.94 ? 1 : (1 - t) / 0.06);
    const open = mood === "sigh" ? 0.25 + 0.5 * (1 - t) : Math.sin(Math.PI * t ** 0.7) ** 1.4;
    let bend: number;
    if (mood === "sigh") bend = 1.05 - 0.38 * t;
    else if (mood === "cheer") bend = 0.9 + beat * 0.13 + 0.35 * t;
    else bend = 0.86 + 0.42 * Math.sin(Math.PI * (t * (0.8 + lean) + 0.06)) + beat * 0.12;
    const f = base * bend * (1 + waver * Math.sin((i / RATE) * 6.283 * rate));
    phase += f / RATE;
    if (phase >= 1) {
      phase -= 1;
      phase += (rnd() - 0.5) * 0.02;
    }
    // Vocal folds: ease open, snap shut.
    const p = phase < 0 ? 0 : phase;
    const fold =
      p < 0.42
        ? 0.5 - 0.5 * Math.cos((Math.PI * p) / 0.42)
        : p < 0.6
          ? Math.cos(((p - 0.42) / 0.36) * Math.PI)
          : 0;
    breath += (rnd() * 2 - 1 - breath) * 0.35;
    const air =
      (fold - last) * 2.6 +
      fold * 0.12 +
      breath * (0.03 + 0.1 * fold) * (mood === "sigh" ? 2.2 : 1);
    last = fold;

    if (i % 48 === 0) {
      for (let c = 0; c <= cells; c++) {
        const s = c / cells;
        const throat = 0.55 + b.chest * 0.8 * Math.sin(Math.PI * Math.min(1, s * 1.6));
        const mouth = 0.12 + open * (0.7 + b.chest);
        area[c] = s < 0.55 ? throat : throat + (mouth - throat) * ((s - 0.55) / 0.45);
      }
    }
    // Pressure waves meet at every change of width: some goes on, some comes back.
    let carryR = air * loud + left[0] * 0.72;
    for (let c = 0; c < cells; c++) {
      const k = (area[c] - area[c + 1]) / (area[c] + area[c + 1]);
      const r = right[c];
      const l = left[c + 1];
      const gone = r + k * (r - l);
      left[c] = l + k * (r - l);
      right[c] = carryR;
      carryR = gone * 0.996;
    }
    const lip = carryR;
    left[cells] = -lip * (0.93 - open * 0.25);
    // Only the change gets out into the open air.
    const heard = lip - low;
    low += (lip - low) * 0.32;
    out[i] = heard;
  }
  let peak = 0.001;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) out[i] *= 0.8 / peak;
  return out;
}

export const VOICE_RATE = RATE;
