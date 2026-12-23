/**
 * The exchange, by ear. Every sound is cut from a recording of a real thing by
 * apps/web/scripts/art/party-line-sounds.py (credits on /credits).
 */

import {
  type Event,
  type LineId,
  type Shift,
  speaking,
  TOWN,
  type VoiceId,
} from "@khelghar/party-line";

const FILES = [
  "plug",
  "unplug",
  "key",
  "lid",
  "click",
  "ring",
  "pickup",
  "hangup",
  "paper",
  "bell",
  "thump",
  "relays",
  "wind",
  "stove",
  "line",
  "voice-low",
  "voice-man",
  "voice-woman",
  "voice-old",
] as const;
type File = (typeof FILES)[number];

export class ExchangeSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<File, AudioBuffer>();
  private beds = new Map<File, GainNode>();
  private voice: { who: LineId; gain: GainNode; source: AudioBufferSourceNode } | null = null;
  private rung = false;
  private on = true;
  private dead = false;

  /** Call from a tap: browsers keep sound off until then. */
  start() {
    if (this.dead) return;
    if (this.ctx) {
      void this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.on ? 1 : 0;
      this.master.connect(ctx.destination);
      void Promise.all(
        FILES.map(async (f) => {
          const r = await fetch(`/audio/party-line/${f}.mp3`);
          if (!r.ok) throw new Error(`${f}: ${r.status}`);
          const buffer = await ctx.decodeAudioData(await r.arrayBuffer());
          if (this.dead) return;
          this.buffers.set(f, buffer);
          if (f === "wind" || f === "stove" || f === "relays" || f === "line") this.bed(f);
        }),
      ).catch((e) => {
        // The game works without sound.
        if (!this.dead) console.warn("Party Line sound failed", e);
      });
    } catch {
      this.ctx = null;
    }
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ctx) this.master?.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05);
  }

  sleep(asleep: boolean) {
    if (!this.ctx || this.ctx.state === "closed") return;
    void (asleep ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  dispose() {
    this.dead = true;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  private bed(f: File) {
    const { ctx, master } = this;
    const buffer = this.buffers.get(f);
    if (!ctx || !master || !buffer) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain).connect(master);
    source.start();
    this.beds.set(f, gain);
  }

  private level(f: File, to: number, over = 0.4) {
    if (this.ctx) this.beds.get(f)?.gain.setTargetAtTime(to, this.ctx.currentTime, over);
  }

  play(f: File, volume = 1, rate = 1, delay = 0) {
    const { ctx, master } = this;
    const buffer = this.buffers.get(f);
    if (!ctx || !master || !buffer || !this.on) return;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(gain).connect(master);
    source.start(ctx.currentTime + delay);
  }

  hear(e: Event) {
    // No two plugs go in quite alike.
    const vary = 0.94 + Math.random() * 0.12;
    if (e.type === "lamp") this.play("lid", 0.9, vary);
    else if (e.type === "plug") this.play("plug", 0.9, vary);
    else if (e.type === "unplug") this.play("unplug", 0.7, vary);
    else if (e.type === "key") this.play("key", 0.9, vary);
    else if (e.type === "blocked") this.play("key", 0.5, 0.7);
    else if (e.type === "click") this.play("click", 0.9);
    else if (e.type === "ring") this.play("ring", 0.32);
    else if (e.type === "pickup") this.play("pickup", 0.5, vary);
    else if (e.type === "done") this.play("hangup", 0.55, vary);
    else if (e.type === "missed") this.play("hangup", 0.8, 0.8);
    else if (e.type === "fact") this.play("paper", 0.8, vary);
    else if (e.type === "noanswer") this.play("click", 0.3, 0.8);
    else if (e.type === "thump") {
      this.play("thump", 1);
      for (let i = 0; i < 6; i++) this.play("unplug", 0.5, 0.8 + i * 0.07, 0.25 + i * 0.09);
    }
  }

  /** `ear` is the cord in your headset, if any. */
  frame(shift: Shift | null, ear: number | null, snow: number, inside: boolean) {
    this.level("wind", 0.16 + snow * 0.5);
    this.level("stove", inside ? 0.13 : 0.05);
    this.level("relays", inside ? 0.12 : 0);
    const pair = shift && ear !== null ? shift.pairs[ear] : null;
    const party = shift?.party ?? null;
    this.level("line", (pair && pair.phase !== "free") || party?.now ? 0.12 : 0, 0.08);
    let who: LineId | null = null;
    if (party) who = party.now?.who ?? null;
    else if (shift && pair && ear !== null && speaking(shift, ear))
      who =
        pair.phase === "asking"
          ? (pair.ring?.call.from ?? null)
          : (pair.lines[pair.i]?.who ?? null);
    // Some people say it with silence.
    if (pair?.phase === "talking" && pair.lines[pair.i]?.text === "...") who = null;
    if (party?.now?.who === "church" && !this.rung) {
      this.rung = true;
      for (let i = 0; i < 4; i++) this.play("bell", 0.55, 1, 1.5 + i * 1.7);
    }
    this.say(who);
  }

  private say(who: LineId | null) {
    const { ctx, master } = this;
    if (!ctx || !master || this.voice?.who === who) return;
    if (this.voice) {
      this.voice.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.035);
      this.voice.source.stop(ctx.currentTime + 0.25);
      this.voice = null;
    }
    if (!who) return;
    const { voice, pitch } = TOWN[who];
    const buffer = this.buffers.get(`voice-${voice satisfies VoiceId}`);
    if (!buffer) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.5, ctx.currentTime, 0.03);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = pitch;
    source.connect(gain).connect(master);
    source.start(0, Math.random() * buffer.duration);
    this.voice = { who, gain, source };
  }
}
