/**
 * The wheel's low hum and the soft hiss of wet clay under a finger, made
 * with the Web Audio API (no audio files). One-shot sounds use playSound().
 */
export class WheelAudio {
  private ctx: AudioContext | null = null;
  private hum: GainNode | null = null;
  private wet: GainNode | null = null;
  private fire: GainNode | null = null;
  private fireFilter: BiquadFilterNode | null = null;
  private muted = false;

  private ensure() {
    if (this.ctx || typeof window === "undefined") return this.ctx;
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    const out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(ctx.destination);

    // Hum: two low sines, a little out of tune, gently wobbling.
    this.hum = ctx.createGain();
    this.hum.gain.value = 0;
    this.hum.connect(out);
    for (const [freq, g] of [
      [62, 0.5],
      [124.6, 0.18],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = freq;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og).connect(this.hum);
      o.start();
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.9;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.015;
    lfo.connect(lfoGain).connect(this.hum.gain);
    lfo.start();

    // Shared noise for wet clay and fire.
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const makeNoise = () => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.start();
      return src;
    };

    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = "bandpass";
    wetFilter.frequency.value = 900;
    wetFilter.Q.value = 0.8;
    makeNoise().connect(wetFilter).connect(this.wet).connect(out);

    this.fire = ctx.createGain();
    this.fire.gain.value = 0;
    this.fireFilter = ctx.createBiquadFilter();
    this.fireFilter.type = "lowpass";
    this.fireFilter.frequency.value = 500;
    makeNoise().connect(this.fireFilter).connect(this.fire).connect(out);

    this.ctx = ctx;
    return ctx;
  }

  /** Call from a user gesture (a tap), so the browser lets sound play. */
  unlock() {
    const ctx = this.ensure();
    if (ctx?.state === "suspended") void ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m) this.set(0, 0, 0);
  }

  /** wheel 0..1 hum, wet 0..1 finger on clay, fire 0..1 heat (0 = no fire). */
  set(wheel: number, wet: number, fire: number) {
    const ctx = this.ctx;
    if (!ctx || !this.hum || !this.wet || !this.fire || !this.fireFilter) return;
    const t = ctx.currentTime;
    const m = this.muted ? 0 : 1;
    this.hum.gain.setTargetAtTime(0.07 * wheel * m, t, 0.15);
    this.wet.gain.setTargetAtTime(0.05 * wet * m, t, 0.05);
    this.fire.gain.setTargetAtTime((fire > 0 ? 0.04 + fire * 0.1 : 0) * m, t, 0.2);
    this.fireFilter.frequency.setTargetAtTime(300 + fire * 1200, t, 0.2);
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
  }
}
