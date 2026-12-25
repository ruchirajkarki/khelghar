/**
 * Everything you hear, cut from recordings of the real things
 * (scripts/art/slipaway/sounds.py). Things near the camera are louder and
 * come from their own side; things in another element are muffled.
 */
import type { AreaId, ItemKind, Night, NightEvent, V3 } from "@khelghar/slipaway";
import { BITS } from "./sound-map";
import type { Stage } from "./stage";

const BASE = "/audio/slipaway/";
const LOOPS = [
  "aquarium",
  "deep",
  "fridge",
  "duct",
  "pumps",
  "rain",
  "harbour",
  "colony",
  "hum",
] as const;
type Loop = (typeof LOOPS)[number];
const AIR: Record<AreaId, Partial<Record<Loop, number>>> = {
  hall: { aquarium: 0.75, fridge: 0.25 },
  kitchen: { fridge: 1, aquarium: 0.12 },
  vents: { duct: 0.9, fridge: 0.2 },
  penguins: { colony: 0.5, aquarium: 0.4, fridge: 0.4 },
  shop: { fridge: 0.4, aquarium: 0.18, harbour: 0.14 },
  plant: { pumps: 1, aquarium: 0.2 },
  tank: { aquarium: 0.6, pumps: 0.12 },
  roof: { rain: 0.8, harbour: 0.9 },
};
const COUNT = new Map<string, number>();
for (const k of Object.keys(BITS)) {
  const n = k.replace(/\d+$/, "");
  COUNT.set(n, (COUNT.get(n) ?? 0) + 1);
}

export class Sounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private air: GainNode | null = null;
  private wet: BiquadFilterNode | null = null;
  private bits: AudioBuffer | null = null;
  private shift = 0;
  private loops = new Map<Loop, GainNode>();
  private on = true;
  private paused = false;
  private gone = false;
  private playing = 0;
  private last = new Map<string, number>();
  private busy = new Map<string, number>();
  private steps = new Map<object, number>();
  private next = { snore: 0, honk: 6, gull: 3, drip: 2, whale: 8, squeak: 0, heart: 0, yawn: 25 };
  private under = false;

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
      this.out.gain.value = this.on ? 1 : 0;
      const soft = c.createDynamicsCompressor();
      soft.threshold.value = -15;
      soft.ratio.value = 5;
      this.wet = c.createBiquadFilter();
      this.wet.type = "lowpass";
      this.wet.frequency.value = 20000;
      this.wet.connect(this.out).connect(soft).connect(c.destination);
      this.air = c.createGain();
      this.air.connect(this.out);
      void this.load(c);
    }
    if (this.ctx.state === "suspended" && !this.paused) void this.ctx.resume().catch(() => {});
  }

  private async load(c: AudioContext) {
    const read = async (name: string) => {
      const r = await fetch(`${BASE}${name}.mp3`);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return c.decodeAudioData(await r.arrayBuffer());
    };
    try {
      const bits = await read("bits");
      // Decoders add their own silence in front; the click says how much.
      const d = bits.getChannelData(0);
      let top = 0;
      for (let i = 0; i < bits.sampleRate * 0.14; i++)
        if (Math.abs(d[i]) > Math.abs(d[top])) top = i;
      this.shift = top / bits.sampleRate - 0.05;
      this.bits = bits;
      for (const name of LOOPS) {
        const buffer = await read(name);
        if (this.gone || !this.air) return;
        const s = c.createBufferSource();
        s.buffer = buffer;
        s.loop = true;
        s.loopStart = 0.06;
        s.loopEnd = buffer.duration - 0.06;
        const g = c.createGain();
        g.gain.value = 0;
        s.connect(g).connect(this.air);
        s.start(0, 0.06);
        this.loops.set(name, g);
      }
    } catch (e) {
      if (!this.gone) console.warn("Slipaway sound failed", e);
    }
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05);
  }

  pause(paused: boolean) {
    this.paused = paused;
    if (!this.ctx) return;
    void (paused ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  dispose() {
    this.gone = true;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  /** One short sound. `at` places it; `duck` hushes the room for a moment. */
  play(
    name: string,
    gain: number,
    o: { rate?: number; at?: V3; stage?: Stage; every?: number; duck?: number } = {},
  ) {
    const { ctx, bits, wet } = this;
    if (!ctx || !bits || !wet || !this.on || ctx.state !== "running" || this.playing > 20) return;
    const now = ctx.currentTime;
    if (o.every && now - (this.busy.get(name) ?? -9) < o.every) return;
    this.busy.set(name, now);
    const n = COUNT.get(name) ?? 0;
    if (!n) return;
    let i = Math.floor(Math.random() * n);
    if (n > 1 && i === this.last.get(name)) i = (i + 1) % n;
    this.last.set(name, i);
    const [from, long] = BITS[`${name}${i}` as keyof typeof BITS];
    let g = gain * (0.85 + Math.random() * 0.3);
    let pan = 0;
    if (o.at && o.stage) {
      const c = o.stage.camera.position;
      const dx = o.at.x - c.x;
      const dz = o.at.z - c.z;
      const d = Math.hypot(dx, o.at.y - c.y, dz);
      g *= Math.min(1, 3 / Math.max(1, d)) ** 1.2;
      const yaw = o.stage.view.yaw;
      pan = Math.max(
        -0.8,
        Math.min(0.8, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(1.5, d)),
      );
    }
    if (g < 0.008) return;
    const s = ctx.createBufferSource();
    s.buffer = bits;
    s.playbackRate.value = (o.rate ?? 1) * (0.94 + Math.random() * 0.12);
    const v = ctx.createGain();
    v.gain.value = g;
    s.connect(v);
    let end: AudioNode = v;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      v.connect(p);
      end = p;
    }
    end.connect(wet);
    this.playing++;
    s.onended = () => {
      this.playing--;
      end.disconnect();
    };
    s.start(0, from + this.shift, long);
    if (o.duck && this.air) {
      this.air.gain.cancelScheduledValues(now);
      this.air.gain.setTargetAtTime(1 - o.duck, now, 0.04);
      this.air.gain.setTargetAtTime(1, now + 0.7, 0.5);
    }
  }

  happen(e: NightEvent, night: Night, stage: Stage) {
    const at = "at" in e ? e.at : undefined;
    const near = { at, stage };
    if (e.kind === "body") {
      const f = Math.min(1, (e.force ?? 0) / 7);
      if (e.what === "leap") this.play("slap", 0.35, { rate: 1.25 });
      else if (e.what === "drop") this.play("pop", 0.5, { rate: 0.8 });
      else if (e.what === "jet") this.play("jet", 0.7, { duck: 0.3 });
      else if (e.what === "fling") this.play("pop", 0.7, { rate: 1.1 });
      else if (e.what === "land") {
        this.play("slap", 0.25 + 0.6 * f, { rate: 1.1 - 0.25 * f });
        if (f > 0.35) this.play("squish", 0.5 * f);
      } else if (e.what === "splash")
        this.play("splash", 0.35 + 0.6 * f, { rate: 1.1 - 0.3 * f, duck: 0.3 });
      else if (e.what === "surface") this.play("splash", 0.4, { rate: 1.25 });
      else if (e.what === "become") this.play("squish", 0.3, { rate: 0.7 });
    } else if (e.kind === "grab") this.play("pop", 0.7);
    else if (e.kind === "release") this.play("pop", 0.35, { rate: 1.3 });
    else if (e.kind === "pop")
      this.play("pop", night.body.depth > 0 ? 0.05 : 0.16, { rate: 1.15, every: 0.045 });
    else if (e.kind === "locked") this.play("lever", 0.4, { rate: 1.5 });
    else if (e.kind === "done") this.finished(e.id);
    else if (e.kind === "take")
      this.play(e.item === "keys" ? "keys" : e.item === "duck" ? "duck" : "pop", 0.55);
    else if (e.kind === "throw") this.play("squish", 0.4, { rate: 1.4 });
    else if (e.kind === "clatter") this.play(FALL[e.item], 0.7, { ...near, duck: 0.35 });
    else if (e.kind === "eat") this.play("squish", 0.5, { ...near, rate: 0.9 });
    else if (e.kind === "coin" || e.kind === "find") this.play("coin", 0.7, { duck: 0.3 });
    else if (e.kind === "friend") {
      this.play("splash", 0.6, { duck: 0.4 });
      this.play("bubble", 0.8);
    } else if (e.kind === "honk") this.play("honk", 1, { ...near, duck: 0.5 });
    else if (e.kind === "pinch") {
      this.play("shell", 1, { rate: 0.8 });
      this.play("slap", 0.5);
    } else if (e.kind === "fan") this.play("tin", 0.9, { duck: 0.4 });
    else if (e.kind === "steam") this.play("steam", 0.6, { ...near, every: 0.8 });
    else if (e.kind === "gull") this.play("gull", 0.9, { ...near, duck: 0.3 });
    else if (e.kind === "sealion") this.play("bark", 0.9, near);
    else if (e.kind === "flood") this.play("gate", 0.7, { duck: 0.4 });
    else if (e.kind === "caught") {
      this.play("squish", 0.8, { rate: 0.8 });
      this.play("splash", 0.5);
    } else if (e.kind === "over") this.play("whale", 0.9, { duck: 0.2 });
    else if (e.kind === "say") {
      const guard = e.who === "guard";
      const rate = guard ? 0.95 : 1.55;
      if (e.what === "hm" || e.what === "huh" || e.what === "high")
        this.play("hm", 0.8, { ...near, rate, duck: 0.5 });
      else if (e.what === "there" || e.what === "wake")
        this.play("oh", 1, { ...near, rate: rate * 1.05, duck: 0.6 });
      else this.play("yes", 0.6, { ...near, rate });
    }
  }

  private finished(id: string) {
    if (id === "winch") {
      this.play("gate", 1, { duck: 0.6 });
      this.play("whale", 0.8);
    } else if (id === "sprinklers") {
      this.play("glass", 0.8);
      this.play("bell", 0.8, { duck: 0.6 });
    } else if (/lever|chain|shutter|hatch/.test(id)) {
      this.play("lever", 0.9, { duck: 0.3 });
      this.play("clank", 0.4, { rate: 0.7 });
    } else if (/grille|drain|skylight|pin/.test(id))
      this.play("clank", 0.8, { rate: 0.8, duck: 0.4 });
    else if (/lock/.test(id)) this.play("keys", 0.7);
    else this.play("lever", 0.6, { rate: 1.3 });
  }

  /** Once a frame: footsteps, breathing machines, the sound of being under. */
  frame(night: Night, stage: Stage, dt: number) {
    const { ctx } = this;
    if (!ctx || dt <= 0) return;
    const air = { ...AIR[night.area] };
    const under = stage.shadedUnder;
    if (under !== this.under) {
      this.under = under;
      this.wet?.frequency.setTargetAtTime(under ? 900 : 20000, ctx.currentTime, 0.12);
    }
    if (under) {
      for (const k of LOOPS) air[k] = (air[k] ?? 0) * 0.25;
      air.deep = 1;
    }
    if (night.area === "shop" && night.sprinkle > 0) air.rain = 0.8;
    if (night.area === "kitchen") {
      const c = night.people.find((p) => p.kind === "cleaner");
      if (c)
        air.hum = Math.min(
          0.9,
          3 / (1 + Math.hypot(c.pos.x - night.body.pos.x, c.pos.z - night.body.pos.z)),
        );
    }
    if (night.area === "plant" && night.flooding && night.flood < 0.3) air.rain = 1;
    if (night.body.pool?.id === "intake") air.deep = 1.3;
    for (const [k, g] of this.loops) g.gain.setTargetAtTime(air[k] ?? 0, ctx.currentTime, 0.4);

    for (const p of night.people) {
      if (p.area !== night.area) continue;
      if (p.speed > 0.2) {
        const s = (this.steps.get(p) ?? 0) + dt * p.speed * 1.42;
        if (Math.floor(s) !== Math.floor(this.steps.get(p) ?? 0))
          this.play("boot", p.kind === "guard" ? 0.65 : 0.3, {
            at: p.pos,
            stage,
            rate: p.kind === "guard" ? 0.95 : 1.25,
          });
        this.steps.set(p, s);
      }
      if (p.mood === "asleep") {
        this.next.snore -= dt;
        if (this.next.snore < 0) {
          this.next.snore = 3.4;
          this.play("snore", 0.8, { at: p.pos, stage });
        }
      } else if (p.kind === "guard") {
        this.next.yawn -= dt;
        if (this.next.yawn < 0 && p.mood === "walk") {
          this.next.yawn = 30 + Math.random() * 30;
          this.play("yawn", 0.7, { at: p.pos, stage });
        }
        if (Math.random() < dt * 0.25 && p.speed > 0.5)
          this.play("keys", 0.12, { at: p.pos, stage });
      }
    }
    for (const f of night.fixtures.values())
      if (f.arm >= 0 && f.def.kind === "twist" && f.turn > 0) {
        this.next.squeak -= dt;
        if (this.next.squeak < 0) {
          this.next.squeak = 0.42;
          this.play("squeak", 0.42, { rate: 0.8 + f.turn * 0.35 });
        }
      }
    if (night.winch > 0.02 && night.gate === 0) {
      this.next.squeak -= dt;
      if (this.next.squeak < 0) {
        this.next.squeak = 0.3;
        this.play("clank", 0.5, { rate: 0.5 });
      }
    }
    this.next.drip -= dt;
    if (this.next.drip < 0) {
      this.next.drip = 1.2 + Math.random() * 3;
      if (night.body.depth > 0) this.play("bubble", 0.22);
      else if (night.body.wet > 0.2) this.play("drip", 0.3, { rate: 1.1 });
    }
    if (night.area === "penguins") {
      this.next.honk -= dt;
      if (this.next.honk < 0) {
        this.next.honk = 6 + Math.random() * 9;
        const p = night.penguins.list[Math.floor(Math.random() * night.penguins.list.length)];
        this.play("honk", 0.25, { at: p.pos, stage, rate: 1.1 });
      }
    }
    if (night.area === "roof") {
      this.next.gull -= dt;
      if (this.next.gull < 0) {
        this.next.gull = 9 + Math.random() * 14;
        this.play("gull", 0.12);
      }
    }
    if (night.area === "tank" || stage.outro > 0) {
      this.next.whale -= dt;
      if (this.next.whale < 0) {
        this.next.whale = 11 + Math.random() * 10;
        this.play("whale", 0.45, { at: night.shark.pos, stage });
      }
      if (night.sealion.mood === "beg" && Math.random() < dt * 0.6)
        this.play("bark", 0.6, { at: night.sealion.pos, stage, every: 1 });
    }
    if (night.area === "vents" && night.crab.speed > 0.3)
      this.play("shell", 0.3, { at: night.crab.pos, stage, every: 0.11, rate: 1.3 });
  }
}

const FALL: Record<ItemKind, string> = {
  keys: "keys",
  fish: "slap",
  shoe: "boot",
  bowl: "glass",
  spoon: "coin",
  duck: "duck",
  jar: "glass",
  coin: "coin",
};
