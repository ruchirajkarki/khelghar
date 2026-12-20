/**
 * PixiJS drawing for the paragliding game, seen from the side: the
 * Annapurna range and Machhapuchhre far behind, the green hills of the
 * Pokhara valley, the Sarangkot launch, thermals (shimmering rising air
 * under cumulus clouds), sinking air, birds, every pilot's canopy, and
 * the landing field and target by Phewa Lake.
 *
 * It knows no rules. Each frame it reads the FlightSession and draws.
 * Colours follow the site theme (look.ts).
 */

import {
  birdAt,
  CIRCLE,
  FIELD_ALT,
  groundAt,
  LAKE_ALT,
  LAUNCH_ALT,
  SPEED,
  STEP_MS,
  WORLD_DT,
} from "@khelghar/paragliding";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, type Texture } from "pixi.js";
import { loadArtAnims, loadArtSet } from "@/lib/art/images";
import { CANOPIES, type Palette, paletteFor } from "./look";
import type { FlightSession, SessionPilot } from "./session";

const lerpColor = (a: number, b: number, k: number) => {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const mix = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k);
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
};

/** Hash of an integer to [0, 1), for trees and puffs that don't flicker. */
const hash = (n: number) => {
  let h = Math.imul(n ^ 0x5bd1e995, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};

/** Mix two 0xRRGGBB colours. */
const mixHex = (a: number, b: number, t: number) => {
  const ch = (c: number, sh: number) => (c >> sh) & 255;
  const m = (sh: number) => Math.round(ch(a, sh) + (ch(b, sh) - ch(a, sh)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
};

const PRAYER_FLAGS = [0x2a6fd8, 0xffffff, 0xd8332a, 0x2f9e5a, 0xf2c200];

interface PilotSprite {
  box: Container;
  art: Graphics;
  /** Name tag: a dark pill with crisp white text above the glider. */
  label: Container;
  colour: number;
}

export class SkyView {
  private app = new Application();
  private back = new Graphics();
  private peaks = new Graphics();
  private hills = new Graphics();
  private world = new Graphics();
  private pilotsLayer = new Container();
  /** Glider, bird and cloud pictures (lib/art/images.ts). */
  private art: {
    wing: Texture;
    pilot: Texture;
    birds: Texture[] | null;
    clouds: Texture[];
  } | null = null;
  private skyArt = new Container();
  private nSky = 0;
  private overlay = new Graphics();
  private big: Text;
  private ready = false;
  private destroyed = false;
  private pal: Palette;
  private sprites = new Map<string, PilotSprite>();
  private peaksWidth = 0;
  private realClock = 0;

  constructor(
    private theme: Theme,
    private getSession: () => FlightSession | null,
  ) {
    this.pal = paletteFor(theme.id);
    this.big = new Text({
      text: "",
      style: {
        fontFamily: "system-ui, sans-serif",
        fontSize: 64,
        fontWeight: "800",
        fill: 0xffffff,
        stroke: { color: 0x000000, width: 6, alpha: 0.35 },
      },
    });
    this.big.anchor.set(0.5);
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
    this.app.stage.addChild(
      this.back,
      this.peaks,
      this.hills,
      this.world,
      this.skyArt,
      this.pilotsLayer,
      this.overlay,
      this.big,
    );
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
    void Promise.all([
      loadArtSet("paragliding", ["wing-0", "pilot-0", "cloud-a", "cloud-b", "cloud-c"] as const),
      loadArtAnims("paragliding", ["bird"] as const),
    ]).then(([set, anims]) => {
      if (this.destroyed || !set["wing-0"] || !set["pilot-0"]) return;
      const clouds = [set["cloud-a"], set["cloud-b"], set["cloud-c"]].filter(
        (t): t is Texture => !!t,
      );
      this.art = { wing: set["wing-0"], pilot: set["pilot-0"], birds: anims.bird, clouds };
      // Rebuild the gliders as pictures.
      for (const sp of this.sprites.values()) {
        sp.box.destroy({ children: true });
        sp.label.destroy({ children: true });
      }
      this.sprites.clear();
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
    this.pal = paletteFor(theme.id);
    if (this.ready) this.layout();
  }

  private layout() {
    this.drawBack();
    this.drawPeaks();
  }

  /** Metres to pixels. */
  private scale() {
    const { width: w, height: h } = this.app.screen;
    return Math.max(0.32, Math.min(1.1, Math.min(w / 900, h / 520)));
  }

  // ---- static backdrop ----------------------------------------------------

  private drawBack() {
    const { width: w, height: h } = this.app.screen;
    const p = this.pal;
    const g = this.back.clear();
    const bands = 24;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (i * h) / bands, w, h / bands + 1).fill(
        lerpColor(p.skyTop, p.skyBottom, i / (bands - 1)),
      );
    }
    if (p.night) {
      for (let i = 0; i < 90; i++) {
        g.circle(hash(i) * w, hash(i + 500) * h * 0.55, hash(i + 900) * 1.3 + 0.4).fill({
          color: 0xffffff,
          alpha: 0.4 + hash(i + 77) * 0.6,
        });
      }
    }
    g.circle(w * 0.82, h * 0.14, Math.min(w, h) * 0.07).fill({ color: p.sun, alpha: 0.3 });
    g.circle(w * 0.82, h * 0.14, Math.min(w, h) * 0.045).fill(p.sun);
  }

  /** The Annapurna range with Machhapuchhre, drawn wider than the screen so it can slide slowly. */
  private drawPeaks() {
    const { width: w, height: h } = this.app.screen;
    const p = this.pal;
    const g = this.peaks.clear();
    const W = w * 1.8;
    this.peaksWidth = W;
    const base = h * 0.66;
    // [x (0..1), height (0..1)] silhouettes; the fishtail sits a bit right of middle.
    const ridge: [number, number][] = [
      [0, 0.18],
      [0.05, 0.3],
      [0.1, 0.42],
      [0.14, 0.36],
      [0.19, 0.55],
      [0.24, 0.47],
      [0.28, 0.5],
      [0.33, 0.4],
      [0.38, 0.47],
      [0.43, 0.38],
      [0.48, 0.52],
      // Machhapuchhre: steep sides, two summits close together.
      [0.53, 0.66],
      [0.555, 0.86],
      [0.565, 0.8],
      [0.575, 0.88],
      [0.61, 0.6],
      [0.66, 0.5],
      [0.71, 0.58],
      [0.76, 0.48],
      [0.82, 0.53],
      [0.87, 0.4],
      [0.93, 0.44],
      [1, 0.24],
    ];
    const peakH = h * 0.42;
    const pts: number[] = [0, base];
    for (const [x, y] of ridge) pts.push(x * W, base - y * peakH);
    pts.push(W, base);
    g.poly(pts).fill(p.farPeaks);
    // Snow above a line, as small caps under each summit.
    for (let i = 1; i < ridge.length - 1; i++) {
      const [x, y] = ridge[i];
      if (y < 0.45) continue;
      const sx = x * W;
      const sy = base - y * peakH;
      const d = peakH * (y - 0.38) * 0.5;
      g.poly([
        sx,
        sy,
        sx + d * 0.75,
        sy + d,
        sx + d * 0.25,
        sy + d * 0.8,
        sx - d * 0.15,
        sy + d * 1.05,
        sx - d * 0.7,
        sy + d,
      ]).fill(p.snow);
    }
    g.rect(0, base, W, h - base).fill(p.farPeaks);
  }

  // ---- per frame ----------------------------------------------------------

  private tick(dms: number) {
    if (!this.ready) return;
    this.realClock += dms / 1000;
    const s = this.getSession();
    const { width: w, height: h } = this.app.screen;
    const g = this.world.clear();
    const o = this.overlay.clear();
    this.nSky = 0;
    const hg = this.hills.clear();
    if (!s) {
      this.big.text = "";
      this.pilotsLayer.visible = false;
      return;
    }
    this.pilotsLayer.visible = true;
    const sky = s.sky;
    const me = s.pilots().find((p) => p.isYou)!;
    const S = this.scale();
    const camX = me.x - (w * 0.32) / S;
    const camTop = Math.max(me.y + (h * 0.42) / S, LAKE_ALT + h / S - 40);
    const sx = (x: number) => (x - camX) * S;
    const sy = (y: number) => (camTop - y) * S;
    const x0 = camX - 50;
    const x1 = camX + w / S + 50;
    const t = Math.max(0, s.clock) * WORLD_DT;
    const p = this.pal;

    // Far peaks slide a little as you cross the valley.
    const progress = Math.max(0, Math.min(1, me.x / sky.targetX));
    this.peaks.x = -progress * (this.peaksWidth - w);
    this.peaks.y = Math.max(-h * 0.15, Math.min(h * 0.1, (me.y - 1400) * S * 0.08));

    // Mid hills (parallax), with valley haze between them.
    this.drawHills(hg, camX * S * 0.25, h * 0.7, h * 0.12, p.hillFar, 1);
    for (let i = 0; i < 5; i++)
      hg.rect(0, h * (0.66 + i * 0.03), w, h * 0.1).fill({ color: 0xffffff, alpha: 0.025 });
    this.drawHills(hg, camX * S * 0.45, h * 0.8, h * 0.1, p.hillNear, 2);

    // Thermals: warm shimmer and rising specks, under their clouds.
    for (const th of sky.thermals) {
      if (th.x + th.halfWidth < x0 || th.x - th.halfWidth > x1) continue;
      const gy = groundAt(sky, th.x);
      const top = th.top + 20;
      g.rect(sx(th.x - th.halfWidth), sy(top), th.halfWidth * 2 * S, (top - gy) * S).fill({
        color: p.thermal,
        alpha: 0.07,
      });
      g.rect(sx(th.x - th.halfWidth * 0.45), sy(top), th.halfWidth * 0.9 * S, (top - gy) * S).fill({
        color: p.thermal,
        alpha: 0.06,
      });
      const span = top - gy;
      for (let i = 0; i < 18; i++) {
        const y = gy + ((t * th.strength * 4 + i * 97 + hash(i) * 50) % span);
        const x = th.x + (hash(i + 31) * 2 - 1) * th.halfWidth * 0.8 + Math.sin(t * 0.8 + i) * 4;
        g.circle(sx(x), sy(y), 1.6).fill({ color: p.thermal, alpha: 0.55 });
      }
    }

    // Sinking air: faint falling specks.
    for (const z of sky.sinks) {
      if (z.x1 < x0 || z.x0 > x1) continue;
      for (let i = 0; i < 16; i++) {
        const x = z.x0 + hash(i + 7) * (z.x1 - z.x0);
        const gy = groundAt(sky, x);
        const span = 1100;
        const y = gy + span - ((t * z.rate * 6 + i * 71) % span);
        const X = sx(x);
        const Y = sy(y);
        g.moveTo(X - 3, Y - 3)
          .lineTo(X, Y)
          .lineTo(X + 3, Y - 3)
          .stroke({ width: 1.2, color: p.sink, alpha: 0.35 });
      }
    }

    this.drawTerrain(g, s, sx, sy, x0, x1, S);

    // Clouds on top of thermals.
    sky.clouds.forEach((c, ci) => {
      if (c.x + c.halfWidth < x0 || c.x - c.halfWidth > x1) return;
      const cx = sx(c.x);
      const midY = sy((c.bottom + c.top) / 2);
      const rw = c.halfWidth * S;
      const rh = ((c.top - c.bottom) / 2) * S;
      const pics = this.art?.clouds;
      if (pics?.length) {
        // A painted cloud picture over its shade.
        g.ellipse(cx, sy(c.bottom) - rh * 0.25, rw, rh * 0.35).fill({
          color: p.cloudShade,
          alpha: 0.6,
        });
        const cl = this.skySprite(pics[ci % pics.length]);
        cl.width = rw * 2.2;
        cl.height = rh * 2.2;
        cl.position.set(cx, midY);
        return;
      }
      g.ellipse(cx, sy(c.bottom) - rh * 0.25, rw, rh * 0.35).fill(p.cloudShade);
      for (let i = 0; i < 7; i++) {
        const k = i / 6 - 0.5;
        const r = rh * (0.55 + hash(ci * 13 + i) * 0.45) * (1 - Math.abs(k) * 0.7);
        g.circle(cx + k * rw * 1.5, midY + rh * 0.15 - r * 0.4, r).fill(p.cloud);
      }
      g.rect(cx - rw * 0.9, sy(c.bottom) - rh * 0.55, rw * 1.8, rh * 0.3).fill(p.cloud);
    });

    // Birds.
    sky.birds.forEach((b, bi) => {
      const pos = birdAt(b, t);
      if (pos.x < x0 || pos.x > x1) return;
      const X = sx(pos.x);
      const Y = sy(pos.y);
      const big = b.kind === "circling";
      const span = (big ? 13 : 9) * Math.max(0.8, S * 1.2);
      const flap = Math.sin(this.realClock * (big ? 5 : 9) + bi * 1.3);
      const birds = this.art?.birds;
      if (birds) {
        // A painted bird, flapping through its frames.
        const fi = Math.floor(this.realClock * (big ? 5 : 9) + bi) % birds.length;
        const bd = this.skySprite(birds[fi]);
        const k = (span * 2.2) / birds[fi].width;
        bd.scale.set(pos.facing < 0 ? -k : k, k);
        bd.position.set(X, Y);
        return;
      }
      g.moveTo(X - span, Y - flap * span * 0.45)
        .quadraticCurveTo(X - span * 0.45, Y - span * 0.45, X, Y)
        .quadraticCurveTo(X + span * 0.45, Y - span * 0.45, X + span, Y - flap * span * 0.45)
        .stroke({ width: big ? 2.6 : 2, color: p.bird, cap: "round", join: "round" });
      if (big) g.circle(X + pos.facing * 2, Y + 1, 2.2).fill(p.bird);
    });

    this.skyArt.children.forEach((c, i) => (c.visible = i < this.nSky));
    this.drawPilots(s, sx, sy, S);
    this.drawOverlay(o, s, me, w, h);
  }

  private drawHills(
    g: Graphics,
    shift: number,
    base: number,
    amp: number,
    color: number,
    seed: number,
  ) {
    const { width: w, height: h } = this.app.screen;
    const pts: number[] = [0, h];
    for (let x = 0; x <= w + 20; x += 20) {
      const u = (x + shift) / 260;
      const y =
        base - amp * (0.55 + 0.3 * Math.sin(u + seed) + 0.15 * Math.sin(u * 2.7 + seed * 3));
      pts.push(x, y);
    }
    pts.push(w + 20, h);
    // Haze just above the ridge, the hill, then a lit crest line and shaded folds.
    g.poly(pts).fill(color);
    for (let i = 2; i < pts.length - 4; i += 2) {
      g.moveTo(pts[i], pts[i + 1]).lineTo(pts[i + 2], pts[i + 3]);
    }
    g.stroke({ width: 2, color: 0xffffff, alpha: 0.12 });
    for (let k = 0; k < 6; k++) {
      const x = ((((k * 211 + seed * 97 - shift * 0.9) % (w + 200)) + w + 200) % (w + 200)) - 100;
      g.poly([
        x,
        base - amp * 0.4,
        x + amp * 0.8,
        base + amp * 0.6,
        x - amp * 0.3,
        base + amp * 0.7,
      ]).fill({ color: 0x000000, alpha: 0.06 });
    }
    for (let i = 0; i < 4; i++)
      g.rect(0, base + amp * (0.2 + i * 0.25), w + 20, h).fill({ color: 0x000000, alpha: 0.025 });
  }

  private drawTerrain(
    g: Graphics,
    s: FlightSession,
    sx: (x: number) => number,
    sy: (y: number) => number,
    x0: number,
    x1: number,
    S: number,
  ) {
    const sky = s.sky;
    const p = this.pal;
    const { height: h } = this.app.screen;
    const step = Math.max(4, 8 / S);
    const land: number[] = [];
    const end = Math.min(x1, sky.lakeStart);
    for (let x = x0; x <= end; x += step) land.push(sx(x), sy(groundAt(sky, x)));
    if (end >= x0) {
      land.push(sx(end), sy(groundAt(sky, end - 0.01)));
      land.push(sx(end), h + 10, sx(x0), h + 10);
      g.poly(land).fill(p.ground);
      // A darker line along the ground.
      for (let i = 2; i < land.length - 4; i += 2) {
        g.moveTo(land[i - 2], land[i - 1]).lineTo(land[i], land[i + 1]);
      }
      g.stroke({ width: 2, color: p.groundEdge });
    }

    // Trees on the hillsides.
    const grid = 38;
    for (let k = Math.floor(x0 / grid); k * grid < Math.min(x1, sky.fieldStart - 40); k++) {
      const x = k * grid + hash(k) * 20;
      if (x < 40 || hash(k + 1000) > 0.6) continue;
      const gy = groundAt(sky, x);
      const r = (5 + hash(k + 2000) * 5) * S + 2;
      g.circle(sx(x), sy(gy) - r * 0.8, r).fill(p.trees);
    }

    // Launch: prayer flags strung between two poles, and a tea stall.
    if (x0 < 60) {
      const a = sx(-140);
      const b = sx(-20);
      const top = sy(LAUNCH_ALT) - 40 * Math.max(S, 0.6);
      g.moveTo(a, sy(LAUNCH_ALT))
        .lineTo(a, top)
        .moveTo(b, sy(LAUNCH_ALT))
        .lineTo(b, top)
        .stroke({ width: 2, color: 0x5a3a1e });
      const n = 10;
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n;
        const fx = a + (b - a) * k;
        const fy = top + Math.sin(k * Math.PI) * 12;
        g.rect(fx - 3, fy, 6, 8).fill(PRAYER_FLAGS[i % PRAYER_FLAGS.length]);
      }
      const hx = sx(-260);
      const hy = sy(LAUNCH_ALT);
      const hw = 46 * Math.max(S, 0.6);
      g.rect(hx, hy - hw * 0.55, hw, hw * 0.55).fill(0xb88a54);
      g.poly([hx - 6, hy - hw * 0.55, hx + hw / 2, hy - hw, hx + hw + 6, hy - hw * 0.55]).fill(
        0x8a3b2a,
      );
    }

    // Landing field, target rings and a windsock.
    if (x1 > sky.fieldStart && x0 < sky.lakeStart + 50) {
      const fy = sy(FIELD_ALT);
      g.rect(sx(sky.fieldStart), fy - 1, (sky.lakeStart - sky.fieldStart) * S, 5).fill(p.field);
      const tx = sx(sky.targetX);
      const rings: [number, number][] = [
        [120, 0xffffff],
        [80, 0xd8332a],
        [45, 0xffffff],
        [18, 0xd8332a],
      ];
      for (const [r, c] of rings)
        g.ellipse(tx, fy + 1, r * S, Math.max(2, r * S * 0.08)).fill({ color: c, alpha: 0.9 });
      const wx = sx(sky.targetX - 180);
      const pole = 34 * Math.max(S, 0.6);
      g.moveTo(wx, fy)
        .lineTo(wx, fy - pole)
        .stroke({ width: 2, color: 0x666666 });
      const len = 6 + sky.wind * 6;
      const droop = (1 - Math.min(1, sky.wind / 3)) * 10;
      g.poly([
        wx,
        fy - pole,
        wx - len,
        fy - pole + 2 + droop,
        wx - len,
        fy - pole + 7 + droop,
        wx,
        fy - pole + 9,
      ]).fill(0xe86f2a);
    }

    // Phewa Lake, with a couple of doonga boats.
    if (x1 > sky.lakeStart) {
      const lx = sx(sky.lakeStart);
      const ly = sy(LAKE_ALT);
      g.rect(lx, ly, this.app.screen.width - lx + 10, h - ly + 10).fill(p.lake);
      for (let i = 0; i < 6; i++) {
        const rx = lx + 20 + i * 70 + Math.sin(this.realClock * 0.6 + i) * 6;
        g.rect(rx, ly + 6 + (i % 3) * 9, 26, 1.5).fill({ color: p.lakeShine, alpha: 0.6 });
      }
      const boats = [0xd8332a, 0x2a7fd8, 0xf2b705];
      boats.forEach((c, i) => {
        const bx = sx(sky.lakeStart + 160 + i * 230) + Math.sin(this.realClock * 0.4 + i) * 4;
        g.poly([bx - 16, ly - 1, bx + 16, ly - 1, bx + 11, ly + 5, bx - 11, ly + 5]).fill(c);
      });
    }
  }

  /** The next pooled sky picture (birds, clouds). */
  private skySprite(tex: Texture): Sprite {
    let sp = this.skyArt.children[this.nSky] as Sprite | undefined;
    if (!sp) {
      sp = new Sprite();
      sp.anchor.set(0.5);
      this.skyArt.addChild(sp);
    }
    this.nSky++;
    sp.texture = tex;
    sp.visible = true;
    sp.rotation = 0;
    return sp;
  }

  private sprite(p: SessionPilot): PilotSprite {
    let sp = this.sprites.get(p.id);
    if (sp && sp.colour === p.colour) return sp;
    if (sp) sp.box.destroy({ children: true });
    const box = new Container();
    const art = new Graphics();
    const c = CANOPIES[p.colour % CANOPIES.length];
    // Canopy: a curved wing, cells marked, lines down to the pilot.
    const W = 46;
    const top: number[] = [];
    const bottom: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI + (i / 12) * Math.PI;
      top.push(Math.cos(a) * W * 0.5, Math.sin(a) * 11 - 22);
      bottom.unshift(Math.cos(a) * W * 0.46, Math.sin(a) * 7 - 18);
    }
    art.poly([...top, ...bottom]).fill(c.main);
    for (let i = 1; i < 6; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      art
        .moveTo(Math.cos(a) * W * 0.46, Math.sin(a) * 7 - 18)
        .lineTo(Math.cos(a) * W * 0.5, Math.sin(a) * 11 - 22);
    }
    art.stroke({ width: 1.2, color: c.edge, alpha: 0.9 });
    for (const lx of [-0.42, -0.2, 0.2, 0.42]) art.moveTo(lx * W, -19).lineTo(0, 6);
    art.stroke({ width: 0.8, color: 0x333333, alpha: 0.7 });
    art.roundRect(-4, 4, 9, 9, 3).fill(0x2e2e3a);
    art.circle(1, 2, 3.2).fill(0xf0c8a0);
    box.addChild(art);
    if (this.art) {
      // Painted wing, tinted towards the pilot's own canopy colour so gliders
      // stay apart, with lines down to the painted pilot.
      art.clear();
      for (const lx of [-0.4, -0.18, 0.18, 0.4]) art.moveTo(lx * 50, -18).lineTo(0, 4);
      art.stroke({ width: 0.8, color: 0x333333, alpha: 0.7 });
      const wing = new Sprite(this.art.wing);
      wing.anchor.set(0.5);
      wing.scale.set(54 / this.art.wing.width);
      wing.y = -22;
      wing.tint = mixHex(c.main, 0xffffff, 0.35);
      const pilot = new Sprite(this.art.pilot);
      pilot.anchor.set(0.5, 0.2);
      pilot.scale.set(20 / this.art.pilot.height);
      pilot.y = 2;
      box.addChild(wing, pilot);
    }
    // A solid pill instead of a soft outline, so the name stays sharp on any sky.
    const label = new Container();
    const name = new Text({
      text: p.isYou ? "You" : p.name,
      style: {
        fontFamily: "system-ui, sans-serif",
        fontSize: 12,
        fontWeight: "700",
        fill: 0xffffff,
      },
    });
    name.anchor.set(0.5, 0.5);
    const tw = Math.ceil(name.width) + 10;
    const th = Math.ceil(name.height) + 2;
    const pill = new Graphics()
      .roundRect(-tw / 2, -th, tw, th, th / 2)
      .fill({ color: 0x111111, alpha: p.isYou ? 0.78 : 0.6 });
    if (p.isYou)
      pill.roundRect(-tw / 2, -th, tw, th, th / 2).stroke({ width: 1.5, color: p.colour });
    name.position.set(0, Math.round(-th / 2));
    label.addChild(pill, name);
    this.pilotsLayer.addChild(box, label);
    sp = { box, art, label, colour: p.colour };
    this.sprites.set(p.id, sp);
    return sp;
  }

  private drawPilots(
    s: FlightSession,
    sx: (x: number) => number,
    sy: (y: number) => number,
    S: number,
  ) {
    const pilots = s.pilots();
    const live = new Set(pilots.map((p) => p.id));
    for (const [id, sp] of this.sprites) {
      if (!live.has(id)) {
        sp.box.destroy({ children: true });
        sp.label.destroy({ children: true });
        this.sprites.delete(id);
      }
    }
    const k = Math.max(0.75, Math.min(1.25, S * 1.6));
    for (const p of pilots) {
      const sp = this.sprite(p);
      let X = sx(p.x);
      let Y = sy(p.y);
      let rot = 0;
      let flip = 1;
      if (p.landed) {
        rot = 1.25;
        Y -= 4;
      } else if (p.control === CIRCLE) {
        const a = this.realClock * 2.4 + p.turnPhase;
        X += Math.cos(a) * 16 * k;
        flip = Math.sin(a) >= 0 ? 1 : -1;
        rot = Math.cos(a) * 0.35;
      } else if (p.control === SPEED) {
        rot = 0.14;
      }
      if (p.isYou && s.me.ruffled > 0) rot += Math.sin(this.realClock * 30) * 0.4;
      sp.box.position.set(X, Y);
      sp.box.rotation = rot;
      sp.box.scale.set(k * flip, k);
      sp.box.alpha = p.isYou ? 1 : 0.85;
      sp.label.position.set(Math.round(X), Math.round(Y - 36 * k));
      sp.label.visible = !p.landed || p.isYou;
      sp.label.alpha = p.isYou ? 1 : 0.8;
      if (p.isYou) {
        sp.box.parent?.addChild(sp.box);
        sp.label.parent?.addChild(sp.label);
      }
    }
    // Two gliders side by side made their name tags pile up into a blur:
    // hide any other tag that would sit on top of yours.
    const mine = pilots.find((p) => p.isYou);
    const myTag = mine ? this.sprites.get(mine.id)?.label : undefined;
    if (myTag?.visible) {
      for (const p of pilots) {
        if (p.isYou) continue;
        const tag = this.sprites.get(p.id)?.label;
        if (tag && Math.abs(tag.x - myTag.x) < 70 && Math.abs(tag.y - myTag.y) < 20)
          tag.visible = false;
      }
    }
  }

  private drawOverlay(o: Graphics, s: FlightSession, me: SessionPilot, w: number, h: number) {
    const sky = s.sky;
    // Whiteout inside a cloud.
    if (s.me.inCloud) o.rect(0, 0, w, h).fill({ color: 0xffffff, alpha: 0.6 });

    // Course strip along the top: ground profile, target, everyone.
    const mx = 12;
    const my = 10;
    const mw = w - 24;
    const mh = 30;
    o.roundRect(mx, my, mw, mh, 8).fill({ color: 0x000000, alpha: 0.25 });
    const from = -300;
    const to = sky.lakeStart + 400;
    const fx = (x: number) => mx + ((x - from) / (to - from)) * mw;
    const fy = (y: number) => my + mh - 4 - ((y - LAKE_ALT) / (2200 - LAKE_ALT)) * (mh - 8);
    const pts: number[] = [fx(from), my + mh];
    for (let x = from; x <= to; x += (to - from) / 120) pts.push(fx(x), fy(groundAt(sky, x)));
    pts.push(fx(to), my + mh);
    o.poly(pts).fill({ color: this.pal.ground, alpha: 0.9 });
    o.rect(
      fx(sky.lakeStart),
      fy(LAKE_ALT),
      fx(to) - fx(sky.lakeStart),
      my + mh - fy(LAKE_ALT),
    ).fill(this.pal.lake);
    o.moveTo(fx(sky.targetX), fy(FIELD_ALT))
      .lineTo(fx(sky.targetX), my + 4)
      .stroke({ width: 1.5, color: 0xd8332a });
    for (const th of sky.thermals)
      o.circle(fx(th.x), fy(th.top), 2).fill({ color: 0xffffff, alpha: 0.7 });
    for (const p of s.pilots()) {
      const c = CANOPIES[p.colour % CANOPIES.length].main;
      o.circle(fx(p.x), Math.max(my + 3, fy(p.y)), p.isYou ? 4 : 3).fill(c);
      if (p.isYou)
        o.circle(fx(p.x), Math.max(my + 3, fy(p.y)), 4).stroke({ width: 1.5, color: 0xffffff });
    }

    // Countdown.
    const secs = (-s.clock * STEP_MS) / 1000;
    if (secs > 0) this.big.text = String(Math.ceil(secs));
    else if (secs > -1.2) this.big.text = "Launch!";
    else this.big.text = "";
    this.big.position.set(w / 2, h * 0.4);
    void me;
  }
}
