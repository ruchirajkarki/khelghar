/**
 * A variometer, the beeping box every paraglider carries: quick high beeps
 * when you're going up (faster and higher the stronger the lift), a low
 * buzz in strong sink, quiet otherwise. Generated with Web Audio.
 */
let ctx: AudioContext | null = null;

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

export class Vario {
  private nextAt = 0;

  /** Call often (every frame is fine) with the climb rate in m/s. */
  update(climb: number, on: boolean) {
    if (!on) return;
    const ac = audio();
    if (!ac) return;
    const now = ac.currentTime;
    if (now < this.nextAt) return;
    if (climb > 0.3) {
      const freq = 620 + Math.min(climb, 6) * 110;
      const len = 0.07;
      this.beep(ac, now, freq, len, "sine", 0.06);
      this.nextAt = now + Math.max(0.12, 0.55 - climb * 0.07);
    } else if (climb < -3) {
      this.beep(ac, now, 180, 0.35, "triangle", 0.035);
      this.nextAt = now + 0.9;
    } else {
      this.nextAt = now + 0.1;
    }
  }

  private beep(
    ac: AudioContext,
    t: number,
    freq: number,
    len: number,
    wave: OscillatorType,
    gain: number,
  ) {
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(amp).connect(ac.destination);
    osc.start(t);
    osc.stop(t + len + 0.02);
  }
}
