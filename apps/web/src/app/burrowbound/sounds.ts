/**
 * What you hear: the engine, the drill in each kind of ground, water, fire,
 * things knocking. Real recordings, cut by scripts/art/burrowbound/sounds.py.
 * Everything has a place, and rock in between dulls it.
 */
import { type Game, type GameEvent, GROUND, len, MAT, type V3 } from "@khelghar/burrowbound";
import type * as THREE from "three";
import { BITS } from "./sound-bits";

export type Bit = keyof typeof BITS;
const LOOPS = [
  "engine",
  "drill",
  "soil",
  "stone",
  "ice",
  "metal",
  "sand",
  "water",
  "lava",
  "cave",
  "wind",
  "rumble",
] as const;
type Loop = (typeof LOOPS)[number];
const ROOT = "/audio/burrowbound/";

/** Which loop each kind of ground makes under the drill, how loud and at what pitch. */
const GRIT: Record<number, [Loop, number, number]> = {
  [MAT.loam]: ["soil", 0.9, 1],
  [MAT.sandstone]: ["stone", 0.75, 1.1],
  [MAT.sand]: ["sand", 0.8, 1],
  [MAT.ice]: ["ice", 0.95, 1],
  [MAT.slate]: ["stone", 1, 0.88],
  [MAT.crystal]: ["ice", 0.9, 1.35],
  [MAT.iron]: ["metal", 0.8, 0.9],
  [MAT.basalt]: ["stone", 1, 0.74],
  [MAT.rubble]: ["soil", 1, 0.8],
  [MAT.cast]: ["soil", 0.6, 1.3],
  [MAT.brick]: ["stone", 0.9, 1.2],
  [MAT.bone]: ["stone", 0.85, 1.4],
  [MAT.turf]: ["soil", 0.8, 1.15],
  [MAT.snow]: ["sand", 0.8, 1.25],
  [MAT.plate]: ["metal", 1, 1.12],
};

interface Play {
  gain?: number;
  rate?: number;
  at?: V3;
  /** How far off it can be heard. */
  far?: number;
  when?: number;
}

export class Sounds {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bed: GainNode | null = null;
  private sheet: AudioBuffer | null = null;
  private readonly loops = new Map<
    Loop,
    { gain: GainNode; src: AudioBufferSourceNode; want: number; rate: number }
  >();
  private on = true;
  private quiet = true;
  private loading = false;
  private ear: V3 = [0, 0, 0];
  private right: V3 = [1, 0, 0];
  private game: Game | null = null;
  private beat = 0;
  private lastOf = new Map<string, number>();
  private voices = 0;

  /** Sound may only start after a touch or a key. */
  wake() {
    this.quiet = false;
    if (!this.ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const c = new AC();
      this.ctx = c;
      const squash = c.createDynamicsCompressor();
      squash.threshold.value = -14;
      squash.ratio.value = 5;
      squash.attack.value = 0.004;
      squash.release.value = 0.2;
      this.master = c.createGain();
      this.master.gain.value = this.on ? 0.85 : 0;
      this.bed = c.createGain();
      this.bed.connect(this.master);
      this.master.connect(squash).connect(c.destination);
      void this.load();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    this.bed?.gain.setTargetAtTime(1, this.ctx.currentTime, 0.2);
  }
  hush() {
    this.quiet = true;
    if (this.ctx) this.bed?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }
  setOn(on: boolean) {
    this.on = on;
    if (this.ctx) this.master?.gain.setTargetAtTime(on ? 0.85 : 0, this.ctx.currentTime, 0.05);
  }

  private async load() {
    const c = this.ctx;
    if (!c || this.loading) return;
    this.loading = true;
    const get = async (n: string) =>
      c.decodeAudioData(await (await fetch(`${ROOT}${n}.mp3`)).arrayBuffer());
    try {
      this.sheet = await get("bits");
      for (const n of LOOPS) {
        const b = await get(n);
        if (!this.ctx || !this.bed) return;
        const src = c.createBufferSource();
        src.buffer = b;
        src.loop = true;
        // The packer pads both ends; stay inside the part that joins up.
        src.loopStart = 0.06;
        src.loopEnd = Math.max(0.5, b.duration - 0.09);
        const gain = c.createGain();
        gain.gain.value = 0;
        src.connect(gain).connect(this.bed);
        src.start(0, 0.06 + Math.random());
        this.loops.set(n, { gain, src, want: 0, rate: 1 });
      }
    } catch {
      // No sound is better than no game.
    }
  }

  play(name: Bit | Bit[], o: Play = {}) {
    const c = this.ctx;
    if (!c || !this.sheet || !this.master || this.quiet || !this.on || c.state !== "running")
      return;
    if (this.voices > 22) return;
    const n = Array.isArray(name) ? name[Math.floor(Math.random() * name.length)] : name;
    const [start, long] = BITS[n];
    let g = o.gain ?? 1;
    let pan = 0;
    let dull = 18000;
    if (o.at) {
      const d: V3 = [o.at[0] - this.ear[0], o.at[1] - this.ear[1], o.at[2] - this.ear[2]];
      const l = len(d);
      const far = o.far ?? 60;
      if (l > far) return;
      g *= (1 - l / far) ** 1.6;
      if (l > 0.5)
        pan = Math.max(
          -0.85,
          Math.min(0.85, (d[0] * this.right[0] + d[1] * this.right[1] + d[2] * this.right[2]) / l),
        );
      // Rock between here and there takes the top off.
      if (this.game && l > 6) {
        let solid = 0;
        for (let i = 1; i < 6; i++)
          if (
            this.game.ground.sample(
              this.ear[0] + (d[0] * i) / 6,
              this.ear[1] + (d[1] * i) / 6,
              this.ear[2] + (d[2] * i) / 6,
            ) > 0
          )
            solid++;
        dull = 9000 / (1 + solid * 1.7);
      }
    }
    if (g < 0.01) return;
    const src = c.createBufferSource();
    src.buffer = this.sheet;
    src.playbackRate.value = (o.rate ?? 1) * (0.94 + Math.random() * 0.12);
    const gain = c.createGain();
    gain.gain.value = g;
    let out: AudioNode = src;
    if (dull < 12000) {
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = dull;
      out.connect(f);
      out = f;
    }
    out.connect(gain);
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      gain.connect(p).connect(this.master);
    } else gain.connect(this.master);
    this.voices++;
    src.onended = () => {
      this.voices--;
    };
    src.start(c.currentTime + (o.when ?? 0), start, long);
  }
  /** At most once every so often. */
  private rare(key: string, gap: number): boolean {
    const t = performance.now();
    if (t - (this.lastOf.get(key) ?? 0) < gap * 1000) return false;
    this.lastOf.set(key, t);
    return true;
  }

  event(ev: GameEvent, g: Game) {
    this.game = g;
    switch (ev.kind) {
      case "knock":
        // Five knocks, not quite even, on a pipe.
        for (const [i, t] of [0, 0.31, 0.6, 0.93, 1.21].entries())
          this.play(["knock0", "knock1", "knock2"], {
            at: nearer(ev.at, this.ear, 70),
            far: 130,
            gain: 1.5 - i * 0.05,
            when: t,
            rate: 0.96,
          });
        break;
      case "bite":
        if (this.rare("bite", 0.25))
          this.play(GROUND[ev.mat].shake > 0.4 ? ["bite0", "bite1"] : ["soft0", "soft1"], {
            gain: 0.8,
          });
        break;
      case "through":
        this.play(["stones0", "stones1"], { gain: 0.75 });
        break;
      case "bump":
        if (this.rare("bump", 0.12))
          this.play(["bump0", "bump1", "bump2"], {
            gain: 0.35 + ev.power * 0.9,
            rate: 1.15 - ev.power * 0.35,
          });
        break;
      case "splash":
        this.play(["splash0", "splash1"], { gain: 0.5 + ev.power * 0.7 });
        break;
      case "vent":
        this.play("vent", { gain: 1 });
        break;
      case "burn":
        if (this.rare("burn", 0.5)) this.play("sizzle", { gain: 0.8 });
        break;
      case "hurt":
        if (ev.why !== "lava" && ev.why !== "surge")
          this.play(["clang0", "clang1"], { gain: 0.8, rate: 0.85 });
        break;
      case "joined":
        this.play("hatch", { gain: 0.9 });
        this.play("find", { gain: 0.6, when: 0.35 });
        break;
      case "got":
        this.play(ev.what === "ember" ? "ember" : "find", {
          gain: ev.what === "ember" ? 0.8 : 0.75,
        });
        break;
      case "lamp":
        if (g.time > 1) this.play("lamp", { gain: 0.7 });
        break;
      case "towed":
        this.play("tow", { gain: 1 });
        break;
      case "break":
        this.play(ev.mat === MAT.iron ? ["clang0", "clang1"] : ["stones0", "stones1", "stones2"], {
          at: ev.at,
          far: 80,
          gain: 1.4,
          rate: 0.85,
        });
        break;
      case "groan":
        this.play("groan", { at: ev.at, far: 110, gain: 1.6 });
        break;
      case "fall":
        this.play("fall", { at: ev.at, far: 140, gain: 1.7 });
        break;
      case "thud":
        this.play(["thud0", "thud1"], { at: ev.at, far: 80, gain: 0.5 + ev.power, rate: 0.9 });
        break;
      case "hiss":
        this.play("hiss", { at: ev.at, far: 60, gain: 1.4 });
        break;
      case "boom":
        this.play("boom", { at: ev.at, far: 170, gain: 1.8 });
        break;
      case "clang":
        this.play(["clang0", "clang1"], { gain: 1, rate: 0.7 });
        break;
      case "roar": {
        const n =
          ev.how === "sniff" || ev.how === "miss"
            ? "sniff"
            : ev.how === "hurt" || ev.how === "buried"
              ? "roar_hurt"
              : ev.how === "wind"
                ? "roar_wind"
                : ev.how === "hunt"
                  ? "roar_hunt"
                  : "roar_wake";
        this.play(n, { at: ev.at, far: 120, gain: 1.8 });
        break;
      }
      case "churn":
        if (this.rare("churn", 0.22))
          this.play(["soft0", "soft1", "stones2"], { at: ev.at, far: 75, gain: 1, rate: 0.7 });
        break;
      case "chomp":
        this.play("chomp", { gain: 1.2 });
        break;
      case "cast":
      case "shove":
        this.play(["squelch0", "squelch1"], {
          at: ev.at,
          far: 45,
          gain: ev.kind === "shove" ? 1.2 : 0.6,
        });
        break;
      case "steam":
        if (this.rare("steam", 0.16))
          this.play(["sizzle", "steam"], { at: ev.at, far: 50, gain: 0.7 });
        break;
      case "hook":
        this.play(ev.hit ? "hookhit" : "hookfire", { gain: 0.9 });
        if (ev.hit) this.play("reel", { gain: 0.7, when: 0.05 });
        break;
      case "unhook":
        this.play("hookhit", { gain: 0.35, rate: 1.3 });
        break;
      case "glob":
        this.play("glob", { gain: 0.6 });
        break;
      case "freeze":
        this.play(["freeze0", "freeze1"], { at: ev.at, far: 60, gain: 1 });
        break;
      case "ping":
        this.play("ping", { gain: 0.8 });
        this.play("ping", { at: ev.to, far: 90, gain: 0.5, when: 0.45, rate: 0.97 });
        break;
      case "leap":
        this.play("bump0", { gain: 0.5, rate: 1.3 });
        break;
      case "drink":
        if (this.rare("drink", 0.25)) this.play(["squelch0", "bubble"], { gain: 0.5 });
        break;
      case "wake":
        this.play("heart", { gain: 1.6 });
        this.play("groan", { gain: 1.2, rate: 0.7 });
        break;
    }
  }

  private set(n: Loop, want: number, rate = 1) {
    const l = this.loops.get(n);
    if (!l || !this.ctx) return;
    if (Math.abs(l.want - want) > 0.008) {
      l.want = want;
      l.gain.gain.setTargetAtTime(want, this.ctx.currentTime, 0.07);
    }
    if (Math.abs(l.rate - rate) > 0.01) {
      l.rate = rate;
      l.src.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.09);
    }
  }

  /** Once a frame. */
  update(g: Game, dt: number, running: boolean, driving: boolean, cam: THREE.PerspectiveCamera) {
    this.game = g;
    const m = cam.matrixWorld.elements;
    this.ear = [m[12], m[13], m[14]];
    this.right = [m[0], m[1], m[2]];
    if (!this.ctx || !this.loops.size) return;
    const { rig } = g;
    const live = running ? 1 : 0.25;
    const r = len(rig.p);
    const out = r > g.ground.radius - 6;
    const pace = len(rig.v);
    const deep = rig.under > 0.5 ? 0.35 : 1;
    if (driving) {
      const load = rig.cutting !== null ? 1 : 0;
      this.set(
        "engine",
        live * deep * (0.17 + 0.1 * Math.min(1, rig.drill / 3) + 0.05 * load),
        (0.78 + rig.drill * 0.075 + pace * 0.012 - load * 0.06) * (rig.fuel > 0 ? 1 : 0.75),
      );
      this.set(
        "drill",
        live * deep * Math.min(0.2, rig.drill * 0.045),
        0.55 + rig.drill * 0.16 - load * 0.1,
      );
      const grit = rig.cutting !== null ? GRIT[rig.cutting] : null;
      const hard = g.input.hard ? 1.25 : 1;
      for (const n of ["soil", "stone", "ice", "metal", "sand"] as const)
        this.set(
          n,
          grit?.[0] === n ? live * deep * 0.5 * grit[1] * rig.bite * hard : 0,
          grit?.[0] === n ? grit[2] * (g.input.hard ? 1.16 : 1) : 1,
        );
    } else
      for (const n of ["engine", "drill", "soil", "stone", "ice", "metal", "sand"] as const)
        this.set(n, n === "engine" ? 0.06 : 0, 0.8);
    this.set(
      "water",
      live * Math.min(0.75, g.flow.rush * 0.55 + rig.under * 0.12),
      rig.under > 0.5 ? 0.6 : 1,
    );
    if (g.flow.hiss > 0.15) this.set("sand", Math.min(0.5, g.flow.hiss * 0.4), 0.9);
    // Lava close by: feel for it now and then.
    this.beat += dt;
    if (this.beat > 0.3) {
      this.beat = 0;
      let hot = 0;
      if (r < g.ground.radius * 0.6 || g.surge.on)
        hot = Math.min(1, g.flow.amount(rig.p, 11, 2) / 60);
      if (g.surge.on)
        hot = Math.max(
          hot,
          0.9 -
            Math.min(
              0.8,
              len([g.surge.p[0] - rig.p[0], g.surge.p[1] - rig.p[1], g.surge.p[2] - rig.p[2]]) / 40,
            ),
        );
      this.set("lava", live * hot * 0.6);
    }
    this.set("cave", live * (out ? 0 : 0.2 * (1 - rig.held * 0.6)));
    this.set("wind", live * (out ? 0.2 : 0), r > 0 && rig.p[1] < 0 ? 0.8 : 1);
    this.set("rumble", live * Math.min(0.8, g.quake * 0.9 + (g.surge.on ? 0.25 : 0)));
    if (this.quiet) return;
    if (
      g.chapter.no >= 6 &&
      r < 60 &&
      g.ground.radius > 200 &&
      this.rare("heartbeat", g.has("maro") ? 1.3 : 2.6)
    )
      this.play("heart", { at: [0, 0, 0], far: 110, gain: 1.1 });
    if (driving && running && rig.hull < 35 && this.rare("warn", 1.6))
      this.play("tick", { gain: 0.5, rate: 0.7 });
  }

  dispose() {
    for (const l of this.loops.values()) {
      try {
        l.src.stop();
      } catch {
        // Never started.
      }
    }
    this.loops.clear();
    void this.ctx?.close();
    this.ctx = null;
  }
}
/** A knock through rock comes from its own direction but never fades quite away. */
function nearer(p: V3, ear: V3, most: number): V3 {
  const d: V3 = [p[0] - ear[0], p[1] - ear[1], p[2] - ear[2]];
  const l = len(d);
  if (l <= most) return p;
  const k = most / l;
  return [ear[0] + d[0] * k, ear[1] + d[1] * k, ear[2] + d[2] * k];
}
