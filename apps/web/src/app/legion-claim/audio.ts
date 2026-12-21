/**
 * Legion Claim audio: CC0 medieval music and sampled sound effects
 * (see /public/audio/legion-claim/CREDITS.md).
 *
 * - Two music loops crossfade on combat intensity: "Raiders March" while you
 *   roam, "Medieval: Battle" when swords are clashing around your legion.
 * - Combat sounds are positional: volume falls off with distance from your
 *   Commander and pans left/right, with a cap on simultaneous voices so a
 *   300-unit brawl stays a roar instead of a wall of noise.
 * - Everything goes through a compressor so stacked hits never clip.
 */

const BASE = "/audio/legion-claim/";

const SAMPLES = {
  music_march: "music_march.mp3",
  music_battle: "music_battle.mp3",
  horn_start: "horn_start.mp3",
  horn_kill: "horn_kill.mp3",
  swing1: "swing1.mp3",
  swing2: "swing2.mp3",
  swing3: "swing3.mp3",
  slash1: "slash1.mp3",
  slash2: "slash2.mp3",
  slash3: "slash3.mp3",
  slash4: "slash4.mp3",
  clash1: "clash1.mp3",
  clash2: "clash2.mp3",
  clash3: "clash3.mp3",
  clash4: "clash4.mp3",
  claim: "claim.mp3",
  ascend: "ascend.mp3",
  ring: "ring.mp3",
  coin1: "coin1.mp3",
  coin2: "coin2.mp3",
  coin3: "coin3.mp3",
  unsheathe: "unsheathe.mp3",
  roar1: "roar1.mp3",
  roar2: "roar2.mp3",
  roar3: "roar3.mp3",
  ui: "ui.mp3",
} as const;

type SampleKey = keyof typeof SAMPLES;

const GROUPS = {
  swing: ["swing1", "swing2", "swing3"],
  slash: ["slash1", "slash2", "slash3", "slash4"],
  clash: ["clash1", "clash2", "clash3", "clash4"],
  coin: ["coin1", "coin2", "coin3"],
  roar: ["roar1", "roar2", "roar3"],
} satisfies Record<string, SampleKey[]>;

/** Beyond this many world px from your Commander a sound is silent. */
const HEAR_RADIUS = 1500;
const MUSIC_VOLUME = 0.32;
const SFX_VOLUME = 0.85;
/** Max simultaneous combat voices. */
const MAX_COMBAT_VOICES = 7;

interface PlayOpts {
  /** World position; omit for UI / non-positional sounds. */
  x?: number;
  y?: number;
  volume?: number;
  /** Playback rate (1 = original pitch). */
  rate?: number;
  /** Random pitch spread, e.g. 0.06 = +/-6%. */
  jitter?: number;
}

class LegionAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private buffers = new Map<SampleKey, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private listenerX = 0;
  private listenerY = 0;
  private combatVoices = 0;
  private lastPlayed = new Map<string, number>();

  private march: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private battle: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private intensity = 0;
  private sfxOn = true;
  private musicOn = true;

  /** Create/resume the context. Call from a user gesture (e.g. the start button). */
  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 10;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.connect(comp);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? MUSIC_VOLUME : 0;
      this.musicBus.connect(this.master);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.sfxOn ? SFX_VOLUME : 0;
      this.sfxBus.connect(this.master);
      this.ctx = ctx;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    void this.load();
  }

  private load(): Promise<void> {
    if (this.loading || !this.ctx) return this.loading ?? Promise.resolve();
    const ctx = this.ctx;
    this.loading = Promise.all(
      (Object.keys(SAMPLES) as SampleKey[]).map(async (key) => {
        try {
          const res = await fetch(BASE + SAMPLES[key]);
          if (!res.ok) return;
          const buf = await ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(key, buf);
        } catch {
          // A missing sample just stays silent
        }
      }),
    ).then(() => {
      // If music was requested before the buffers arrived, start it now
      if (this.wantMusic) this.startMusic();
    });
    return this.loading;
  }

  setSfxEnabled(on: boolean): void {
    this.sfxOn = on;
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(on ? SFX_VOLUME : 0, this.ctx.currentTime, 0.05);
    }
  }

  setMusicEnabled(on: boolean): void {
    this.musicOn = on;
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(on ? MUSIC_VOLUME : 0, this.ctx.currentTime, 0.3);
    }
  }

  /** Where "you" are in the world (your Commander), for positional sound. */
  setListener(x: number, y: number): void {
    this.listenerX = x;
    this.listenerY = y;
  }

  // ---------- music ----------
  private wantMusic = false;

  startMusic(): void {
    this.wantMusic = true;
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus || this.march) return;
    const marchBuf = this.buffers.get("music_march");
    const battleBuf = this.buffers.get("music_battle");
    if (!marchBuf) return;
    const make = (buf: AudioBuffer, vol: number) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      gain.gain.setTargetAtTime(vol, ctx.currentTime, 1.2);
      src.connect(gain).connect(bus);
      src.start();
      return { src, gain };
    };
    this.march = make(marchBuf, 1);
    if (battleBuf) this.battle = make(battleBuf, 0.0001);
    this.intensity = 0;
  }

  stopMusic(fade = 1.2): void {
    this.wantMusic = false;
    const ctx = this.ctx;
    if (!ctx) return;
    for (const track of [this.march, this.battle]) {
      if (!track) continue;
      track.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, fade / 3);
      track.src.stop(ctx.currentTime + fade + 0.1);
    }
    this.march = null;
    this.battle = null;
  }

  /**
   * 0 = calm roaming, 1 = full battle. Smoothed here: rises in ~1 s, falls
   * over ~5 s, so the battle theme doesn't flicker between skirmishes.
   */
  setCombatIntensity(target: number, dt: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.march) return;
    const t = Math.max(0, Math.min(1, target));
    const rate = t > this.intensity ? 1.2 : 0.2;
    this.intensity += (t - this.intensity) * Math.min(1, dt * rate);
    const i = this.intensity;
    // Equal-power crossfade
    this.march.gain.gain.setTargetAtTime(Math.cos((i * Math.PI) / 2), ctx.currentTime, 0.25);
    this.battle?.gain.gain.setTargetAtTime(
      Math.max(0.0001, Math.sin((i * Math.PI) / 2)),
      ctx.currentTime,
      0.25,
    );
  }

  // ---------- sound effects ----------
  play(key: SampleKey | keyof typeof GROUPS, opts: PlayOpts = {}): void {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || !this.sfxOn) return;
    const pick: SampleKey =
      key in GROUPS
        ? GROUPS[key as keyof typeof GROUPS][
            Math.floor(Math.random() * GROUPS[key as keyof typeof GROUPS].length)
          ]
        : (key as SampleKey);
    const buf = this.buffers.get(pick);
    if (!buf) return;

    let volume = opts.volume ?? 1;
    let pan = 0;
    if (opts.x !== undefined && opts.y !== undefined) {
      const dx = opts.x - this.listenerX;
      const dy = opts.y - this.listenerY;
      const d = Math.hypot(dx, dy);
      if (d > HEAR_RADIUS) return;
      const fall = 1 - d / HEAR_RADIUS;
      volume *= fall * fall;
      pan = Math.max(-0.8, Math.min(0.8, dx / 900));
    }
    if (volume < 0.02) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const jitter = opts.jitter ?? 0;
    src.playbackRate.value = (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * jitter);
    const gain = ctx.createGain();
    gain.gain.value = volume;
    if (typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      src.connect(gain).connect(panner).connect(bus);
    } else {
      src.connect(gain).connect(bus);
    }
    src.start();
  }

  /** Combat hits with a voice cap and per-kind rate limit. */
  playCombat(kind: "swing" | "slash" | "clash", x: number, y: number, volume: number): void {
    const now = performance.now();
    const last = this.lastPlayed.get(kind) ?? 0;
    const gap = kind === "clash" ? 90 : 45;
    if (now - last < gap || this.combatVoices >= MAX_COMBAT_VOICES) return;
    this.lastPlayed.set(kind, now);
    this.combatVoices++;
    setTimeout(() => {
      this.combatVoices = Math.max(0, this.combatVoices - 1);
    }, 260);
    this.play(kind, { x, y, volume, jitter: 0.08 });
  }

  /** Rate-limited one-shot (claims, coins...). */
  playThrottled(key: SampleKey | keyof typeof GROUPS, gapMs: number, opts: PlayOpts = {}): void {
    const now = performance.now();
    if (now - (this.lastPlayed.get(key) ?? 0) < gapMs) return;
    this.lastPlayed.set(key, now);
    this.play(key, opts);
  }
}

/** One engine per page; the arena reuses it across matches. */
export const legionAudio = new LegionAudio();
