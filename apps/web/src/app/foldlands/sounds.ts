/**
 * Foldlands sounds: cuts from real recordings of paper, a stamp, a bell and an
 * oar (scripts/art/foldlands-sounds.py; credited in lib/credits.ts). The bending
 * sheet is a loop whose loudness follows how fast the paper moves.
 */

const FILES = {
  bend: 1,
  crease: 3,
  land: 3,
  step: 4,
  open: 1,
  turn: 1,
  pop: 1,
  press: 1,
  bell: 1,
  stamp: 1,
  oar: 1,
  day: 1,
  night: 1,
} as const;
export type SoundName = keyof typeof FILES;

export class Sounds {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private bendGain: GainNode | null = null;
  private air: { day: GainNode; night: GainNode } | null = null;
  private side: 0 | 1 = 0;
  private on = true;
  private closed = false;

  /** Browsers only allow sound after a tap or key: call this from one. */
  wake() {
    if (this.closed || !this.on) return;
    if (!this.context) {
      if (typeof AudioContext === "undefined") return;
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.connect(this.context.destination);
      void this.load();
    }
    if (this.context.state === "suspended" && !document.hidden) void this.context.resume();
  }

  private async load() {
    const { context } = this;
    if (!context) return;
    await Promise.all(
      Object.entries(FILES).flatMap(([name, count]) =>
        Array.from({ length: count }, async (_, i) => {
          const file = count > 1 ? `${name}${i + 1}` : name;
          try {
            const response = await fetch(`/audio/foldlands/${file}.mp3`);
            if (!response.ok) return;
            const buffer = await context.decodeAudioData(await response.arrayBuffer());
            this.buffers.set(file, buffer);
            if (!this.closed) this.startLoops(name);
          } catch {
            // The game plays on without this sound.
          }
        }),
      ),
    );
  }

  private startLoops(name: string) {
    const { context, master } = this;
    if (!context || !master || !["bend", "day", "night"].includes(name)) return;
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(master);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    // Skip the silence mp3 puts at the start and end.
    source.loopStart = 0.03;
    source.loopEnd = buffer.duration - 0.02;
    source.connect(gain);
    source.start(0, 0.03);
    if (name === "bend") this.bendGain = gain;
    else {
      this.air = { ...(this.air ?? { day: gain, night: gain }), [name]: gain };
      this.setSide(this.side);
    }
  }

  setOn(on: boolean) {
    this.on = on;
    // The first tap starts the sound; browsers refuse it before that.
    if (!this.context) return;
    if (on) this.wake();
    else void this.context.suspend();
  }

  setHidden(hidden: boolean) {
    if (!this.context || !this.on) return;
    void (hidden ? this.context.suspend() : this.context.resume());
  }

  play(name: Exclude<SoundName, "bend" | "day" | "night">, volume = 1, rate = 1, delay = 0) {
    const { context, master } = this;
    if (!context || !master || !this.on || context.state !== "running") return;
    const count = FILES[name];
    const file = count > 1 ? `${name}${1 + Math.floor(Math.random() * count)}` : name;
    const buffer = this.buffers.get(file);
    if (!buffer) return;
    const gain = context.createGain();
    gain.gain.value = volume;
    gain.connect(master);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    source.connect(gain);
    source.start(context.currentTime + delay);
  }

  /** How fast the paper is moving, 0 to 1. */
  bend(speed: number) {
    if (!this.bendGain || !this.context) return;
    this.bendGain.gain.setTargetAtTime(
      Math.min(1, speed) ** 0.8 * 0.9,
      this.context.currentTime,
      speed > 0 ? 0.03 : 0.07,
    );
  }

  /** What is outside the window: birds by day, crickets by night. */
  setSide(side: 0 | 1) {
    this.side = side;
    if (!this.air || !this.context) return;
    const now = this.context.currentTime;
    if (this.air.day !== this.air.night) {
      this.air.day.gain.setTargetAtTime(side ? 0 : 0.8, now, 0.8);
      this.air.night.gain.setTargetAtTime(side ? 0.8 : 0, now, 0.8);
    }
  }

  dispose() {
    this.closed = true;
    void this.context?.close();
    this.context = null;
  }
}
