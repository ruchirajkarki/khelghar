/**
 * What you hear. Recordings and modelled knocks (scripts/art/big-little/sounds.py),
 * all in one file, placed left and right of the eye. The world sounds bigger
 * to someone small: its noises drop in pitch as she shrinks.
 */
import type { Game, GameEvent } from "@khelghar/big-little";
import { SPRITE } from "./sprite";

type Name = keyof typeof SPRITE;
type Air = "harbour" | "gutter" | "wind" | "hearth" | "works" | "organ" | "engine";
const BASE = "/audio/big-little/";

/** Louder or softer than the file, and how many may sound at once. */
const MIX: Partial<Record<Name, [number, number]>> = {
  stone: [0.5, 3],
  wood: [0.55, 3],
  grass: [0.5, 3],
  sand: [0.5, 3],
  cloth: [0.5, 1],
  hoof: [0.7, 3],
  tick: [0.4, 2],
  stomp: [1, 2],
  slam: [1, 1],
  grow: [0.7, 1],
  shrink: [0.65, 1],
};

export class Sounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private air: GainNode | null = null;
  private sheet: AudioBuffer | null = null;
  private loops = new Map<
    Air,
    { gain: GainNode; src: AudioBufferSourceNode | null; asked: boolean }
  >();
  private busy = new Map<Name, number>();
  private last = new Map<Name, number>();
  private on = true;
  private paused = false;
  private gone = false;
  private speakAt = 0;

  /** Browsers only allow sound after a touch or a key. */
  wake() {
    if (this.gone) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      const c = this.ctx;
      this.out = c.createGain();
      this.out.gain.value = this.on ? 0.9 : 0;
      const soft = c.createDynamicsCompressor();
      soft.threshold.value = -13;
      soft.ratio.value = 5;
      this.out.connect(soft).connect(c.destination);
      this.air = c.createGain();
      this.air.connect(this.out);
      void this.fetch("effects").then((b) => {
        this.sheet = b;
      });
    }
    if (!this.paused && this.ctx.state === "suspended") void this.ctx.resume();
  }
  private async fetch(name: string): Promise<AudioBuffer | null> {
    try {
      const r = await fetch(`${BASE}${name}.mp3`);
      if (!r.ok || !this.ctx) return null;
      return await this.ctx.decodeAudioData(await r.arrayBuffer());
    } catch {
      return null;
    }
  }
  setOn(on: boolean) {
    this.on = on;
    if (this.out && this.ctx)
      this.out.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
  }
  setPaused(p: boolean) {
    this.paused = p;
    if (!this.ctx) return;
    void (p ? this.ctx.suspend() : this.ctx.resume());
  }

  play(name: Name, volume = 1, rate = 1, pan = 0) {
    const { ctx, sheet, out } = this;
    if (!ctx || !sheet || !out || !this.on || this.paused) return;
    const [gain, most] = MIX[name] ?? [0.8, 2];
    if ((this.busy.get(name) ?? 0) >= most || volume < 0.02) return;
    const takes = SPRITE[name] as unknown as [number, number][];
    let i = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && i === this.last.get(name)) i = (i + 1) % takes.length;
    this.last.set(name, i);
    const s = ctx.createBufferSource();
    s.buffer = sheet;
    s.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
    const g = ctx.createGain();
    g.gain.value = gain * volume * (0.88 + Math.random() * 0.2);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    s.connect(g).connect(p).connect(out);
    this.busy.set(name, (this.busy.get(name) ?? 0) + 1);
    s.onended = () => this.busy.set(name, (this.busy.get(name) ?? 1) - 1);
    s.start(0, takes[i][0], takes[i][1]);
    // Big moments push the air down for a second.
    if (
      this.air &&
      (name === "stomp" || name === "slam" || name === "bell" || name === "bigquack")
    ) {
      this.air.gain.setTargetAtTime(0.45, ctx.currentTime, 0.03);
      this.air.gain.setTargetAtTime(1, ctx.currentTime + 0.5, 0.4);
    }
  }

  private loop(name: Air, volume: number) {
    const { ctx, air } = this;
    if (!ctx || !air) return;
    let l = this.loops.get(name);
    if (!l) {
      if (volume < 0.01) return;
      l = { gain: ctx.createGain(), src: null, asked: false };
      l.gain.gain.value = 0;
      l.gain.connect(air);
      this.loops.set(name, l);
    }
    if (!l.asked) {
      l.asked = true;
      const mine = l;
      void this.fetch(name).then((b) => {
        if (!b || !this.ctx || this.gone) return;
        const s = this.ctx.createBufferSource();
        s.buffer = b;
        s.loop = true;
        s.connect(mine.gain);
        s.start();
        mine.src = s;
      });
    }
    l.gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.35);
  }

  /** The air of wherever she is. */
  surround(g: Game) {
    const h = g.hero;
    const near = (x: number, z: number, r: number) =>
      Math.max(0, 1 - Math.hypot(h.x - x, h.z - z) / r) ** 1.5;
    const indoors =
      (h.x > -13.7 && h.x < -4.8 && h.z > -9.2 && h.z < -0.8 && h.y < 4.4) ||
      g.space === "duck" ||
      (h.y > 19.5 && h.y < 24.5 && Math.abs(h.x) < 2.3 && h.z < -69.3) ||
      (h.y > 11.9 && h.x > 23.4 && h.z < -56 && h.z > -68);
    const shore = Math.max(0.16, Math.min(1, (h.z + 40) / 80));
    this.loop("harbour", indoors ? 0.06 : g.space === "model" ? 0 : 0.75 * shore);
    this.loop(
      "gutter",
      h.z > 9 && h.z < 11.5 && h.x > -45 && h.x < -13 && g.space === "town"
        ? h.size === 0
          ? 0.9
          : 0.22
        : 0,
    );
    this.loop(
      "wind",
      g.space === "model"
        ? 0.12
        : g.chapter.light === "windy"
          ? 0.55
          : h.y > 8 && !indoors
            ? 0.4
            : g.ride?.spec.id === "gull"
              ? 0.8
              : 0.05,
    );
    this.loop(
      "hearth",
      near(-9.3, -5, 9) * (h.y < 4.4 ? 0.7 : 0) + (g.space === "model" ? 0.3 : 0),
    );
    this.loop("works", near(0, -72, 6) * (h.y > 18 && h.y < 26 ? 0.9 : 0));
    this.loop(
      "organ",
      g.chapter.id === "fair"
        ? 0.62 *
            Math.max(0.06, near(74, 24, 60)) *
            (g.now.id === "train" || g.now.id === "stop" ? 0.4 : 1)
        : 0,
    );
    this.loop("engine", g.n.train !== undefined && g.n.v > 0.02 ? 0.7 : 0);
  }

  silence() {
    for (const k of this.loops.keys()) this.loop(k, 0);
  }

  private under(g: Game): Name {
    const h = g.hero;
    if (h.water) return "wade";
    const tag = h.on?.tag ?? "";
    if (
      /deck|jetty|table|shelf|beam|wagon|engine|crate|barrel|trunk|carousel|roof|peg|plank|books|rail|workbench|modeltable|stall|bench/.test(
        tag,
      )
    )
      return "wood";
    if (tag) return "stone";
    if (h.x < -46 || (h.z > 30 && h.y < 0.5)) return "sand";
    if (h.z < -50) return "grass";
    return "stone";
  }

  /** Turn what happened into sound. `yaw` is which way the eye faces. */
  hear(g: Game, e: GameEvent, yaw: number) {
    const h = g.hero;
    const dx = (e.x ?? h.x) - h.x;
    const dz = (e.z ?? h.z) - h.z;
    const d = Math.hypot(dx, dz);
    const pan =
      d < 0.01
        ? 0
        : ((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d) * Math.min(1, d / (h.h * 3)) * 0.8;
    const far = 1 / (1 + d / (12 + h.h * 6));
    const mine = h.size === 0 ? 1.5 : h.size === 2 ? 0.72 : 1;
    const world = h.size === 0 ? 0.72 : h.size === 2 ? 1.15 : 1;
    const p = (n: Name, v = 1, r = 1) => this.play(n, v * far, r, pan);
    switch (e.type) {
      case "step":
        if (h.size === 2) p("stomp", 0.75);
        else p(this.under(g), h.size === 0 ? 0.4 : 0.8, mine);
        break;
      case "jump":
      case "leap":
        p("cloth", 0.8, mine);
        if (h.size === 2) p("whoosh", 0.7, 0.7);
        break;
      case "land": {
        const k = Math.min(1, e.power as number);
        if (e.heavy) p("slam", h.size === 2 ? 1 : 0.7, h.size === 2 ? 0.85 : 1.25);
        else if (h.size === 2) p("stomp", 0.9);
        else p("land", 0.35 + 0.6 * k, mine);
        break;
      }
      case "size":
        p((e.to as number) > (e.from as number) ? "grow" : "shrink");
        p((e.to as number) > (e.from as number) ? "swell" : "dwindle", 0.8);
        if (e.dart) p("whoosh", 1, 1.4);
        break;
      case "blocked":
        p("nogo");
        p("bounce", 0.7);
        break;
      case "bounce":
        p("bounce", 1, mine);
        break;
      case "climb":
      case "mantle":
        p("cloth", 0.7, mine);
        break;
      case "splash":
        p("splash", h.size === 0 ? 0.5 : 0.9, h.size === 0 ? 1.7 : h.size === 2 ? 0.62 : 1);
        break;
      case "skip":
        p("splash", 0.6, 2);
        break;
      case "bump":
      case "trip":
      case "bowled":
        p("knock", 0.7, 1.2);
        p("tumble", 0.7, mine);
        p("oh", 0.8, mine);
        break;
      case "ouch":
      case "banner":
        p("knock", 1, world);
        p("oh", 0.9, mine);
        break;
      case "button":
        p("button");
        break;
      case "hoop":
        p("hoop");
        break;
      case "key":
        p("key");
        break;
      case "parcel":
        p("paper");
        p("button", 0.7, 0.8);
        break;
      case "caught":
        p("clang", 0.8, 1.2);
        p("button", 0.8);
        break;
      case "drop":
        p("pop", 0.7, world);
        break;
      case "wind":
      case "stampwind":
        if (g.duel?.spec.m === "duck") p("squeak", 0.8, 0.55);
        else if (g.duel?.spec.m === "mimms") p("say_mimms", 0.9, world);
        else p("windup", 1, world);
        break;
      case "lunge":
        p("whoosh", 1, world * 0.9);
        break;
      case "clang":
        p(g.duel?.spec.m === "duck" ? "bigquack" : "clang", 0.9, world);
        break;
      case "stamp":
        p("slam", 0.9, world);
        break;
      case "match":
        p("grow", 0.45, 0.8);
        break;
      case "duelhit":
        p(
          g.duel?.spec.m === "duck" ? "bigquack" : g.duel?.spec.m === "mimms" ? "tumble" : "clang",
          1,
          0.85,
        );
        p("hoop", 0.9);
        break;
      case "glance":
        p("knock", 0.7, 1.4);
        break;
      case "boing":
        p("bounce");
        break;
      case "beaten":
        p("clang", 1, 0.6);
        p("bell", 0.5, 1.5);
        break;
      case "catsee":
        p("meow", 1, world);
        break;
      case "catpounce":
        p("hiss", 1, world);
        break;
      case "catstop":
        p("purr", 1);
        break;
      case "catflee":
        p("hiss", 0.8);
        break;
      case "stir":
        p("say_baker", 0.8, 0.8);
        break;
      case "fail":
        p(
          e.why === "cat"
            ? "purr"
            : e.why === "sea" || e.why === "spill"
              ? "splash"
              : e.why === "hand"
                ? "slam"
                : "tumble",
        );
        p("oh", 1, mine);
        break;
      case "back":
        p("pop", 0.8);
        break;
      case "bellring":
        p("bell", 1);
        break;
      case "growthing":
        p("grow", 0.6, 0.75);
        p(e.boat ? "splash" : "pop", 1, 0.6);
        break;
      case "shrinkthing":
        p("shrink", 0.7);
        break;
      case "flip":
        p("splash", 1, 0.5);
        p("slam", 0.8);
        break;
      case "door":
        p("creak", 1);
        break;
      case "squeak":
        p("bigquack", 1, 0.8);
        break;
      case "horsehome":
      case "music":
        p("hoop", 1, 0.75);
        p("hoof", 0.8);
        break;
      case "handover":
        p("whoosh", 0.6, 0.5);
        break;
      case "handdown":
        p("slam", 1, 0.8);
        break;
      case "strain":
        if (Math.random() < 0.12) p("creak", 0.8, 0.7);
        break;
      case "trainstop":
        p("toot");
        p("clang", 1, 0.6);
        break;
      case "beat":
        if (e.id === "train") p("toot");
        break;
      case "cut": {
        const who = ((e.cut as { who?: string })?.who ?? "").toLowerCase();
        const now = performance.now();
        if (now < this.speakAt) break;
        this.speakAt = now + 600;
        if (who.includes("mimms") || who.includes("straw")) this.play("say_mimms");
        else if (who.includes("bray")) this.play("say_constable");
        else if (who.includes("nan")) this.play("say_nan");
        break;
      }
    }
  }

  dispose() {
    this.gone = true;
    for (const l of this.loops.values()) l.src?.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}
