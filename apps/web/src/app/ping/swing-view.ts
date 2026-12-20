/**
 * PixiJS drawing for the ping: a tall bamboo swing at Dashain, with kites,
 * hills, marigolds and the rider. It knows nothing about the rules. The
 * game gives it a function that returns what to show each frame, and it
 * draws from that. Colours follow the current theme.
 */

import { heightCm, MAX_DEG, ROPE_M } from "@khelghar/ping";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, type Texture } from "pixi.js";
import { loadArtAnims } from "@/lib/art/images";

export interface FrameState {
  /** ms into the run (negative during the count-in), or null when idle. */
  t: number | null;
  /** ms per beat. */
  interval: number;
  /** Swing amplitude in degrees. */
  deg: number;
  /** Highest point this run, cm. */
  peakCm: number;
  /** Your best ever (solo), cm, or 0. */
  bestCm: number;
  /** Other racers' highest points so far. */
  others: { name: string; cm: number }[];
}

interface Palette {
  skyTop: number;
  skyBottom: number;
  sun: number;
  stars: boolean;
  peaks: number;
  snow: number;
  hillFar: number;
  hillNear: number;
  ground: number;
  groundLine: number;
  bamboo: number;
  bambooDark: number;
  node: number;
  rope: number;
  seat: number;
  kites: number[];
  marigold: [number, number];
  text: number;
}

const DAY: Palette = {
  skyTop: 0x6fa6d8,
  skyBottom: 0xf5d9a8,
  sun: 0xfff1c4,
  stars: false,
  peaks: 0x8d9db3,
  snow: 0xf4f6fa,
  hillFar: 0x6d8a4a,
  hillNear: 0x4c7230,
  ground: 0x8b6b3e,
  groundLine: 0x6e532e,
  bamboo: 0xcaa75e,
  bambooDark: 0x9c7d3c,
  node: 0x7d6128,
  rope: 0x5e4122,
  seat: 0x5a3a1e,
  kites: [0xd8332a, 0xf2b705, 0x2a7fd8, 0x2f9e5a, 0xe86fa8],
  marigold: [0xf39c12, 0xf7c600],
  text: 0xffffff,
};

const PALETTES: Record<string, Palette> = {
  "temple-stone": DAY,
  modern: {
    ...DAY,
    skyTop: 0x4aa8f0,
    skyBottom: 0xd7efff,
    sun: 0xffffff,
    peaks: 0x9fb2c8,
    hillFar: 0x7cc46a,
    hillNear: 0x4fa84a,
    ground: 0xa58a5f,
    groundLine: 0x8c7148,
  },
  dhaka: {
    ...DAY,
    skyTop: 0x88bfe0,
    skyBottom: 0xfbe0c0,
    kites: [0xb3202a, 0x1e1e1e, 0xf2b705, 0xb3202a, 0x2a7fd8],
  },
  "himalayan-snow": {
    ...DAY,
    skyTop: 0x9fbedd,
    skyBottom: 0xeef3f9,
    sun: 0xffffff,
    peaks: 0xb6c4d6,
    hillFar: 0x9fb39a,
    hillNear: 0x7f9a78,
    ground: 0xdfe6ec,
    groundLine: 0xc3ced8,
  },
  night: {
    ...DAY,
    skyTop: 0x0a1030,
    skyBottom: 0x33285a,
    sun: 0xf3eccd,
    stars: true,
    peaks: 0x3a4566,
    snow: 0xb9c3dc,
    hillFar: 0x1e2d3e,
    hillNear: 0x15212e,
    ground: 0x2a2219,
    groundLine: 0x1d1711,
    bamboo: 0x9c8550,
    bambooDark: 0x6e5c34,
    kites: [0xff6b5e, 0xffd25e, 0x6fb6ff, 0x7ee0a0, 0xff9bd0],
  },
};

const lerpColor = (a: number, b: number, k: number) => {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const mix = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k);
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export class SwingView {
  private app = new Application();
  private back = new Graphics();
  private kites = new Graphics();
  private frame = new Graphics();
  private swing = new Container();
  private swingArt = new Graphics();
  /** Rider pictures (lib/art/images.ts): hanging, swinging back, swinging forward. */
  private riderTex: Texture[] | null = null;
  private rider = new Sprite();
  private garland = new Graphics();
  private scale = new Graphics();
  private beatRing = new Graphics();
  private labels = new Container();
  private popups = new Container();
  private ready = false;
  private destroyed = false;
  private shownDeg = 8;
  private idleClock = 0;
  private geo = { w: 0, h: 0, px: 0, py: 0, rope: 0, ground: 0 };
  private pal: Palette = DAY;

  constructor(
    private theme: Theme,
    private getFrame: () => FrameState,
  ) {}

  async mount(el: HTMLElement) {
    await this.app.init({
      resizeTo: el,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });
    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }
    el.appendChild(this.app.canvas);
    this.app.canvas.style.touchAction = "manipulation";
    this.rider.anchor.set(0.42, 0.88);
    this.rider.visible = false;
    this.swing.addChild(this.swingArt, this.rider);
    this.app.stage.addChild(
      this.back,
      this.kites,
      this.frame,
      this.scale,
      this.labels,
      this.garland,
      this.swing,
      this.beatRing,
      this.popups,
    );
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
    void loadArtAnims("ping", ["child"] as const).then((a) => {
      if (this.destroyed || !a.child || a.child.length < 3) return;
      this.riderTex = a.child;
      this.drawSwingArt();
    });
    this.ready = true;
    this.layout();
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    if (this.ready) this.layout();
  }

  /** Show "Perfect!", "Good" or "Miss" by the rider. */
  flash(kind: "perfect" | "good" | "offbeat" | "skipped") {
    if (!this.ready) return;
    const label =
      kind === "perfect"
        ? "Perfect!"
        : kind === "good"
          ? "Good"
          : kind === "offbeat"
            ? "Off beat"
            : "Missed";
    const color = kind === "perfect" ? 0xffd34d : kind === "good" ? 0xb7f07a : 0xff8a7a;
    const t = new Text({
      text: label,
      style: {
        fontFamily: this.theme.fonts.heading,
        fontSize: Math.max(16, this.geo.h * 0.05),
        fontWeight: "700",
        fill: color,
        stroke: { color: 0x000000, width: 4 },
      },
    });
    t.anchor.set(0.5);
    t.position.set(this.geo.w * 0.5, this.geo.h * 0.1);
    (t as Text & { age?: number }).age = 0;
    this.popups.removeChildren().forEach((c) => c.destroy());
    this.popups.addChild(t);
  }

  // ---- layout and static art ----

  private layout() {
    const { width: w, height: h } = this.app.screen;
    const rope = Math.min(h * 0.4, w * 0.4);
    this.geo = { w, h, px: w * 0.48, py: h * 0.36, rope, ground: h * 0.86 };
    this.pal = PALETTES[this.theme.id] ?? DAY;
    this.drawBack();
    this.drawFrame();
    this.drawSwingArt();
    this.drawGarland();
  }

  private drawBack() {
    const { w, h, ground } = this.geo;
    const p = this.pal;
    const g = this.back.clear();
    const bands = 32;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (i * ground) / bands, w, ground / bands + 1).fill(
        lerpColor(p.skyTop, p.skyBottom, i / (bands - 1)),
      );
    }
    const r = rng(7);
    if (p.stars) {
      for (let i = 0; i < 70; i++)
        g.circle(r() * w, r() * h * 0.5, r() * 1.4 + 0.4).fill({
          color: 0xffffff,
          alpha: 0.5 + r() * 0.5,
        });
    }
    // Sun (or moon).
    g.circle(w * 0.83, h * 0.16, h * 0.055).fill({ color: p.sun, alpha: 0.35 });
    g.circle(w * 0.83, h * 0.16, h * 0.04).fill(p.sun);
    // Snow peaks.
    const base = h * 0.62;
    const peaks: number[] = [0, base];
    const tops: [number, number][] = [];
    for (let x = 0; x <= w + 60; x += 60 + r() * 60) {
      const y = h * (0.3 + r() * 0.16);
      peaks.push(x, y, x + 30 + r() * 20, base - (base - y) * 0.45);
      tops.push([x, y]);
    }
    peaks.push(w, base);
    g.poly(peaks).fill(p.peaks);
    for (const [x, y] of tops) {
      const d = (base - y) * 0.22;
      g.poly([
        x,
        y,
        x + d * 0.8,
        y + d,
        x + d * 0.3,
        y + d * 0.8,
        x - d * 0.2,
        y + d * 1.05,
        x - d * 0.8,
        y + d,
      ]).fill(p.snow);
      // Shadowed east face of each peak.
      g.poly([x, y, x + 30 + d * 0.5, base - (base - y) * 0.45, x + d * 0.4, base]).fill({
        color: 0x000000,
        alpha: 0.08,
      });
    }
    // Haze in the valley, so the hills stand in front of the mountains.
    for (let i = 0; i < 8; i++) {
      const y = base - (h * 0.12 * (8 - i)) / 8;
      g.rect(0, y, w, base - y).fill({ color: p.skyBottom, alpha: 0.05 });
    }
    // Hills.
    const hill = (y0: number, amp: number, color: number, seed: number) => {
      const rr = rng(seed);
      const pts: number[] = [0, ground];
      const phase = rr() * 6;
      for (let x = 0; x <= w; x += 8) {
        pts.push(
          x,
          y0 -
            amp *
              (0.6 * Math.sin(x / (w * 0.18) + phase) + 0.4 * Math.sin(x / (w * 0.07) + phase * 2)),
        );
      }
      pts.push(w, ground);
      g.poly(pts).fill(color);
    };
    hill(h * 0.66, h * 0.05, p.hillFar, 3);
    hill(h * 0.76, h * 0.04, p.hillNear, 11);
    // Ground with grass tufts and marigold patches.
    g.rect(0, ground, w, h - ground).fill(p.ground);
    g.rect(0, ground, w, 3).fill(p.groundLine);
    for (let i = 0; i < 6; i++) {
      g.rect(0, ground + 3 + i * 3, w, 3).fill({ color: 0x000000, alpha: 0.05 - i * 0.008 });
    }
    for (let i = 0; i < 60; i++) {
      const x = r() * w;
      const y = ground + 6 + r() * (h - ground - 8);
      const t = 3 + r() * 4;
      g.moveTo(x - 2, y)
        .lineTo(x - 3, y - t)
        .moveTo(x, y)
        .lineTo(x, y - t * 1.2)
        .moveTo(x + 2, y)
        .lineTo(x + 3, y - t);
    }
    g.stroke({ width: 1.2, color: p.hillNear, alpha: 0.55 });
    for (let i = 0; i < 26; i++) {
      const x = r() * w;
      const y = ground + 8 + r() * (h - ground - 14);
      const s = 3 + r() * 3;
      g.circle(x, y, s).fill(p.marigold[i % 2]);
      g.circle(x, y, s * 0.4).fill(0xb85c00);
    }
  }

  /** Bamboo poles: two pairs tied at the top. */
  private drawFrame() {
    const { px, py, rope, ground } = this.geo;
    const p = this.pal;
    const g = this.frame.clear();
    const topY = py - rope * 0.08;
    const pole = (x0: number, color: number, width: number) => {
      const y0 = ground + 4;
      const len = Math.hypot(px - x0, topY - y0);
      // Unit vectors along and across the pole.
      const ux = (px - x0) / len,
        uy = (topY - y0) / len;
      const nx = -uy,
        ny = ux;
      g.moveTo(x0, y0).lineTo(px, topY).stroke({ width, color, cap: "round" });
      // Shade on one side, a shine on the other: a round cane.
      const side = x0 < px ? 1 : -1;
      g.moveTo(x0 + nx * width * 0.28 * side, y0 + ny * width * 0.28 * side)
        .lineTo(px + nx * width * 0.28 * side, topY + ny * width * 0.28 * side)
        .stroke({
          width: width * 0.35,
          color: lerpColor(color, 0x000000, 0.3),
          alpha: 0.6,
          cap: "round",
        });
      g.moveTo(x0 - nx * width * 0.22 * side, y0 - ny * width * 0.22 * side)
        .lineTo(px - nx * width * 0.22 * side, topY - ny * width * 0.22 * side)
        .stroke({
          width: width * 0.18,
          color: lerpColor(color, 0xffffff, 0.35),
          alpha: 0.55,
          cap: "round",
        });
      // Bamboo nodes: a ring across the cane every so often.
      for (let k = 1; k < 9; k++) {
        const t = k / 9;
        const x = x0 + (px - x0) * t;
        const y = y0 + (topY - y0) * t;
        g.moveTo(x - nx * width * 0.6, y - ny * width * 0.6)
          .lineTo(x + nx * width * 0.6, y + ny * width * 0.6)
          .stroke({ width: Math.max(1.5, width * 0.28), color: p.node, cap: "round" });
        g.moveTo(x - nx * width * 0.5 + ux * width * 0.25, y - ny * width * 0.5 + uy * width * 0.25)
          .lineTo(
            x + nx * width * 0.5 + ux * width * 0.25,
            y + ny * width * 0.5 + uy * width * 0.25,
          )
          .stroke({
            width: Math.max(1, width * 0.1),
            color: lerpColor(color, 0xffffff, 0.3),
            alpha: 0.6,
          });
      }
      // A foot of trodden earth where it stands.
      g.ellipse(x0, y0 + 1, width * 1.4, width * 0.4).fill({ color: p.groundLine, alpha: 0.8 });
    };
    const spread = rope * 1.25;
    pole(px - spread * 0.8, p.bambooDark, Math.max(5, rope * 0.035));
    pole(px + spread * 0.8, p.bambooDark, Math.max(5, rope * 0.035));
    pole(px - spread, p.bamboo, Math.max(6, rope * 0.045));
    pole(px + spread, p.bamboo, Math.max(6, rope * 0.045));
    // Lashing at the top.
    g.circle(px, topY, rope * 0.05).fill(p.rope);
    g.rect(px - rope * 0.18, py - rope * 0.03, rope * 0.36, rope * 0.05).fill(p.bambooDark);
  }

  /** Rope, seat and rider, drawn hanging straight down from (0, 0). */
  private drawSwingArt() {
    const { rope, px, py } = this.geo;
    const p = this.pal;
    const g = this.swingArt.clear();
    this.swing.position.set(px, py);
    const s = rope / 10; // one unit
    g.moveTo(0, 0)
      .lineTo(0, rope)
      .stroke({ width: Math.max(2, s * 0.25), color: p.rope });
    if (this.riderTex) {
      // The rider picture brings its own seat; it is posed in tick().
      this.rider.visible = true;
      this.rider.texture = this.riderTex[0];
      this.rider.scale.set((s * 7) / this.riderTex[0].height);
      this.rider.position.set(0, rope + s * 0.35);
      return;
    }
    // Seat plank.
    g.roundRect(-s * 1.3, rope - s * 0.1, s * 2.6, s * 0.45, s * 0.15).fill(p.seat);
    // Rider: legs forward, body upright, hands on the rope.
    const kurta = this.theme.ui.accent;
    const skin = 0xc58c5c;
    g.roundRect(-s * 0.2, rope - s * 0.55, s * 2.3, s * 0.55, s * 0.25).fill(0x3a3a5a); // thighs
    g.roundRect(s * 1.8, rope - s * 0.4, s * 0.5, s * 1.6, s * 0.22).fill(0x3a3a5a); // shins
    g.roundRect(s * 1.75, rope + s * 1.05, s * 0.85, s * 0.35, s * 0.15).fill(0x2a1a10); // feet
    g.roundRect(-s * 0.75, rope - s * 3.1, s * 1.3, s * 2.75, s * 0.5).fill(kurta); // body
    g.circle(-s * 0.05, rope - s * 3.75, s * 0.7).fill(skin); // head
    g.ellipse(-s * 0.25, rope - s * 4.05, s * 0.72, s * 0.45).fill(0x1b1410); // hair
    g.circle(s * 0.35, rope - s * 3.7, s * 0.08).fill(0x1b1410); // eye
    g.moveTo(-s * 0.1, rope - s * 2.7)
      .lineTo(0, rope - s * 2.0)
      .stroke({ width: s * 0.4, color: kurta, cap: "round" }); // arm
    g.circle(0, rope - s * 2.0, s * 0.22).fill(skin); // hand on rope
    // A tika on the forehead, for Dashain.
    g.circle(s * 0.45, rope - s * 3.95, s * 0.1).fill(0xd0182a);
  }

  /** Marigold garland strung between the front poles, and strands hanging from the top. */
  private drawGarland() {
    const { px, py, rope, ground } = this.geo;
    const p = this.pal;
    const g = this.garland.clear();
    const topY = py - rope * 0.08;
    const spread = rope * 1.25;
    // Where the front poles are at 55% of their height.
    const k = 0.55;
    const y = ground + 4 + (topY - ground - 4) * k;
    const x0 = px - spread + spread * k;
    const x1 = px + spread - spread * k;
    const beads = 22;
    for (let i = 0; i <= beads; i++) {
      const u = i / beads;
      g.circle(x0 + (x1 - x0) * u, y + Math.sin(u * Math.PI) * rope * 0.16, rope * 0.026).fill(
        p.marigold[i % 2],
      );
    }
    for (const dx of [-0.12, 0.12]) {
      for (let i = 0; i < 6; i++) {
        g.circle(px + dx * rope, py + rope * 0.02 + i * rope * 0.05, rope * 0.022).fill(
          p.marigold[(i + 1) % 2],
        );
      }
    }
  }

  // ---- every frame ----

  private tick(dtMs: number) {
    if (!this.ready) return;
    const f = this.getFrame();
    const { w, h, py, rope, ground } = this.geo;
    this.idleClock += dtMs;

    // Swing: ease the amplitude, then follow the beat.
    this.shownDeg += (f.deg - this.shownDeg) * Math.min(1, dtMs / 120);
    const t = f.t ?? this.idleClock;
    const angle = this.shownDeg * Math.cos((Math.PI * t) / f.interval);
    this.swing.rotation = (-angle * Math.PI) / 180;
    if (this.riderTex) {
      // Legs tucked on the way back, stretched out going forward.
      const swingVel = -Math.sin((Math.PI * t) / f.interval) * this.shownDeg;
      const k =
        this.shownDeg < 4
          ? 0
          : swingVel > this.shownDeg * 0.25
            ? 2
            : swingVel < -this.shownDeg * 0.25
              ? 1
              : 0;
      this.rider.texture = this.riderTex[k];
    }

    // Kites drift in the sky.
    const kg = this.kites.clear();
    const now = this.idleClock / 1000;
    this.pal.kites.forEach((color, i) => {
      const r = rng(100 + i);
      const kx = (w * (0.08 + 0.2 * i + 0.04 * Math.sin(now * 0.3 + i))) % w;
      const ky = h * (0.1 + r() * 0.22) + Math.sin(now * 0.8 + i * 2) * h * 0.015;
      const ks = h * (0.025 + r() * 0.015);
      const tilt = Math.sin(now * 0.6 + i) * 0.25;
      const pt = (dx: number, dy: number) => [
        kx + dx * Math.cos(tilt) - dy * Math.sin(tilt),
        ky + dx * Math.sin(tilt) + dy * Math.cos(tilt),
      ];
      kg.poly([...pt(0, -ks), ...pt(ks * 0.75, 0), ...pt(0, ks), ...pt(-ks * 0.75, 0)]).fill(color);
      kg.moveTo(...(pt(0, -ks) as [number, number]))
        .lineTo(...(pt(0, ks) as [number, number]))
        .stroke({ width: 1, color: 0x000000, alpha: 0.25 });
      const [bx, by] = pt(0, ks);
      kg.moveTo(bx, by)
        .quadraticCurveTo(bx + Math.sin(now * 2 + i) * ks, by + ks, bx, by + ks * 2)
        .stroke({ width: 1.5, color, alpha: 0.8 });
      kg.moveTo(kx, ky)
        .lineTo(kx + w * 0.15, ground)
        .stroke({ width: 0.6, color: 0xffffff, alpha: 0.25 });
    });

    // Height scale on the right: 0 to 12 m, with markers.
    const bottom = py + rope;
    const yAt = (cm: number) => bottom - (cm / 100) * (rope / ROPE_M);
    const sx = w - Math.max(56, w * 0.07);
    const sg = this.scale.clear();
    const top = heightCm(MAX_DEG);
    sg.moveTo(sx, yAt(0)).lineTo(sx, yAt(top)).stroke({ width: 3, color: 0xffffff, alpha: 0.7 });
    for (let m = 0; m <= top / 100; m += 2) {
      sg.moveTo(sx - 6, yAt(m * 100))
        .lineTo(sx + 6, yAt(m * 100))
        .stroke({ width: 2, color: 0xffffff, alpha: 0.7 });
    }
    const current = Math.round(
      (rope * (1 - Math.cos((angle * Math.PI) / 180)) * ROPE_M * 100) / rope,
    );
    sg.circle(sx, yAt(current), 5).fill(this.theme.ui.accent);
    const marks: { cm: number; color: number; text: string }[] = [];
    if (f.bestCm > 0) marks.push({ cm: f.bestCm, color: 0xffffff, text: "Best" });
    for (const o of f.others) marks.push({ cm: o.cm, color: 0x9fd3ff, text: o.name });
    if (f.peakCm > 0) marks.push({ cm: f.peakCm, color: 0xffd34d, text: "You" });
    for (const m of marks) {
      sg.moveTo(sx - 16, yAt(m.cm))
        .lineTo(sx + 16, yAt(m.cm))
        .stroke({ width: 3, color: m.color });
    }
    this.syncLabels(marks.map((m) => ({ ...m, x: sx - 20, y: yAt(m.cm) })));

    // Beat ring: a ring that closes onto the target on every beat.
    const bg = this.beatRing.clear();
    if (f.t !== null) {
      const cx = w * 0.5;
      const cy = ground + (h - ground) * 0.55;
      const r0 = Math.max(12, Math.min(h * 0.03, (h - ground) * 0.22));
      const phase = (((f.t % f.interval) + f.interval) % f.interval) / f.interval; // 0 at a beat
      const ring = r0 * (1 + 1.4 * (1 - phase));
      const counting = f.t < 0;
      bg.circle(cx, cy, r0).fill({ color: this.theme.ui.accent, alpha: phase < 0.12 ? 0.9 : 0.35 });
      bg.circle(cx, cy, r0).stroke({ width: 3, color: 0xffffff, alpha: 0.9 });
      bg.circle(cx, cy, ring).stroke({
        width: 3,
        color: counting ? 0xffffff : this.theme.ui.accent,
        alpha: 0.4 + 0.6 * phase,
      });
    }

    // Popups float up and fade.
    for (const c of this.popups.children) {
      const p = c as Text & { age?: number };
      p.age = (p.age ?? 0) + dtMs;
      p.alpha = Math.max(0, 1 - p.age / 700);
      p.y = h * 0.1 - p.age * 0.02;
      p.scale.set(1 + Math.max(0, 0.25 - p.age / 400));
    }
  }

  private labelCache = new Map<string, Text>();

  private syncLabels(marks: { text: string; color: number; x: number; y: number }[]) {
    const used = new Set<string>();
    // Spread labels that would overlap.
    const sorted = [...marks].sort((a, b) => a.y - b.y);
    const gap = Math.max(14, this.geo.h * 0.03);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].y - sorted[i - 1].y < gap) sorted[i].y = sorted[i - 1].y + gap;
    }
    for (const m of sorted) {
      const key = `${m.text}`;
      used.add(key);
      let t = this.labelCache.get(key);
      if (!t) {
        t = new Text({
          text: m.text,
          style: {
            fontFamily: this.theme.fonts.body,
            fontSize: Math.max(11, this.geo.h * 0.026),
            fontWeight: "600",
            fill: 0xffffff,
            stroke: { color: 0x000000, width: 3 },
          },
        });
        t.anchor.set(1, 0.5);
        this.labelCache.set(key, t);
        this.labels.addChild(t);
      }
      t.style.fill = m.color;
      t.position.set(m.x, m.y);
    }
    for (const [key, t] of this.labelCache) {
      if (!used.has(key)) {
        t.destroy();
        this.labelCache.delete(key);
      }
    }
  }
}
