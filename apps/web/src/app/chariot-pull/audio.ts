/**
 * Sound for Chariot Pull, all made in the browser with the Web Audio API:
 * an original festival band loop (low dhime-style drum on every beat so
 * the pull is easy to feel, high drum strokes between, small cymbals, a
 * big cymbal every two bars and a horn tune), plus the effects. No
 * recordings.
 *
 * The AudioContext clock is the game clock: the band is scheduled on it
 * and pulls are timed on it, so the beat you hear is the beat you're
 * judged on.
 */
export type Sfx =
  "pull" | "perfect" | "good" | "miss" | "bell" | "cheer" | "creak" | "arrive" | "tick" | "go";

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Horn tunes, as [beat in the 16-beat phrase, midi note, beats long]. D major pentatonic. */
const HORN: [number, number, number][][] = [
  [
    [0, 62, 1.5],
    [2, 64, 1.5],
    [4, 66, 1],
    [5, 69, 2.5],
    [8, 71, 1.5],
    [10, 69, 1],
    [11, 66, 1],
    [12, 64, 3],
  ],
  [
    [0, 69, 1.5],
    [2, 71, 1],
    [3, 74, 2],
    [6, 71, 1.5],
    [8, 69, 1],
    [9, 66, 1],
    [10, 64, 1.5],
    [12, 62, 3],
  ],
];

export class ChariotAudio {
  readonly ctx: AudioContext;
  private master: GainNode;
  private music: GainNode;
  private fx: GainNode;
  private noiseBuf: AudioBuffer;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBeat = 0;
  private runStart = 0;
  private beatSec = 0.6;
  private countIn = 4;
  private nodes: AudioScheduledSourceNode[] = [];

  constructor() {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC({ latencyHint: "interactive" });
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.music = this.ctx.createGain();
    this.music.gain.value = 0.75;
    this.music.connect(this.master);
    this.fx = this.ctx.createGain();
    this.fx.gain.value = 0.7;
    this.fx.connect(this.master);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  get now() {
    return this.ctx.currentTime;
  }

  /** Seconds between the clock and the speaker; pulls are judged against what you hear. */
  get latency() {
    return this.ctx.outputLatency || this.ctx.baseLatency || 0;
  }

  async resume() {
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  setMuted(muted: boolean) {
    this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
  }

  /** Start the band so that beat 0 (the first pull) falls at clock time runStart. */
  startBand(runStart: number, bpm: number, countIn: number) {
    this.stopBand();
    this.runStart = runStart;
    this.beatSec = 60 / bpm;
    this.countIn = countIn;
    this.nextBeat = -countIn;
    // Schedule a little ahead, all the time (a tab in the background still plays in time).
    this.timer = setInterval(() => this.schedule(), 100);
    this.schedule();
  }

  stopBand(fade = 0.05) {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const now = this.ctx.currentTime;
    for (const n of this.nodes.splice(0)) {
      try {
        n.stop(now + fade);
      } catch {
        // already stopped
      }
    }
  }

  sfx(kind: Sfx, at = this.ctx.currentTime) {
    const t = Math.max(at, this.ctx.currentTime);
    switch (kind) {
      case "pull":
        return this.noise(t, 0.12, 0.18, "lowpass", 500, 260, 1, this.fx);
      case "perfect":
        this.tone(t, midiHz(86), 0.25, 0.09, "sine", this.fx);
        return this.tone(t + 0.04, midiHz(93), 0.25, 0.06, "sine", this.fx);
      case "good":
        return this.tone(t, midiHz(81), 0.2, 0.07, "sine", this.fx);
      case "miss":
        return this.tone(t, 160, 0.18, 0.12, "triangle", this.fx, 110);
      case "bell":
        // A temple-style hand bell, twice.
        for (const d of [0, 0.32]) {
          this.tone(t + d, 1318, 0.9, 0.08, "sine", this.fx);
          this.tone(t + d, 3290, 0.5, 0.025, "sine", this.fx);
        }
        return;
      case "cheer":
        return this.cheer(t);
      case "creak":
        this.tone(t, 70, 0.5, 0.1, "sawtooth", this.fx, 55);
        return this.noise(t, 0.6, 0.06, "bandpass", 300, 180, 4, this.fx);
      case "arrive":
        [62, 66, 69, 74].forEach((m, i) => this.horn(t + i * 0.16, midiHz(m), 0.5, this.fx, 0.09));
        return this.cheer(t + 0.2);
      case "tick":
        return this.tone(t, 1200, 0.05, 0.12, "square", this.fx);
      case "go":
        this.tone(t, midiHz(81), 0.15, 0.12, "square", this.fx);
        return this.tone(t + 0.08, midiHz(88), 0.25, 0.1, "square", this.fx);
    }
  }

  close() {
    this.stopBand();
    void this.ctx.close();
  }

  // ---- the band ----

  private schedule() {
    const horizon = this.ctx.currentTime + 0.6;
    while (this.runStart + this.nextBeat * this.beatSec < horizon) {
      this.beatAt(this.nextBeat, this.runStart + this.nextBeat * this.beatSec);
      this.nextBeat++;
    }
  }

  private beatAt(b: number, t: number) {
    if (t < this.ctx.currentTime - 0.05) return;
    const s = this.beatSec;
    if (b < 0) {
      // Count-in: wood block clicks, then the band comes in on beat 0.
      this.tone(t, b === -1 ? 1500 : 1100, 0.05, 0.14, "square", this.music);
      return;
    }
    const inBar = b % 4;
    // Low drum on every beat: this is the pull.
    this.drum(t, inBar === 0 ? 0.55 : 0.42);
    // Small cymbals on the beat, a lighter one between.
    this.noise(t, 0.07, inBar === 0 ? 0.08 : 0.05, "highpass", 6500, 6500, 1, this.music);
    this.noise(t + s / 2, 0.05, 0.03, "highpass", 7000, 7000, 1, this.music);
    // High drum strokes between the beats, with a roll into the next bar.
    this.slap(t + s / 2, 0.16);
    if (inBar === 3) this.slap(t + s * 0.75, 0.12);
    // A big cymbal every two bars.
    if (b % 8 === 0) this.noise(t, 1.1, 0.05, "bandpass", 3500, 2500, 0.8, this.music);
    // The horn tune, a 16-beat phrase.
    if (b % 16 === 0) {
      const tune = HORN[Math.floor(b / 16) % HORN.length];
      for (const [at, note, len] of tune) {
        this.horn(t + at * s, midiHz(note), len * s * 0.95, this.music, 0.07);
      }
    }
  }

  private drum(t: number, gain: number) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + 0.4);
    this.keep(o);
  }

  private slap(t: number, gain: number) {
    this.tone(t, 300, 0.09, gain, "triangle", this.music, 210);
    this.noise(t, 0.05, gain * 0.5, "bandpass", 1800, 1400, 2, this.music);
  }

  private horn(t: number, hz: number, len: number, out: AudioNode, gain: number) {
    const o = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(hz * 0.97, t);
    o.frequency.linearRampToValueAtTime(hz, t + 0.06);
    lfo.frequency.value = 5.5;
    lfoGain.gain.value = hz * 0.008;
    lfo.connect(lfoGain).connect(o.frequency);
    f.type = "lowpass";
    f.frequency.value = 1400;
    f.Q.value = 2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.05);
    g.gain.setValueAtTime(gain, t + Math.max(0.06, len - 0.1));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    lfo.start(t);
    o.stop(t + len + 0.05);
    lfo.stop(t + len + 0.05);
    this.keep(o);
    this.keep(lfo);
  }

  private cheer(t: number) {
    for (let i = 0; i < 3; i++) {
      this.noise(t + i * 0.12, 1.2, 0.05, "bandpass", 900 + i * 400, 1300 + i * 300, 1.2, this.fx);
    }
  }

  private tone(
    t: number,
    hz: number,
    len: number,
    gain: number,
    type: OscillatorType,
    out: AudioNode,
    toHz?: number,
  ) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz, t);
    if (toHz) o.frequency.exponentialRampToValueAtTime(toHz, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + len + 0.02);
    this.keep(o);
  }

  private noise(
    t: number,
    len: number,
    gain: number,
    type: BiquadFilterType,
    from: number,
    to: number,
    q: number,
    out: AudioNode,
  ) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + len + 0.02);
    this.keep(src);
  }

  private keep(n: AudioScheduledSourceNode) {
    this.nodes.push(n);
    n.onended = () => {
      const i = this.nodes.indexOf(n);
      if (i >= 0) this.nodes.splice(i, 1);
    };
  }
}
