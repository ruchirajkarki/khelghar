/**
 * The visitor's voice: one utterance per word, plus its reactions. Made by
 * apps/web/scripts/art/first-contact-voice.py.
 */

import { type Glyph, seededRandom } from "@khelghar/first-contact";

const BASE = "/audio/first-contact/";
export type Cue = "right" | "wrong" | "goodbye";
/** The word being spoken now: which sentence, and which word of it. */
export type Speaking = { line: number; word: number } | null;

/** How long each voice takes over each word, before the echo. Printed by the script. */
const WORD_SECONDS = {
  elder: [0.71, 0.63, 0.61, 0.56, 0.68, 0.61, 0.66, 0.68],
  crystal: [0.9, 0.69, 0.7, 1.01, 0.89, 0.71, 0.77, 0.87],
};
export type Voice = keyof typeof WORD_SECONDS;
const WORD_GAP = 0.1;
/** A breath between a sentence and what comes after it. */
const PAUSE = 0.45;
const VOLUME = 0.9;

/** Every visitor speaks in one of two voices, a little higher or lower. */
export function voiceOf(seed: string): { voice: Voice; rate: number } {
  const random = seededRandom(`${seed}:voice`);
  return { rate: 0.92 + 0.16 * random(), voice: random() < 0.5 ? "elder" : "crystal" };
}

let ctx: AudioContext | null = null;
let playing: { gain: GainNode; sources: AudioBufferSourceNode[] } | null = null;
let latest = 0;
let timers: ReturnType<typeof setTimeout>[] = [];
let onSpeaking: ((now: Speaking) => void) | null = null;
const buffers = new Map<string, Promise<AudioBuffer>>();

function load(ac: AudioContext, name: string): Promise<AudioBuffer> {
  let buffer = buffers.get(name);
  if (!buffer) {
    buffer = fetch(`${BASE}${name}.mp3`)
      .then((r) => {
        if (!r.ok) throw new Error(`${name}: ${r.status}`);
        return r.arrayBuffer();
      })
      .then((data) => ac.decodeAudioData(data));
    // A failed download can be tried again next time.
    buffer.catch(() => buffers.delete(name));
    buffers.set(name, buffer);
  }
  return buffer;
}

/** Fade out whatever is playing, so sounds never pile up. */
export function hush() {
  latest++;
  for (const t of timers) clearTimeout(t);
  timers = [];
  onSpeaking?.(null);
  onSpeaking = null;
  if (!playing || !ctx) return;
  const { gain, sources } = playing;
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
  for (const s of sources) s.stop(ctx.currentTime + 0.3);
  playing = null;
}

/** Say some sentences, then play a cue. Call it from a tap or click. */
export async function perform(
  seed: string,
  sentences: readonly (readonly Glyph[])[],
  cue: Cue | undefined,
  speaking: (now: Speaking) => void,
) {
  hush();
  const turn = latest;
  try {
    ctx ??= new AudioContext();
    const ac = ctx;
    const { voice, rate } = voiceOf(seed);
    const plan: { name: string; at: number }[] = [];
    const words: { now: Speaking; at: number }[] = [];
    let at = 0;
    for (const [line, sentence] of sentences.entries()) {
      for (const [word, g] of sentence.entries()) {
        plan.push({ name: `${voice}/word${g}`, at });
        words.push({ now: { line, word }, at });
        at += WORD_SECONDS[voice][g] / rate;
        words.push({ now: null, at });
        at += WORD_GAP;
      }
      at += PAUSE;
    }
    if (cue) plan.push({ name: `${voice}/${cue}`, at });
    const [loaded] = await Promise.all([
      Promise.all(plan.map((p) => load(ac, p.name))),
      ac.state === "running" ? null : ac.resume(),
    ]);
    // Something newer started while this was loading.
    if (turn !== latest) return;
    const gain = ac.createGain();
    gain.gain.value = VOLUME;
    gain.connect(ac.destination);
    const start = ac.currentTime + 0.03;
    const sources = loaded.map((buffer, i) => {
      const source = ac.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      source.connect(gain);
      source.start(start + plan[i].at);
      return source;
    });
    playing = { gain, sources };
    onSpeaking = speaking;
    timers = words.map((w) => setTimeout(() => speaking(w.now), (w.at + 0.03) * 1000));
  } catch (e) {
    // The game works without sound.
    console.warn("First Contact sound failed", e);
  }
}
