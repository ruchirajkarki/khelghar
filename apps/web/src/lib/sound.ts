import type { SoundRecipe } from "@khelghar/themes";

let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function noise(ac: AudioContext) {
  if (!noiseBuffer) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

/** Play a theme sound recipe. Generated on the fly, no audio files. */
export function playSound(recipe: SoundRecipe, volume = 1) {
  const ac = audio();
  if (!ac) return;
  let cursor = ac.currentTime + 0.01;
  const start = cursor;
  for (const n of recipe.notes) {
    const t0 = n.at !== undefined ? start + n.at : cursor;
    const t1 = t0 + n.duration;
    const amp = ac.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, n.gain * volume), t0 + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t1);
    amp.connect(ac.destination);
    if (n.wave === "noise") {
      const src = ac.createBufferSource();
      src.buffer = noise(ac);
      const filter = ac.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1800;
      src.connect(filter).connect(amp);
      src.start(t0);
      src.stop(t1);
    } else {
      const osc = ac.createOscillator();
      osc.type = n.wave;
      osc.frequency.setValueAtTime(n.freq, t0);
      if (n.toFreq) osc.frequency.exponentialRampToValueAtTime(n.toFreq, t1);
      osc.connect(amp);
      osc.start(t0);
      osc.stop(t1 + 0.02);
    }
    cursor = Math.max(cursor, t1);
  }
}
