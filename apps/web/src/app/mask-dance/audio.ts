/**
 * The dhime band, synthesised with the Web Audio API: no recordings, no
 * audio files. A small look-ahead scheduler plays the song's events right
 * on time, and the audio clock is the game's master clock, so taps are
 * judged against what the player actually hears.
 */
import {
  getSong,
  type Lane,
  type Song,
  type SongEvent,
  type SoundKind,
  songEvents,
  stepMs,
} from "@khelghar/mask-dance";

const LOOKAHEAD_S = 0.2;
const TICK_MS = 25;

export class DanceAudio {
  readonly ac: AudioContext;
  private master: GainNode;
  private noise: AudioBuffer;
  private events: SongEvent[] = [];
  private next = 0;
  private song: Song | null = null;
  private startAc = 0;
  private timer: number | null = null;
  private muted = false;

  constructor() {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    this.ac = new AC();
    this.master = this.ac.createGain();
    this.master.gain.value = 0.8;
    const comp = this.ac.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ac.destination);
    this.noise = this.ac.createBuffer(1, this.ac.sampleRate, this.ac.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** Call from a tap or click, so browsers allow sound. */
  unlock() {
    if (this.ac.state === "suspended") void this.ac.resume();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ac.currentTime, 0.02);
  }

  /** Start the song `delayMs` from now (the countdown). */
  start(songId: string, delayMs: number) {
    this.stop();
    this.unlock();
    this.song = getSong(songId);
    this.events = songEvents(this.song);
    this.next = 0;
    this.startAc = this.ac.currentTime + Math.max(0, delayMs) / 1000;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.song = null;
  }

  dispose() {
    this.stop();
    void this.ac.close();
  }

  /** Song ms as the player hears it (output delay taken off). */
  songTime(): number {
    const latency =
      (this.ac as AudioContext & { outputLatency?: number }).outputLatency ??
      this.ac.baseLatency ??
      0;
    return (this.ac.currentTime - latency - this.startAc) * 1000;
  }

  /** A quiet answer to the player's own tap. */
  tapSound(lane: Lane, good: boolean) {
    if (this.muted) return;
    const t = this.ac.currentTime + 0.005;
    if (lane === "drum") {
      this.tone("triangle", good ? 340 : 200, good ? 220 : 150, t, 0.07, 0.22);
    } else {
      this.tone("sine", good ? 3300 : 1900, good ? 3200 : 1800, t, 0.12, 0.06);
      this.noiseHit(t, 0.05, 0.08, "highpass", 6000);
    }
  }

  private schedule() {
    if (!this.song) return;
    const horizon = this.ac.currentTime + LOOKAHEAD_S;
    const barS = (stepMs(this.song) * 16) / 1000;
    while (this.next < this.events.length) {
      const e = this.events[this.next];
      const at = this.startAc + e.time / 1000;
      if (at > horizon) break;
      this.next++;
      if (at < this.ac.currentTime - 0.05) continue;
      this.play(e.sound, Math.max(at, this.ac.currentTime), e.step % 4 === 0, barS);
    }
    if (this.next >= this.events.length) this.stop();
  }

  private play(sound: SoundKind, t: number, onBeat: boolean, barS: number) {
    switch (sound) {
      case "dhimeBass":
        // The big head: a deep thump that drops in pitch, with a skin slap on top.
        this.tone("sine", 118, 52, t, 0.42, onBeat ? 0.95 : 0.8);
        this.tone("triangle", 82, 60, t, 0.18, 0.3);
        this.noiseHit(t, 0.035, 0.32, "lowpass", 1100);
        break;
      case "dhimeSlap":
        // The small head, played with the bare hand.
        this.tone("triangle", 300, 190, t, 0.09, 0.3);
        this.noiseHit(t, 0.06, 0.28, "bandpass", 1700);
        break;
      case "bhusyaOpen":
        // Big cymbals clashed and left to ring.
        this.noiseHit(t, 1.1, 0.34, "highpass", 2600);
        for (const f of [455, 683, 1022, 1477, 2130])
          this.tone("square", f, f * 0.995, t, 0.7, 0.022);
        break;
      case "bhusyaClosed":
        this.noiseHit(t, 0.13, 0.3, "highpass", 3200);
        for (const f of [455, 1022]) this.tone("square", f, f, t, 0.1, 0.02);
        break;
      case "taa":
        // Small hand cymbals: a bright "ting".
        this.tone("sine", 2960, 2950, t, 0.3, onBeat ? 0.1 : 0.06);
        this.tone("sine", 4410, 4400, t, 0.18, 0.04);
        this.noiseHit(t, 0.03, 0.07, "highpass", 7000);
        break;
      case "horn":
        this.horn(t, barS * 0.95);
        break;
    }
  }

  /** A long, low, buzzing pwanga-like horn note. */
  private horn(t: number, length: number) {
    const ac = this.ac;
    const amp = ac.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(0.11, t + 0.18);
    amp.gain.setValueAtTime(0.11, t + length * 0.7);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(380, t);
    filter.frequency.linearRampToValueAtTime(820, t + 0.4);
    filter.connect(amp).connect(this.master);
    for (const detune of [-6, 5]) {
      const osc = ac.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(104, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.25);
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + length + 0.05);
    }
  }

  private tone(
    wave: OscillatorType,
    from: number,
    to: number,
    t: number,
    dur: number,
    gain: number,
  ) {
    const ac = this.ac;
    const osc = ac.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    const amp = ac.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noiseHit(t: number, dur: number, gain: number, type: BiquadFilterType, freq: number) {
    const ac = this.ac;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    const filter = ac.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const amp = ac.createGain();
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + 0.003);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(amp).connect(this.master);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur + 0.02);
  }
}
