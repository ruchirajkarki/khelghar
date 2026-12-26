/**
 * Music and effects on one audio context, so one switch mutes both. Tone.js plays the
 * score, Howler.js the short effects made by scripts/art/nova-shift/sounds.py. Both are
 * fetched only after the first tap or key, which is also when browsers allow sound.
 */

import type { Howl } from "howler";
import { CALM, type Mood, Score } from "./score";

const EFFECTS = [
  "step1",
  "step2",
  "step3",
  "step4",
  "wait",
  "land",
  "refuse",
  "up",
  "down",
  "pause",
  "resume",
  "flip",
  "turn",
  "phase",
  "slide",
  "tick",
  "gate",
  "key",
  "door",
  "hit",
  "crack",
  "solve",
  "star",
  "tap",
  "page",
  "lit",
] as const;
export type Effect = (typeof EFFECTS)[number];

export class Sound {
  private started = false;
  private closed = false;
  private on = true;
  private hidden = false;
  private mood: Mood = CALM;
  private readonly howls = new Map<Effect, Howl>();
  private score: Score | null = null;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;

  /** Call from a tap or a key. */
  wake() {
    if (this.closed || !this.on) return;
    if (!this.started) {
      this.started = true;
      void this.load();
    } else this.settle();
  }

  private async load() {
    try {
      const [{ Howl, Howler }, tone] = await Promise.all([import("howler"), import("tone")]);
      if (this.closed) return;
      Howler.autoSuspend = false;
      for (const name of EFFECTS)
        this.howls.set(name, new Howl({ src: [`/audio/nova-shift/${name}.mp3`], volume: 0.7 }));
      const context = Howler.ctx;
      if (!context) return;
      this.context = context;
      tone.setContext(new tone.Context(context));
      this.master = context.createGain();
      this.master.gain.value = 0.55;
      const press = context.createDynamicsCompressor();
      press.threshold.value = -14;
      press.ratio.value = 3;
      this.master.connect(press).connect(context.destination);
      this.score = new Score(tone, this.master);
      this.score.feel(this.mood, 1.5);
      this.settle();
    } catch (error) {
      // The game plays just as well without sound.
      console.warn("Nova Shift has no sound here", error);
    }
  }

  private settle() {
    const { context } = this;
    if (!context) return;
    if (this.on && !this.hidden) void context.resume();
    else void context.suspend();
  }

  setOn(on: boolean) {
    this.on = on;
    this.settle();
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.settle();
  }

  feel(mood: Mood) {
    this.mood = mood;
    this.score?.feel(mood);
  }

  restart() {
    this.score?.restart();
  }

  play(name: Effect, { volume = 1, rate = 1, delay = 0 } = {}) {
    if (!this.on || this.closed) return;
    const howl = this.howls.get(name);
    if (!howl) return;
    const go = () => {
      if (this.closed || !this.on) return;
      const id = howl.play();
      howl.volume(0.7 * volume, id);
      howl.rate(rate, id);
    };
    if (delay) setTimeout(go, delay);
    else go();
  }

  dispose() {
    this.closed = true;
    this.score?.dispose();
    this.score = null;
    for (const howl of this.howls.values()) howl.unload();
    this.howls.clear();
    this.master?.disconnect();
    if (this.context) void this.context.suspend();
  }
}
