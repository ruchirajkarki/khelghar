/**
 * Sound for the ping: the music track and the effects, all made in the
 * browser with the Web Audio API. Nothing is downloaded unless a track is
 * an audio file (see TRACKS in @khelghar/ping).
 *
 * The AudioContext clock is the game clock: the music is scheduled on it,
 * and taps are timed on it, so the beat you hear and the beat you're judged
 * on are the same.
 */
import type { DrumHit, SynthSong, TrackInfo } from "@khelghar/ping";

export type Sfx = "whoosh" | "perfect" | "good" | "miss" | "cheer" | "tick" | "go";

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export class PingAudio {
  readonly ctx: AudioContext;
  private master: GainNode;
  private music: GainNode;
  private fx: GainNode;
  private noiseBuf: AudioBuffer;
  /** Nodes of the track that is playing, so it can be stopped. */
  private playing: AudioScheduledSourceNode[] = [];
  private files = new Map<string, Promise<AudioBuffer>>();

  constructor() {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC({ latencyHint: "interactive" });
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.music = this.ctx.createGain();
    this.music.gain.value = 0.8;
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

  /** Seconds between the clock and the speaker; taps are judged against what you hear. */
  get latency() {
    return this.ctx.outputLatency || this.ctx.baseLatency || 0;
  }

  async resume() {
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  setMuted(muted: boolean) {
    this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
  }

  /** Load a file track ahead of time (does nothing for synth tracks). */
  preload(track: TrackInfo) {
    if (track.source.kind === "file") void this.file(track.source.url);
  }

  /**
   * Play a track so that the run starts (t = 0, the first beat after the
   * count-in) at the clock time runStart, and fade it out at runEnd.
   */
  async playTrack(track: TrackInfo, runStart: number, runEnd: number) {
    this.stopTrack();
    const beat = 60 / track.bpm;
    const songStart = runStart - track.countIn * beat;
    if (track.source.kind === "file") {
      const buf = await this.file(track.source.url);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      src.connect(g).connect(this.music);
      const at = songStart - track.source.firstBeatSec;
      const now = this.ctx.currentTime;
      src.start(Math.max(now, at), Math.max(0, now - at));
      g.gain.setValueAtTime(1, runEnd);
      g.gain.linearRampToValueAtTime(0, runEnd + 2);
      src.stop(runEnd + 2.1);
      this.playing.push(src);
      return;
    }
    this.playSong(track.source.song, songStart, track.countIn, beat, runEnd);
  }

  stopTrack() {
    const now = this.ctx.currentTime;
    for (const n of this.playing.splice(0)) {
      try {
        n.stop(now + 0.02);
      } catch {
        // already stopped
      }
    }
  }

  sfx(kind: Sfx, at = this.ctx.currentTime) {
    const t = Math.max(at, this.ctx.currentTime);
    switch (kind) {
      case "whoosh":
        return this.noise(t, 0.38, 0.22, "bandpass", 380, 1700, 2, this.fx);
      case "perfect":
        this.tone(t, midiHz(93), 0.35, 0.16, "sine", this.fx);
        return this.tone(t + 0.04, midiHz(100), 0.3, 0.08, "sine", this.fx);
      case "good":
        return this.tone(t, midiHz(88), 0.25, 0.11, "sine", this.fx);
      case "miss":
        return this.tone(t, 220, 0.2, 0.14, "triangle", this.fx, 140);
      case "tick":
        return this.tone(t, 1500, 0.05, 0.12, "square", this.fx);
      case "go":
        this.tone(t, midiHz(86), 0.2, 0.14, "square", this.fx);
        return this.tone(t + 0.08, midiHz(98), 0.3, 0.12, "square", this.fx);
      case "cheer":
        return this.cheer(t);
    }
  }

  close() {
    this.stopTrack();
    void this.ctx.close();
  }

  // ---- the synth band ----

  private playSong(song: SynthSong, start: number, countIn: number, beat: number, runEnd: number) {
    const end = runEnd + beat * 2; // let the last bar ring out
    const totalBeats = Math.ceil((end - start) / beat);
    const out = this.ctx.createGain();
    out.connect(this.music);
    out.gain.setValueAtTime(1, runEnd + beat);
    out.gain.linearRampToValueAtTime(0, end + 0.5);

    // Harmonium drone: Sa and Pa, held.
    for (const step of song.drone) {
      for (const detune of [-6, 6]) {
        const osc = this.ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = midiHz(song.tonic - 12 + step);
        osc.detune.value = detune;
        const f = this.ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 900;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.022, start + 1.2);
        osc.connect(f).connect(g).connect(out);
        osc.start(start);
        osc.stop(end + 0.6);
        this.playing.push(osc);
      }
    }

    // Drums: cymbal on every beat (so the beat is easy to hear), madal pattern in eighths.
    for (let b = 0; b < totalBeats; b++) {
      const t = start + b * beat;
      const downbeat = b % 4 === 0;
      this.cymbal(t, downbeat ? 0.16 : 0.1, out);
      if (b < countIn) this.tone(t, b === countIn - 1 ? 1760 : 1320, 0.06, 0.1, "square", out);
      for (let half = 0; half < 2; half++) {
        const hit = song.drumBar[(b % 4) * 2 + half];
        if (hit) this.drum(hit, t + half * beat * 0.5, out);
      }
    }

    // Melody (bansuri-like flute), from the first beat of the run, looping.
    const melodyStart = start + countIn * beat;
    for (let loop = 0; melodyStart + loop * song.loopBeats * beat < end; loop++) {
      for (const n of song.melody) {
        const t = melodyStart + (loop * song.loopBeats + n.at) * beat;
        if (t >= runEnd + beat * 0.5) continue;
        this.flute(t, midiHz(song.tonic + n.step), n.len * beat, out);
      }
    }
  }

  private flute(t: number, hz: number, dur: number, out: AudioNode) {
    const ac = this.ctx;
    const g = ac.createGain();
    const len = Math.max(0.12, dur * 0.95);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.04);
    g.gain.setValueAtTime(0.11, t + len * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(out);
    // A little slide up into the note, then vibrato, like a bansuri.
    const vib = ac.createOscillator();
    vib.frequency.value = 5.5;
    const vibAmt = ac.createGain();
    vibAmt.gain.setValueAtTime(0, t);
    vibAmt.gain.linearRampToValueAtTime(hz * 0.006, t + Math.min(0.35, len * 0.6));
    vib.connect(vibAmt);
    for (const [type, level] of [
      ["sine", 1],
      ["triangle", 0.35],
    ] as const) {
      const osc = ac.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(hz * 0.965, t);
      osc.frequency.exponentialRampToValueAtTime(hz, t + 0.05);
      vibAmt.connect(osc.frequency);
      const lv = ac.createGain();
      lv.gain.value = level;
      osc.connect(lv).connect(g);
      osc.start(t);
      osc.stop(t + len + 0.05);
      this.playing.push(osc);
    }
    vib.start(t);
    vib.stop(t + len + 0.05);
    this.playing.push(vib);
    // Breath at the start of the note.
    this.noise(t, 0.08, 0.025, "bandpass", hz * 2, hz * 2, 1.5, out);
  }

  private drum(hit: DrumHit, t: number, out: AudioNode) {
    if (hit === "dhin") {
      this.tone(t, 150, 0.28, 0.5, "sine", out, 72);
      this.noise(t, 0.03, 0.08, "lowpass", 900, 900, 1, out);
    } else if (hit === "ge") {
      this.tone(t, 110, 0.35, 0.38, "sine", out, 58);
    } else {
      this.tone(t, 620, 0.07, 0.12, "triangle", out, 520);
      this.noise(t, 0.06, 0.14, "bandpass", 2600, 2200, 2, out);
    }
  }

  private cymbal(t: number, level: number, out: AudioNode) {
    this.noise(t, 0.22, level, "highpass", 6500, 6500, 0.7, out);
    this.tone(t, 2350, 0.18, level * 0.25, "square", out);
    this.tone(t, 3520, 0.14, level * 0.18, "square", out);
  }

  private cheer(t: number) {
    // A crowd: lots of short "voices" of filtered noise with rising pitch, and a whistle.
    for (let i = 0; i < 18; i++) {
      const s = t + Math.random() * 0.7;
      const f = 700 + Math.random() * 900;
      this.noise(s, 0.9 + Math.random() * 0.9, 0.05, "bandpass", f, f * 1.25, 6, this.fx);
    }
    this.tone(t + 0.3, 1800, 0.5, 0.05, "sine", this.fx, 2600);
    this.tone(t + 0.9, 2000, 0.35, 0.04, "sine", this.fx, 2900);
  }

  // ---- building blocks ----

  private tone(
    t: number,
    hz: number,
    dur: number,
    level: number,
    type: OscillatorType,
    out: AudioNode,
    toHz?: number,
  ) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, t);
    if (toHz) osc.frequency.exponentialRampToValueAtTime(toHz, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    if (out !== this.fx) this.playing.push(osc);
  }

  private noise(
    t: number,
    dur: number,
    level: number,
    type: BiquadFilterType,
    fromHz: number,
    toHz: number,
    q: number,
    out: AudioNode,
  ) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(fromHz, t);
    if (toHz !== fromHz) f.frequency.exponentialRampToValueAtTime(toHz, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + Math.min(0.03, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur + 0.02);
    if (out !== this.fx) this.playing.push(src);
  }

  private file(url: string) {
    let p = this.files.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(`Couldn't load ${url}`);
          return r.arrayBuffer();
        })
        .then((b) => this.ctx.decodeAudioData(b));
      this.files.set(url, p);
    }
    return p;
  }
}
