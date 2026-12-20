/**
 * PixiJS drawing for Mato: Bhaktapur's pottery square, the wheel, the clay,
 * the straw firing and the painted bands. It knows nothing about scoring.
 * The game hands it a function that says what to show each frame; the view
 * draws that and turns screen points into clay coordinates for the game.
 * Colours come from the current theme (see look.ts).
 */

import {
  type Band,
  type Clay,
  type FiringLabel,
  type Painting,
  type Profile,
  RINGS,
  SHAPES,
  type ShapeId,
  shapeProfile,
  ZONES,
  type Zone,
} from "@khelghar/pottery";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, type Texture } from "pixi.js";
import { lightAndVignette } from "@/lib/art";
import { artSprite } from "@/lib/art/actor";
import { loadArtSet } from "@/lib/art/images";
import { type PotteryLook, potteryLook } from "./look";

/** How far we look down onto the wheel: ellipse height / width. */
const TILT = 0.2;

export type Scene = "shape" | "fire" | "paint" | "result";

export interface PotFrame {
  scene: Scene;
  clay: Clay;
  /** The order's outline (shown while shaping). */
  target: Profile | null;
  /** Height the view is scaled to fit (fixed during a scene so the finger never slips). */
  fitHeight: number;
  /** Finger on the canvas, in canvas pixels, or null. */
  finger: { x: number; y: number } | null;
  tool: "shape" | "height";
  /** Firing: heat 0..1, the good band, progress 0..1, fanning now. */
  heat: number;
  band: readonly [number, number];
  fireProgress: number;
  fanning: boolean;
  firing: FiringLabel | null;
  painting: Painting;
  hoverZone: Zone | null;
}

interface Geo {
  w: number;
  h: number;
  cx: number;
  baseY: number;
  s: number;
  horizon: number;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpColor = (a: number, b: number, k: number) => {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(lerp(ch(a, s), ch(b, s), k));
  return (m(16) << 16) | (m(8) << 8) | m(0);
};
const lerp3 = (c: [number, number, number], k: number) =>
  k < 0.5 ? lerpColor(c[0], c[1], k * 2) : lerpColor(c[1], c[2], (k - 0.5) * 2);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Clay specks: fixed spots on the surface that show the wheel turning. */
const SPECKS = (() => {
  const r = rng(7);
  return Array.from({ length: 34 }, () => ({
    u: 0.04 + r() * 0.9,
    a: r() * Math.PI * 2,
    size: 0.6 + r() * 1.2,
  }));
})();

interface Smoke {
  x: number;
  y: number;
  r: number;
  life: number;
}

export class WheelView {
  private app = new Application();
  private back = new Graphics();
  private dyn = new Graphics();
  /** Finished pot pictures (lib/art/images.ts) for the drying rows. */
  private backArt = new Container();
  private potArt: Texture[] | null = null;
  private ready = false;
  private destroyed = false;
  private geo: Geo = { w: 0, h: 0, cx: 0, baseY: 0, s: 1, horizon: 0 };
  private look: PotteryLook;
  private spin = 0;
  private clock = 0;
  private smoke: Smoke[] = [];
  private lastFit = 0;

  constructor(
    theme: Theme,
    private getFrame: () => PotFrame,
    private onTick: (dtSeconds: number) => void,
  ) {
    this.look = potteryLook(theme);
  }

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
    this.app.canvas.style.touchAction = "none";
    this.app.canvas.style.display = "block";
    this.app.stage.addChild(this.back, this.backArt, this.dyn);
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add((tk) => this.tick(Math.min(0.05, tk.deltaMS / 1000)));
    this.ready = true;
    this.layout();
    void loadArtSet("pottery", ["pot-a", "pot-b", "pot-c", "pot-d", "pot-e"] as const).then((a) => {
      const pots = Object.values(a).filter((t): t is Texture => !!t);
      if (this.destroyed || !pots.length) return;
      this.potArt = pots;
      this.layout();
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.look = potteryLook(theme);
    if (this.ready) this.layout();
  }

  /** Canvas point to clay coordinates: height above the wheel and distance from the axis. */
  toClay(x: number, y: number): { y: number; r: number } {
    const g = this.geo;
    return { y: (g.baseY - y) / g.s, r: Math.abs(x - g.cx) / g.s };
  }

  /** Which paint band a canvas point is on, if any. */
  zoneAt(x: number, y: number, clay: Clay): Zone | null {
    const g = this.geo;
    const cy = (g.baseY - y) / g.s;
    const t = cy / clay.height;
    for (const z of ZONES) {
      if (t < z.from - 0.05 || t > z.to + 0.05) continue;
      const r = radiusAt(clay, cy);
      if (Math.abs(x - g.cx) <= r * g.s + 14) return z.id;
    }
    return null;
  }

  // ---------- layout and the static square ----------

  private computeGeo(fit: number) {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const baseY = h * 0.8;
    const s = Math.max(10, Math.min(w * 0.4, (baseY - 26) / Math.max(1.15, fit)));
    this.geo = { w, h, cx: w / 2, baseY, s, horizon: h * 0.56 };
  }

  private layout() {
    if (!this.ready) return;
    this.lastFit = this.getFrame().fitHeight;
    this.computeGeo(this.lastFit);
    this.drawBack();
  }

  private drawBack() {
    const g = this.back;
    const L = this.look;
    const { w, h, horizon, cx, s } = this.geo;
    g.clear();
    const skyBottom = h * 0.16;
    const strips = 16;
    for (let i = 0; i < strips; i++) {
      g.rect(0, (skyBottom * i) / strips, w, skyBottom / strips + 1).fill(
        lerpColor(L.sky[0], L.sky[1], i / (strips - 1)),
      );
    }
    if (L.stars) {
      const r = rng(3);
      for (let i = 0; i < 40; i++)
        g.circle(r() * w, r() * skyBottom, 0.6 + r()).fill({
          color: 0xffffff,
          alpha: 0.5 + r() * 0.5,
        });
    }
    g.circle(w * 0.86, skyBottom * 0.45, Math.min(18, skyBottom * 0.3)).fill({
      color: L.sun,
      alpha: 0.95,
    });

    // Brick wall with stretcher bond.
    g.rect(0, skyBottom, w, horizon - skyBottom).fill(L.brick);
    const small = w < 600;
    const course = Math.max(small ? 8 : 6, h * 0.018);
    const brickW = course * 2.6;
    let row = 0;
    for (let y = skyBottom; y < horizon; y += course, row++) {
      g.rect(0, y, w, 1).fill({ color: L.mortar, alpha: 0.7 });
      const off = row % 2 ? brickW / 2 : 0;
      for (let x = -off; x < w; x += brickW) {
        g.rect(x, y, 1, course).fill({ color: L.mortar, alpha: 0.6 });
        if (!small && (Math.floor(x / brickW) + row) % 5 === 0)
          g.rect(x + 1, y + 1, brickW - 1, course - 1).fill({ color: L.brickDark, alpha: 0.5 });
      }
    }
    // Two carved wooden windows, away from the wheel.
    const winW = Math.min(w * 0.14, 90);
    const winH = (horizon - skyBottom) * 0.5;
    for (const wx of [w * 0.12, w * 0.88]) {
      if (Math.abs(wx - cx) < s * 1.3 + winW / 2) continue;
      const x0 = wx - winW / 2;
      const y0 = skyBottom + (horizon - skyBottom) * 0.18;
      g.rect(x0 - 6, y0 - 6, winW + 12, winH + 12).fill(L.wood);
      g.rect(x0, y0, winW, winH).fill(L.woodDark);
      const bars = 5;
      for (let i = 1; i < bars; i++) {
        g.rect(x0 + (winW * i) / bars - 1.5, y0, 3, winH).fill(L.wood);
        g.rect(x0, y0 + (winH * i) / bars - 1.5, winW, 3).fill(L.wood);
      }
      g.rect(x0 - 10, y0 - 12, winW + 20, 6).fill(L.wood);
    }

    // Paved square.
    g.rect(0, horizon, w, h - horizon).fill(L.ground);
    for (let i = 1; i < 7; i++) {
      const y = horizon + (h - horizon) * (i / 7) ** 1.4;
      g.rect(0, y, w, 1).fill({ color: L.groundLine, alpha: 0.6 });
    }
    for (let i = -8; i <= 8; i++) {
      g.moveTo(cx + i * w * 0.05, horizon)
        .lineTo(cx + i * w * 0.2, h)
        .stroke({ width: 1, color: L.groundLine, alpha: 0.4 });
    }

    // Pots drying in the sun, in rows by the wall.
    const forms: ShapeId[] = [
      "matka",
      "katora",
      "ghaito",
      "gamala",
      "diyo",
      "kalash",
      "matka",
      "surahi",
    ];
    const potS = Math.max(9, Math.min(s * 0.16, 30));
    const r = rng(11);
    for (const c of this.backArt.removeChildren()) c.destroy();
    if (this.potArt) {
      // Finished pot pictures drying in rows by the wall.
      const pots = this.potArt;
      const hgt = potS * 2.2;
      let k = 0;
      for (const side of [-1, 1]) {
        let x = side < 0 ? 12 : w - 12;
        while (side < 0 ? x < cx - s * 1.35 - hgt * 0.4 : x > cx + s * 1.35 + hgt * 0.4) {
          const tex = pots[k++ % pots.length]!;
          const sp = artSprite(tex, hgt * (0.85 + r() * 0.25));
          const by = horizon + potS * (0.35 + r() * 0.15);
          sp.position.set(x - side * sp.width * 0.5, by);
          g.ellipse(sp.x + potS * 0.15, by, sp.width * 0.5, potS * 0.14).fill({
            color: 0x000000,
            alpha: 0.22,
          });
          this.backArt.addChild(sp);
          x -= side * (sp.width + potS * 0.35);
        }
      }
    } else
      for (const side of [-1, 1]) {
        let x = side < 0 ? 10 : w - 10;
        let k = side < 0 ? 0 : 3;
        while (side < 0 ? x < cx - s * 1.35 : x > cx + s * 1.35) {
          const id = forms[k++ % forms.length]!;
          const p = shapeProfile(id);
          const width = Math.max(...SHAPES[id].points.map((q) => q[1])) * potS;
          const px = x + side * -width;
          const by = horizon + potS * (0.35 + r() * 0.15);
          // Each drying pot sits on its own soft shadow.
          g.ellipse(px + potS * 0.15, by + potS * 0.04, width * 1.1, potS * 0.14).fill({
            color: 0x000000,
            alpha: 0.22,
          });
          this.drawSilhouette(g, px, by, potS, p, L.drying);
          x += side * -(width * 2 + potS * 0.35);
        }
      }
    // Shade cast by the wall along its foot, and darker edges to the scene.
    for (let i = 0; i < 5; i++)
      g.rect(0, horizon, w, (h - horizon) * 0.02 * (i + 1)).fill({ color: 0x000000, alpha: 0.04 });
    lightAndVignette(g, { x: 0, y: 0, w, h }, 0, { light: 0, shade: 0.2 });
  }

  /** A small shaded pot, for the drying rows. */
  private drawSilhouette(
    g: Graphics,
    cx: number,
    baseY: number,
    s: number,
    p: Profile,
    colors: [number, number],
  ) {
    const n = 16;
    const right: number[] = [];
    const left: number[] = [];
    for (let i = 0; i <= n; i++) {
      const y = (p.height * i) / n;
      const r = p.radiusAt(Math.min(y, p.height - 1e-6));
      right.push(cx + r * s, baseY - y * s);
      left.unshift(cx - r * s, baseY - y * s);
    }
    g.poly([...right, ...left]).fill(colors[0]);
    const lit: number[] = [];
    for (let i = 0; i <= n; i++) {
      const y = (p.height * i) / n;
      const r = p.radiusAt(Math.min(y, p.height - 1e-6));
      lit.push(cx - r * s * 0.2, baseY - y * s);
    }
    for (let i = n; i >= 0; i--) {
      const y = (p.height * i) / n;
      const r = p.radiusAt(Math.min(y, p.height - 1e-6));
      lit.push(cx - r * s * 0.85, baseY - y * s);
    }
    g.poly(lit).fill({ color: 0xffffff, alpha: 0.12 });
    const top = p.radiusAt(p.height - 1e-6) * s;
    g.ellipse(cx, baseY - p.height * s, top, top * TILT).fill(colors[1]);
  }

  // ---------- every frame ----------

  private tick(dt: number) {
    if (!this.ready) return;
    this.onTick(dt);
    const f = this.getFrame();
    // The fit follows the clay as it is pulled up, so it changes every frame
    // while shaping. Rebuilding the whole square each frame froze phones, so
    // only re-fit when it has moved by a few percent.
    if (Math.abs(f.fitHeight - this.lastFit) > this.lastFit * 0.04) this.layout();
    const speed =
      f.scene === "shape" ? 0.9 : f.scene === "paint" ? 0.18 : f.scene === "result" ? 0.08 : 0;
    this.spin = (this.spin + dt * speed * Math.PI * 2) % (Math.PI * 2);
    this.clock += dt;
    this.draw(f, dt);
  }

  private draw(f: PotFrame, dt: number) {
    const g = this.dyn;
    const L = this.look;
    const { cx, baseY, s } = this.geo;
    g.clear();

    // The wheel.
    const rx = 1.18 * s;
    const ry = rx * TILT;
    const thick = Math.max(6, 0.09 * s);
    g.ellipse(cx, baseY + thick + 4, rx * 1.02, ry * 1.05).fill({ color: 0x000000, alpha: 0.18 });
    g.ellipse(cx, baseY + thick, rx, ry).fill(L.wheelSide);
    g.rect(cx - rx, baseY, rx * 2, thick).fill(L.wheelSide);
    g.ellipse(cx, baseY, rx, ry).fill(L.wheelTop);
    g.ellipse(cx, baseY, rx * 0.93, ry * 0.93).stroke({
      width: 1.5,
      color: L.wheelMark,
      alpha: 0.5,
    });
    for (let i = 0; i < 10; i++) {
      const a = this.spin + (i * Math.PI * 2) / 10;
      const x = cx + Math.sin(a) * rx * 0.86;
      const y = baseY + Math.cos(a) * ry * 0.86;
      g.circle(x, y, 2 + Math.cos(a) * 0.8).fill({ color: L.wheelMark, alpha: 0.85 });
    }

    // The pot.
    const fireK = f.scene === "fire" ? Math.min(1, f.fireProgress * 1.4) : 0;
    let colors: [number, number, number];
    if (f.scene === "shape") colors = L.wet;
    else if (f.scene === "fire") colors = mix3(L.wet, L.fired, fireK);
    else
      colors =
        f.firing === "scorched" ? L.scorched : f.firing === "underfired" ? L.underfired : L.fired;
    this.drawPot(g, f.clay, colors, f.scene === "shape");

    if (f.scene === "paint" || f.scene === "result") {
      for (const z of ZONES) {
        const b = f.painting[z.id];
        if (b) this.drawBand(g, f.clay, z.from, z.to, b);
      }
      if (f.scene === "paint" && f.hoverZone) {
        const z = ZONES.find((q) => q.id === f.hoverZone)!;
        this.drawZoneOutline(g, f.clay, z.from, z.to);
      }
    }

    if (f.scene === "shape" && f.target) this.drawGuide(g, f.target);

    if (f.scene === "shape" && f.tool === "height") {
      const ty = baseY - f.clay.height * s;
      const half = radiusAt(f.clay, f.clay.height) * s + 26;
      g.moveTo(cx - half, ty)
        .lineTo(cx + half, ty)
        .stroke({ width: 2, color: L.finger, alpha: 0.9 });
      for (const side of [-1, 1]) {
        const x = cx + side * (half + 8);
        g.poly([x - 6, ty - 4, x + 6, ty - 4, x, ty - 13]).fill(L.finger);
        g.poly([x - 6, ty + 4, x + 6, ty + 4, x, ty + 13]).fill(L.finger);
      }
    }

    if (f.scene === "fire") this.drawFire(g, f, dt);

    if (f.finger && (f.scene === "shape" || f.scene === "paint")) {
      g.circle(f.finger.x, f.finger.y, 11).fill({ color: L.finger, alpha: 0.35 });
      g.circle(f.finger.x, f.finger.y, 11).stroke({ width: 2, color: L.finger, alpha: 0.9 });
    }
  }

  private drawPot(g: Graphics, clay: Clay, colors: [number, number, number], wet: boolean) {
    const { cx, baseY, s } = this.geo;
    const L = this.look;
    const n = RINGS;
    const ys: number[] = [];
    const rs: number[] = [];
    for (let i = 0; i < n; i++) {
      ys.push(baseY - (clay.height * i * s) / (n - 1));
      rs.push(clay.radii[i]! * s);
    }
    const r0 = rs[0]!;
    const rTop = rs[n - 1]!;
    const yTop = ys[n - 1]!;
    const body: number[] = [];
    const arc = 14;
    for (let k = 0; k <= arc; k++) {
      const a = -Math.PI / 2 + (Math.PI * k) / arc;
      body.push(cx + r0 * Math.sin(a), baseY + r0 * TILT * Math.cos(a));
    }
    for (let i = 0; i < n; i++) body.push(cx + rs[i]!, ys[i]!);
    for (let k = 0; k <= arc; k++) {
      const a = Math.PI / 2 - (Math.PI * k) / arc;
      body.push(cx + rTop * Math.sin(a), yTop + rTop * TILT * Math.cos(a));
    }
    for (let i = n - 1; i >= 0; i--) body.push(cx - rs[i]!, ys[i]!);
    g.poly(body).fill(colors[0]);

    // Round shading: lighter slices towards the light (upper left).
    const slices = [0.9, 0.75, 0.6, 0.45, 0.3];
    slices.forEach((fr, idx) => {
      const pts: number[] = [];
      for (let i = 0; i < n; i++) pts.push(cx + rs[i]! * fr - rs[i]! * (1 - fr) * 0.45, ys[i]!);
      for (let i = n - 1; i >= 0; i--)
        pts.push(cx - rs[i]! * fr - rs[i]! * (1 - fr) * 0.45, ys[i]!);
      g.poly(pts).fill({
        color: lerp3(colors, 0.3 + (idx / (slices.length - 1)) * 0.7),
        alpha: 0.75,
      });
    });

    // Throwing rings on wet clay, and specks that turn with the wheel.
    if (wet) {
      for (let i = 3; i < n - 2; i += 4) {
        const r = rs[i]!;
        const pts: number[] = [];
        for (let k = 0; k <= 16; k++) {
          const a = -Math.PI / 2 + (Math.PI * k) / 16;
          pts.push(cx + r * Math.sin(a), ys[i]! + r * TILT * Math.cos(a));
        }
        g.poly(pts, false).stroke({ width: 1, color: colors[0], alpha: 0.35 });
      }
    }
    for (const sp of SPECKS) {
      const a = sp.a + this.spin;
      const c = Math.cos(a);
      if (c < 0.1) continue;
      const y = sp.u * clay.height;
      const r = radiusAt(clay, y) * s;
      g.ellipse(cx + r * Math.sin(a), baseY - y * s + r * TILT * c, sp.size * c, sp.size).fill({
        color: colors[0],
        alpha: 0.55,
      });
    }

    // Mouth: the rim and the dark inside.
    g.ellipse(cx, yTop, rTop, rTop * TILT).fill(lerp3(colors, 0.75));
    g.ellipse(cx, yTop + 1, rTop * 0.82, rTop * TILT * 0.78).fill(L.inside);
    g.ellipse(cx, yTop, rTop, rTop * TILT).stroke({ width: 1, color: colors[2], alpha: 0.6 });
  }

  /** Point on the pot's front surface at height y and angle a (0 faces us). */
  private surf(clay: Clay, y: number, a: number): [number, number] {
    const { cx, baseY, s } = this.geo;
    const r = radiusAt(clay, y) * s;
    return [cx + r * Math.sin(a), baseY - y * s + r * TILT * Math.cos(a)];
  }

  private drawBand(g: Graphics, clay: Clay, from: number, to: number, b: Band) {
    const H = clay.height;
    const y0 = from * H;
    const y1 = to * H;
    const ym = (y0 + y1) / 2;
    const color = this.look.paint[b.color];
    const bandPx = (y1 - y0) * this.geo.s;
    const steps = 36;
    if (b.pattern === "line") {
      const pts: number[] = [];
      const top = y0 + (y1 - y0) * 0.25;
      const bot = y1 - (y1 - y0) * 0.25;
      for (let k = 0; k <= steps; k++)
        pts.push(...this.surf(clay, bot, -Math.PI / 2 + (Math.PI * k) / steps));
      for (let k = steps; k >= 0; k--)
        pts.push(...this.surf(clay, top, -Math.PI / 2 + (Math.PI * k) / steps));
      g.poly(pts).fill({ color, alpha: 0.95 });
      return;
    }
    if (b.pattern === "dots") {
      const count = 16;
      for (let k = 0; k < count; k++) {
        const a = this.spin + (k * Math.PI * 2) / count;
        const c = Math.cos(a);
        if (c < 0.08) continue;
        const [x, y] = this.surf(clay, ym, a);
        const rad = Math.max(1.5, bandPx * 0.22);
        g.ellipse(x, y, rad * (0.35 + 0.65 * c), rad).fill({ color, alpha: 0.95 });
      }
      return;
    }
    const pts: number[] = [];
    for (let k = 0; k <= steps * 2; k++) {
      const a = -Math.PI / 2 + (Math.PI * k) / (steps * 2);
      const ph = (a + this.spin) * 7;
      const wave = b.pattern === "wave" ? Math.sin(ph) : (2 / Math.PI) * Math.asin(Math.sin(ph)); // zigzag = triangle wave
      pts.push(...this.surf(clay, ym + wave * (y1 - y0) * 0.32, a));
    }
    g.poly(pts, false).stroke({
      width: Math.max(1.5, bandPx * 0.2),
      color,
      alpha: 0.95,
      join: "round",
      cap: "round",
    });
  }

  private drawZoneOutline(g: Graphics, clay: Clay, from: number, to: number) {
    const H = clay.height;
    const steps = 24;
    const pts: number[] = [];
    for (let k = 0; k <= steps; k++)
      pts.push(...this.surf(clay, to * H, -Math.PI / 2 + (Math.PI * k) / steps));
    for (let k = steps; k >= 0; k--)
      pts.push(...this.surf(clay, from * H, -Math.PI / 2 + (Math.PI * k) / steps));
    g.poly(pts).fill({ color: this.look.finger, alpha: 0.18 });
    g.poly(pts).stroke({ width: 1.5, color: this.look.finger, alpha: 0.9 });
  }

  private drawGuide(g: Graphics, target: Profile) {
    const { cx, baseY, s } = this.geo;
    const color = this.look.guide;
    const n = 80;
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i += 2) {
        const ya = (target.height * i) / n;
        const yb = (target.height * (i + 1)) / n;
        g.moveTo(cx + side * target.radiusAt(ya) * s, baseY - ya * s)
          .lineTo(
            cx + side * target.radiusAt(Math.min(yb, target.height - 1e-6)) * s,
            baseY - yb * s,
          )
          .stroke({ width: 2.5, color: 0x000000, alpha: 0.25 });
        g.moveTo(cx + side * target.radiusAt(ya) * s, baseY - ya * s)
          .lineTo(
            cx + side * target.radiusAt(Math.min(yb, target.height - 1e-6)) * s,
            baseY - yb * s,
          )
          .stroke({ width: 1.6, color, alpha: 0.95 });
      }
    }
    const top = target.radiusAt(target.height - 1e-6) * s;
    const ty = baseY - target.height * s;
    for (let x = -top; x < top; x += 10) {
      g.moveTo(cx + x, ty)
        .lineTo(cx + Math.min(top, x + 5), ty)
        .stroke({ width: 1.6, color, alpha: 0.8 });
    }
  }

  private drawFire(g: Graphics, f: PotFrame, dt: number) {
    const L = this.look;
    const { cx, baseY, s, w, h } = this.geo;
    const heat = f.heat;
    const maxR = Math.max(...f.clay.radii) * s;
    const moundW = Math.min(maxR * 1.35 + 16, w / 2 - Math.max(46, w * 0.08));
    const moundH = f.clay.height * s + 22;

    // Ember glow under the mound.
    g.ellipse(cx, baseY + 2, moundW * 1.02, moundW * TILT * 1.1).fill({
      color: L.ember,
      alpha: 0.1 + heat * 0.35,
    });

    // Straw mound over the pot.
    const top = baseY + 4;
    const dome: number[] = [];
    const n = 32;
    for (let k = 0; k <= n; k++) {
      const a = Math.PI + (Math.PI * k) / n;
      dome.push(cx + Math.cos(a) * moundW, top + Math.sin(a) * moundH);
    }
    g.poly(dome).fill(L.strawDark);
    const r = rng(5);
    for (let i = 0; i < 140; i++) {
      const a = Math.PI + 0.08 + r() * (Math.PI - 0.16);
      const rr = 0.15 + Math.sqrt(r()) * 0.8;
      const x = cx + Math.cos(a) * moundW * rr;
      const y = top + Math.sin(a) * moundH * rr;
      const ang = a + Math.PI / 2 + (r() - 0.5) * 0.9;
      const len = 7 + r() * 12;
      g.moveTo(x, y)
        .lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len * 0.6)
        .stroke({ width: 1.5, color: r() < 0.55 ? L.straw : L.strawDark, alpha: 0.95 });
    }
    // Glowing cracks in the straw, brighter when hotter.
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + 0.35 + r() * (Math.PI - 0.7);
      const rr = 0.45 + r() * 0.45;
      const x = cx + Math.cos(a) * moundW * rr;
      const y = top + Math.sin(a) * moundH * rr;
      const flick = 0.7 + 0.3 * Math.sin(this.clock * 6 + i * 2.1);
      g.moveTo(x - 6, y + 2)
        .lineTo(x, y - 2)
        .lineTo(x + 7, y + 1)
        .stroke({ width: 2.2, color: L.ember, alpha: Math.min(1, heat * 1.2) * flick });
    }
    // Ash spread over the top, more of it as the straw burns.
    const ashK = Math.min(1, f.fireProgress * 1.2);
    const k0 = Math.max(0.3, 0.84 - 0.32 * ashK);
    const a0 = Math.PI + Math.asin(k0);
    const a1 = 2 * Math.PI - Math.asin(k0);
    const cap: number[] = [];
    for (let k = 0; k <= 20; k++) {
      const a = a0 + ((a1 - a0) * k) / 20;
      cap.push(cx + Math.cos(a) * moundW, top + Math.sin(a) * moundH);
    }
    const capY = top - k0 * moundH;
    const capHalf = Math.cos(a0) * moundW;
    for (let k = 1; k < 12; k++) {
      const x = cx - capHalf + (2 * capHalf * k) / 12;
      cap.push(cx - (x - cx), capY + Math.sin(k * 1.9) * 4);
    }
    g.poly(cap).fill({ color: L.ash, alpha: 0.85 });
    for (let i = 0; i < 18; i++) {
      const x = cx + (r() - 0.5) * capHalf * 1.6;
      const y = capY - r() * (moundH - k0 * moundH) * 0.8 - 3;
      g.circle(x, y, 1 + r() * 1.5).fill({ color: L.smoke, alpha: 0.6 });
    }

    // Flames licking out at the foot of the mound, taller when hotter.
    const flames = 8;
    for (let i = 0; i < flames; i++) {
      const fx = cx - moundW * 0.85 + (moundW * 1.7 * (i + 0.5)) / flames;
      const flick = 0.65 + 0.35 * Math.sin(this.clock * (8 + i) + i * 1.7);
      const fh = (8 + heat * Math.min(70, moundH * 0.3)) * flick;
      const fw = 5 + heat * 6;
      const y0 = baseY + 6;
      const sway = Math.sin(this.clock * 5 + i) * fw * 0.4;
      const tongue = (hgt: number, wid: number) => [
        fx - wid,
        y0,
        fx - wid * 0.9,
        y0 - hgt * 0.35,
        fx - wid * 0.45 + sway * 0.5,
        y0 - hgt * 0.7,
        fx + sway,
        y0 - hgt,
        fx + wid * 0.45 + sway * 0.5,
        y0 - hgt * 0.7,
        fx + wid * 0.9,
        y0 - hgt * 0.35,
        fx + wid,
        y0,
      ];
      g.poly(tongue(fh, fw)).fill({ color: L.flame[1], alpha: 0.8 });
      g.poly(tongue(fh * 0.6, fw * 0.55)).fill({ color: L.flame[0], alpha: 0.95 });
    }

    // Smoke puffs.
    if (Math.random() < dt * (3 + heat * 5)) {
      this.smoke.push({
        x: cx + (Math.random() - 0.5) * moundW,
        y: baseY - moundH * 0.9,
        r: 6 + Math.random() * 6,
        life: 0,
      });
    }
    this.smoke = this.smoke.filter((p) => p.life < 3);
    for (const p of this.smoke) {
      p.life += dt;
      p.y -= dt * 26;
      p.x += dt * 8;
      p.r += dt * 6;
      g.circle(p.x, p.y, p.r).fill({ color: L.smoke, alpha: Math.max(0, 0.35 * (1 - p.life / 3)) });
    }

    // Heat gauge on the right.
    const gx = w - Math.max(34, w * 0.06);
    const gTop = h * 0.14;
    const gH = h * 0.6;
    const gw = 16;
    g.roundRect(gx - gw / 2 - 3, gTop - 3, gw + 6, gH + 6, 8).fill({ color: L.gauge, alpha: 0.85 });
    g.rect(gx - gw / 2, gTop + gH * (1 - f.band[1]), gw, gH * (f.band[1] - f.band[0])).fill({
      color: L.gaugeBand,
      alpha: 0.75,
    });
    g.rect(gx - gw / 2, gTop, gw, gH * (1 - f.band[1])).fill({ color: L.gaugeHot, alpha: 0.35 });
    const ny = gTop + gH * (1 - heat);
    const hot = heat > f.band[1];
    const good = heat >= f.band[0] && !hot;
    const needle = hot ? L.gaugeHot : good ? L.gaugeBand : L.ember;
    g.rect(gx - gw / 2 - 7, ny - 2, gw + 14, 4).fill(needle);
    g.poly([gx - gw / 2 - 14, ny - 7, gx - gw / 2 - 6, ny, gx - gw / 2 - 14, ny + 7]).fill(needle);
    // Progress ring of the firing time.
    const pr = 12;
    const px = gx;
    const py = gTop + gH + 30;
    g.circle(px, py, pr).stroke({ width: 4, color: L.gauge, alpha: 0.6 });
    if (f.fireProgress > 0) {
      g.arc(px, py, pr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f.fireProgress).stroke({
        width: 4,
        color: L.flame[0],
      });
    }
  }
}

function radiusAt(clay: Clay, y: number): number {
  if (y <= 0) return clay.radii[0]!;
  if (y >= clay.height) return clay.radii[RINGS - 1]!;
  const f = (y / clay.height) * (RINGS - 1);
  const i = Math.min(RINGS - 2, Math.floor(f));
  const k = f - i;
  return clay.radii[i]! * (1 - k) + clay.radii[i + 1]! * k;
}

function mix3(
  a: [number, number, number],
  b: [number, number, number],
  k: number,
): [number, number, number] {
  return [lerpColor(a[0], b[0], k), lerpColor(a[1], b[1], k), lerpColor(a[2], b[2], k)];
}
