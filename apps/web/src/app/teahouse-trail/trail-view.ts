/**
 * PixiJS drawing for Teahouse Trail: a mountainside with a zigzag trail from
 * the roadhead bazaar up to the glacier, your lodges at the stops, porters
 * carrying doko baskets, trekkers, weather and the day turning to night.
 * It knows nothing about the rules beyond reading the game state. Colours
 * come from the current theme (see look.ts).
 */

import {
  beds,
  type GameState,
  type Lodge,
  porterPosition,
  STOPS,
  seasonOf,
} from "@khelghar/teahouse-trail";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, type Texture } from "pixi.js";
import { loadArtAnims } from "@/lib/art/images";
import { luminance, mix, seasonal, type TrailLook, trailLook } from "./look";

export interface TrailFrame {
  state: GameState;
  /** 0 at dawn, 1 at the next dawn. */
  dayFrac: number;
  /** Selected stop (lodge index = stop index), or null. */
  selected: number | null;
}

/** Roadhead, then the five stops, in 0..1 of the canvas. */
const ANCHORS: [number, number][] = [
  [0.07, 0.93],
  [0.25, 0.83],
  [0.53, 0.72],
  [0.31, 0.585],
  [0.6, 0.465],
  [0.84, 0.355],
];

const SAMPLES = 24;

function hash(n: number) {
  let x = Math.imul(n ^ 0x5bd1e995, 0x27d4eb2d);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

export class TrailView {
  private app = new Application();
  private back = new Graphics();
  private lodgesG = new Graphics();
  private dyn = new Graphics();
  private labels = new Container();
  /** Trekker and porter pictures (lib/art/images.ts), pooled frame to frame. */
  private walkers = new Container();
  private walkerArt: { trekker: Texture[]; porter: Texture[] } | null = null;
  private walkerCount = 0;
  private ready = false;
  private destroyed = false;
  private clock = 0;
  private w = 0;
  private h = 0;
  private u = 1;
  private look: TrailLook;
  private path: { x: number; y: number }[][] = [];
  private stops: { x: number; y: number }[] = [];
  private backKey = "";
  private lodgeKey = "";

  constructor(
    private theme: Theme,
    private getFrame: () => TrailFrame,
    private onPick: (stop: number) => void,
  ) {
    this.look = trailLook(theme);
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
    this.app.canvas.style.touchAction = "manipulation";
    this.app.canvas.style.display = "block";
    this.app.stage.addChild(this.back, this.lodgesG, this.walkers, this.dyn, this.labels);
    this.app.stage.eventMode = "static";
    this.app.stage.on("pointertap", (e) => this.pick(e.global.x, e.global.y));
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
    void loadArtAnims("teahouse-trail", ["trekker", "porter"] as const).then((a) => {
      if (!this.destroyed && a.trekker && a.porter)
        this.walkerArt = { trekker: a.trekker, porter: a.porter };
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
    this.look = trailLook(theme);
    this.backKey = "";
    this.lodgeKey = "";
  }

  private layout() {
    this.w = this.app.screen.width;
    this.h = this.app.screen.height;
    this.app.stage.hitArea = this.app.screen;
    this.u = Math.min(this.w, this.h * 1.5) / 100;
    const pts = ANCHORS.map(([x, y]) => ({ x: x * this.w, y: y * this.h }));
    this.stops = pts;
    // A Catmull-Rom curve through the anchors, with a little zig on each leg.
    this.path = [];
    for (let k = 0; k < pts.length - 1; k++) {
      const p0 = pts[Math.max(0, k - 1)],
        p1 = pts[k],
        p2 = pts[k + 1],
        p3 = pts[Math.min(pts.length - 1, k + 2)];
      const seg: { x: number; y: number }[] = [];
      for (let i = 0; i <= SAMPLES; i++) {
        const t = i / SAMPLES;
        const t2 = t * t,
          t3 = t2 * t;
        const cr = (a: number, b: number, c: number, d: number) =>
          0.5 *
          (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        const wig = Math.sin(t * Math.PI * 2) * this.u * 1.2 * (k % 2 ? 1 : -1);
        seg.push({ x: cr(p0.x, p1.x, p2.x, p3.x) + wig, y: cr(p0.y, p1.y, p2.y, p3.y) });
      }
      this.path.push(seg);
    }
    this.backKey = "";
    this.lodgeKey = "";
  }

  /** A point on the trail: 0 is the roadhead, 1 the first stop, 5 the glacier. */
  private at(t: number) {
    const max = this.path.length;
    const c = Math.max(0, Math.min(max, t));
    const k = Math.min(max - 1, Math.floor(c));
    const local = (c - k) * SAMPLES;
    const i = Math.min(SAMPLES - 1, Math.floor(local));
    const f = local - i;
    const a = this.path[k][i],
      b = this.path[k][i + 1];
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  private pick(x: number, y: number) {
    let best = -1;
    let bestD = this.u * 9;
    for (let s = 0; s < STOPS.length; s++) {
      const p = this.stops[s + 1];
      const d = Math.hypot(p.x - x, p.y - this.u * 2 - y);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    if (best >= 0) this.onPick(best);
  }

  private tick(dt: number) {
    if (!this.ready || this.w === 0) return;
    this.clock += dt;
    const frame = this.getFrame();
    const s = frame.state;
    if (!s) return;
    const season = seasonOf(s.day);
    const bk = [
      this.theme.id,
      season,
      s.weather,
      s.snowClosed?.from ?? -1,
      s.landslideDays > 0,
      this.w,
      this.h,
    ].join("|");
    if (bk !== this.backKey) {
      this.backKey = bk;
      this.drawBack(s);
    }
    const lk = [
      this.theme.id,
      this.w,
      this.h,
      frame.selected,
      s.lodges.length,
      season,
      s.lodges
        .map((l) => `${l.rooms}${l.kitchen}${l.shower}${l.comfort}${l.rating.toFixed(1)}`)
        .join(","),
      s.cash >= (STOPS[s.lodges.length]?.lodgeCost ?? Infinity),
    ].join("|");
    if (lk !== this.lodgeKey) {
      this.lodgeKey = lk;
      this.drawLodges(s, frame.selected);
    }
    this.drawDyn(frame);
  }

  // ------------------------------------------------------------ background

  private drawBack(s: GameState) {
    const g = this.back.clear();
    const L = this.look;
    const season = seasonOf(s.day);
    const sz = seasonal(L, season, s.weather);
    const { w, h, u } = this;

    // Sky.
    const bands = 28;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (i * h * 0.62) / bands, w, (h * 0.62) / bands + 1).fill(
        mix(sz.skyTop, sz.skyLow, i / (bands - 1)),
      );
    }
    g.rect(0, h * 0.62, w, h * 0.38).fill(sz.skyLow);
    if (L.stars) {
      for (let i = 0; i < 70; i++)
        g.circle(hash(i) * w, hash(i + 99) * h * 0.4, hash(i + 7) * 1.2 + 0.3).fill({
          color: L.sun,
          alpha: 0.6,
        });
    }
    if (s.weather === "clear" || s.weather === "cloudy") {
      g.circle(w * 0.16, h * 0.14, u * 4).fill({ color: L.sun, alpha: 0.9 });
      g.circle(w * 0.16, h * 0.14, u * 6.5).fill({ color: L.sun, alpha: 0.15 });
    }

    // The big peaks.
    const peaks: [number, number][] = [
      [-0.05, 0.42],
      [0.06, 0.24],
      [0.14, 0.3],
      [0.24, 0.12],
      [0.33, 0.27],
      [0.43, 0.17],
      [0.52, 0.3],
      [0.63, 0.08],
      [0.72, 0.22],
      [0.8, 0.15],
      [0.9, 0.27],
      [0.97, 0.13],
      [1.05, 0.3],
      [1.05, 0.5],
      [-0.05, 0.5],
    ];
    g.poly(peaks.flatMap(([x, y]) => [x * w, y * h])).fill(L.peaks);
    // Shaded faces and snow caps.
    for (let i = 1; i < peaks.length - 3; i++) {
      const [x, y] = peaks[i];
      const [nx, ny] = peaks[i + 1];
      if (y < ny) {
        g.poly([x * w, y * h, nx * w, ny * h, (x + 0.02) * w, 0.45 * h]).fill({
          color: L.peakShade,
          alpha: 0.55,
        });
        const cap = sz.snowLine * (0.45 - y) * h;
        const [px, py] = peaks[i - 1];
        const lx = x + ((px - x) * cap) / ((py - y) * h || 1);
        const rx = x + ((nx - x) * cap) / ((ny - y) * h || 1);
        g.poly([
          x * w,
          y * h,
          rx * w,
          y * h + cap,
          (x + 0.005) * w,
          y * h + cap * 0.7,
          lx * w,
          y * h + cap,
        ]).fill(L.snow);
      }
    }

    // Ridges and ground.
    const ridge = (base: number, amp: number, seed: number, color: number) => {
      const pts: number[] = [0, h];
      for (let i = 0; i <= 24; i++) {
        const x = (i / 24) * w;
        const y =
          h * (base + Math.sin(i * 0.9 + seed) * amp + Math.sin(i * 2.3 + seed * 2) * amp * 0.4);
        pts.push(x, y);
      }
      pts.push(w, h);
      g.poly(pts).fill(color);
    };
    // Valley haze between the far peaks and each ridge.
    const haze = (from: number) => {
      for (let i = 0; i < 6; i++)
        g.rect(0, h * (from - 0.02 * i), w, h * 0.12).fill({ color: sz.skyLow, alpha: 0.05 });
    };
    haze(0.42);
    ridge(0.4, 0.03, 1, sz.ridgeFar);
    haze(0.5);
    ridge(0.5, 0.035, 4, sz.ridgeNear);
    // The slope the trail climbs: high on the right, low on the left.
    g.poly([
      0,
      h,
      0,
      h * 0.74,
      w * 0.2,
      h * 0.68,
      w * 0.45,
      h * 0.56,
      w * 0.7,
      h * 0.4,
      w,
      h * 0.3,
      w,
      h,
    ]).fill(sz.ground);
    // Tufts of grass and stones on the slope.
    for (let i = 0; i < 90; i++) {
      const x = hash(i * 13 + 5) * w;
      const yTop = h * (0.74 - (x / w) * 0.44);
      const y = yTop + hash(i * 17 + 3) * (h - yTop);
      if (this.nearTrail(x, y, u * 1.5)) continue;
      if (i % 5 === 0) g.ellipse(x, y, u * 0.6, u * 0.3).fill({ color: L.stoneShade, alpha: 0.35 });
      else
        g.moveTo(x - u * 0.4, y)
          .lineTo(x - u * 0.2, y - u * 0.7)
          .moveTo(x, y)
          .lineTo(x + u * 0.1, y - u * 0.9)
          .moveTo(x + u * 0.4, y)
          .lineTo(x + u * 0.5, y - u * 0.6);
    }
    g.stroke({ width: Math.max(1, u * 0.15), color: mix(sz.ground, 0x000000, 0.25), alpha: 0.4 });
    // Terraced fields low down.
    for (let i = 0; i < 7; i++) {
      const y = h * (0.86 + i * 0.022);
      g.moveTo(w * (0.3 + i * 0.02), y)
        .bezierCurveTo(w * 0.5, y - h * 0.02, w * 0.75, y - h * 0.03, w * 1.02, y - h * 0.05)
        .stroke({ width: u * 0.9, color: sz.terrace, alpha: 0.9 });
    }
    // Trees: pines in the middle band, rhododendrons in spring.
    for (let i = 0; i < 46; i++) {
      const x = hash(i * 3 + 1) * w;
      const yMin = h * (0.62 - (x / w) * 0.22);
      const y = yMin + hash(i * 3 + 2) * h * 0.2;
      if (this.nearTrail(x, y, u * 4)) continue;
      const r = u * (0.9 + hash(i) * 0.8);
      if (y > h * 0.8) continue;
      g.ellipse(x + r * 0.5, y + r * 0.15, r * 1.1, r * 0.35).fill({
        color: 0x000000,
        alpha: 0.18,
      });
      g.poly([x, y - r * 2.6, x - r, y, x + r, y]).fill(L.pine);
      // Sunlit left side of the pine.
      g.poly([x, y - r * 2.6, x - r, y, x - r * 0.1, y]).fill({ color: 0xffffff, alpha: 0.08 });
      if (season === "winter")
        g.poly([x, y - r * 2.6, x - r * 0.45, y - r * 1.4, x + r * 0.45, y - r * 1.4]).fill({
          color: L.snow,
          alpha: 0.85,
        });
      if (season === "spring" && i % 2 === 0) {
        // A rhododendron bush in flower beside the pine.
        const bx = x + r * 1.4;
        g.ellipse(bx, y - r * 0.4, r * 0.9, r * 0.55).fill(mix(L.pine, L.ridgeNear, 0.4));
        for (let k = 0; k < 5; k++)
          g.circle(
            bx + (hash(i * 7 + k) - 0.5) * r * 1.4,
            y - r * 0.4 + (hash(i * 11 + k) - 0.5) * r * 0.7,
            r * 0.18,
          ).fill(L.rhodo);
      }
    }

    // The trail itself.
    for (const seg of this.path) {
      g.moveTo(seg[0].x, seg[0].y);
      for (const p of seg) g.lineTo(p.x, p.y);
      g.stroke({ width: u * 1.6, color: L.trailEdge, cap: "round", join: "round" });
      g.moveTo(seg[0].x, seg[0].y);
      for (const p of seg) g.lineTo(p.x, p.y);
      g.stroke({ width: u * 0.9, color: L.trail, cap: "round", join: "round" });
    }

    // Roadhead bazaar.
    const rb = this.stops[0];
    for (let i = 0; i < 4; i++) {
      const x = rb.x - u * 4 + i * u * 2.6;
      const y = rb.y + (i % 2) * u * 0.8;
      g.rect(x, y - u * 2, u * 2.3, u * 2).fill(mix(L.stone, L.plot, 0.3));
      g.poly([x - u * 0.3, y - u * 2, x + u * 1.15, y - u * 3, x + u * 2.6, y - u * 2]).fill(
        L.roofs[(i + 2) % L.roofs.length],
      );
    }

    // Neighbours' houses at each stop.
    for (let sIdx = 0; sIdx < STOPS.length; sIdx++) {
      const p = this.stops[sIdx + 1];
      for (let k = 0; k < 2; k++) {
        const dx = (k ? 1 : -1) * u * (7 + hash(sIdx * 5 + k) * 2);
        const x = p.x + dx;
        const y = p.y + u * (k ? -1.6 : 1.2);
        g.rect(x - u * 1.4, y - u * 1.8, u * 2.8, u * 1.8).fill(mix(L.stone, L.ground, 0.35));
        g.poly([x - u * 1.8, y - u * 1.8, x, y - u * 2.9, x + u * 1.8, y - u * 1.8]).fill(
          mix(L.roofs[(sIdx + k + 1) % L.roofs.length], L.peaks, 0.45),
        );
      }
    }

    // Trouble on the trail.
    if (s.landslideDays > 0) {
      const p = this.at(0.6);
      for (let i = 0; i < 9; i++)
        g.circle(
          p.x + (hash(i) - 0.5) * u * 4,
          p.y + (hash(i + 4) - 0.5) * u * 1.6,
          u * (0.4 + hash(i + 8) * 0.6),
        ).fill(mix(L.trailEdge, L.stoneShade, 0.5));
    }
    if (s.snowClosed) {
      const p = this.at(s.snowClosed.from + 0.6);
      g.ellipse(p.x, p.y, u * 3, u * 1.1).fill(L.snow);
      g.moveTo(p.x - u, p.y - u * 2.2)
        .lineTo(p.x + u, p.y - u * 0.2)
        .stroke({ width: u * 0.45, color: L.bad });
      g.moveTo(p.x + u, p.y - u * 2.2)
        .lineTo(p.x - u, p.y - u * 0.2)
        .stroke({ width: u * 0.45, color: L.bad });
    }
  }

  private nearTrail(x: number, y: number, r: number) {
    for (const seg of this.path)
      for (const p of seg) if (Math.abs(p.x - x) < r && Math.abs(p.y - y) < r) return true;
    for (const p of this.stops)
      if (Math.abs(p.x - x) < r * 3 && Math.abs(p.y - y) < r * 2) return true;
    return false;
  }

  // ------------------------------------------------------------ lodges

  private drawLodges(s: GameState, selected: number | null) {
    const g = this.lodgesG.clear();
    for (const c of this.labels.removeChildren()) c.destroy();
    const L = this.look;
    const { u } = this;
    const winter = seasonOf(s.day) === "winter";
    const font = this.theme.fonts.body;
    const outline = luminance(L.text) > 140 ? 0x1a140f : 0xffffff;
    const nextStop = s.lodges.length;

    for (let stop = 0; stop < STOPS.length; stop++) {
      const p = this.stops[stop + 1];
      const lodge = s.lodges[stop];
      if (selected === stop) {
        g.ellipse(p.x, p.y + u * 0.3, u * 8, u * 2.4).fill({ color: L.select, alpha: 0.35 });
        g.ellipse(p.x, p.y + u * 0.3, u * 8, u * 2.4).stroke({ width: u * 0.3, color: L.select });
      }
      if (lodge) {
        this.drawLodge(g, p.x, p.y, lodge, winter);
      } else {
        // Empty plot.
        g.ellipse(p.x, p.y, u * 4, u * 1.2).fill({ color: L.plot, alpha: 0.55 });
        g.rect(p.x - u * 0.2, p.y - u * 3, u * 0.4, u * 3).fill(L.wood);
        if (stop === nextStop) {
          g.roundRect(p.x - u * 1.6, p.y - u * 4.6, u * 3.2, u * 2, u * 0.4).fill(
            s.cash >= STOPS[stop].lodgeCost ? L.good : L.plot,
          );
        }
      }

      const name = lodge ? lodge.name : STOPS[stop].name;
      const sub = lodge
        ? `★ ${lodge.rating.toFixed(1)} · ${beds(lodge)} beds`
        : stop === nextStop
          ? "Open a lodge here"
          : `${STOPS[stop].altitude.toLocaleString("en-US")} m`;
      const t1 = new Text({
        text: name,
        style: {
          fontFamily: font,
          fontSize: Math.max(10, u * 1.55),
          fill: L.text,
          fontWeight: "700",
          stroke: { color: outline, width: Math.max(2, u * 0.45), join: "round" },
        },
      });
      const t2 = new Text({
        text: sub,
        style: {
          fontFamily: font,
          fontSize: Math.max(9, u * 1.3),
          fill: L.text,
          stroke: { color: outline, width: Math.max(2, u * 0.4), join: "round" },
        },
      });
      t1.anchor.set(0.5, 0);
      t2.anchor.set(0.5, 0);
      t1.position.set(p.x, p.y + u * 1.2);
      t2.position.set(p.x, p.y + u * 1.2 + t1.height);
      this.labels.addChild(t1, t2);
    }
  }

  private lodgeBox(lodge: Lodge) {
    const { u } = this;
    const wide = u * (6 + Math.min(lodge.rooms, 6) * 0.8);
    const tall = lodge.rooms > 5 ? u * 5.6 : u * 3.4;
    return { wide, tall };
  }

  private drawLodge(g: Graphics, x: number, y: number, lodge: Lodge, winter: boolean) {
    const L = this.look;
    const { u } = this;
    const { wide, tall } = this.lodgeBox(lodge);
    const left = x - wide / 2;
    const top = y - tall;
    // Annex with attached bathrooms.
    if (lodge.comfort >= 2) {
      g.rect(left + wide - u * 0.5, y - u * 2.2, u * 2.8, u * 2.2).fill(L.stoneShade);
      g.poly([
        left + wide - u * 0.8,
        y - u * 2.2,
        left + wide + u * 1,
        y - u * 3.2,
        left + wide + u * 2.6,
        y - u * 2.2,
      ]).fill(L.roofs[lodge.stop]);
    }
    // Stone walls.
    g.rect(left, top, wide, tall).fill(L.stone);
    for (let r = 1; r < tall / (u * 0.9); r++) {
      g.moveTo(left, top + r * u * 0.9)
        .lineTo(left + wide, top + r * u * 0.9)
        .stroke({ width: Math.max(0.5, u * 0.08), color: L.stoneShade, alpha: 0.5 });
    }
    g.rect(left, top, wide, tall).stroke({ width: Math.max(1, u * 0.15), color: L.stoneShade });
    // Windows (blue frames, like the trail lodges).
    const rows = lodge.rooms > 5 ? 2 : 1;
    const perRow = Math.min(lodge.rooms, 5);
    for (let r = 0; r < rows; r++) {
      const n = r === 0 ? perRow : lodge.rooms - 5;
      for (let i = 0; i < n; i++) {
        const wx = left + (wide * (i + 0.5)) / Math.max(n, 1) - u * 0.55;
        const wy = top + u * 0.7 + r * u * 2.2;
        g.rect(wx - u * 0.12, wy - u * 0.12, u * 1.34, u * 1.24).fill(L.roofs[0]);
        g.rect(wx, wy, u * 1.1, u * 1).fill(L.window);
      }
    }
    // Door.
    g.rect(x - u * 0.65, y - u * 1.7, u * 1.3, u * 1.7).fill(L.wood);
    // Roof.
    const roof = L.roofs[lodge.stop % L.roofs.length];
    g.poly([left - u * 0.8, top, x, top - u * 2.4, left + wide + u * 0.8, top]).fill(roof);
    g.poly([left - u * 0.8, top, x, top - u * 2.4, x, top]).fill({ color: 0x000000, alpha: 0.12 });
    if (winter)
      g.poly([
        left - u * 0.4,
        top - u * 0.3,
        x,
        top - u * 2.3,
        left + wide + u * 0.4,
        top - u * 0.3,
        x,
        top - u * 1.6,
      ]).fill({ color: L.snow, alpha: 0.9 });
    // Chimney.
    g.rect(left + wide * 0.72, top - u * 2.2, u * 0.8, u * 1.6).fill(L.stoneShade);
    // Solar heater or gas bottles.
    if (lodge.shower === 1) {
      g.poly([
        left + wide * 0.15,
        top - u * 0.5,
        left + wide * 0.38,
        top - u * 1.6,
        left + wide * 0.42,
        top - u * 1.3,
        left + wide * 0.2,
        top - u * 0.2,
      ]).fill(0x2b4a7a);
    } else if (lodge.shower === 2) {
      for (let i = 0; i < 2; i++)
        g.roundRect(left - u * 1.4 + i * u * 0.8, y - u * 1.6, u * 0.7, u * 1.6, u * 0.3).fill(
          L.bad,
        );
    }
    // Kitchen sign.
    if (lodge.kitchen >= 1) {
      g.rect(left + u * 0.4, y - u * 1.4, u * 1.6, u * 0.9).fill(L.wood);
      g.rect(left + u * 0.55, y - u * 1.25, u * 1.3, u * 0.6).fill(L.windowLit);
    }
    // Prayer flags from the roof to a pole.
    const poleX = left + wide + u * (lodge.comfort >= 2 ? 4.2 : 2);
    g.rect(poleX - u * 0.12, top - u * 3, u * 0.24, tall + u * 3).fill(L.wood);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const fx = x + (poleX - x) * t;
      const fy = top - u * 2.4 + u * 0.6 * t + Math.sin(t * Math.PI) * u * 0.8;
      g.rect(fx - u * 0.35, fy, u * 0.7, u * 0.8).fill(L.flags[i % L.flags.length]);
    }
  }

  // ------------------------------------------------------------ moving things

  /** Place one walking picture; frames step with `phase`. */
  private walker(frames: Texture[], x: number, y: number, phase: number, flip: boolean) {
    let sp = this.walkers.children[this.walkerCount] as Sprite | undefined;
    if (!sp) {
      sp = new Sprite();
      sp.anchor.set(0.5, 1);
      this.walkers.addChild(sp);
    }
    this.walkerCount++;
    const tex = frames[Math.floor(Math.abs(phase)) % frames.length];
    sp.texture = tex;
    const k = (this.u * 3.4) / tex.height;
    sp.scale.set(flip ? -k : k, k);
    sp.position.set(x, y);
    sp.visible = true;
  }

  private drawDyn(frame: TrailFrame) {
    const g = this.dyn.clear();
    this.walkerCount = 0;
    const L = this.look;
    const { w, h, u } = this;
    const s = frame.state;
    const f = frame.dayFrac;
    const time = this.clock / 1000;
    const season = seasonOf(s.day);
    const dusk =
      f < 0.62
        ? 0
        : f < 0.8
          ? ((f - 0.62) / 0.18) * 0.45
          : f < 0.92
            ? 0.45
            : 0.45 * (1 - (f - 0.92) / 0.08);
    const night = dusk > 0.15;

    // Clouds.
    const clouds = s.weather === "clear" ? 2 : s.weather === "cloudy" ? 5 : 7;
    for (let i = 0; i < clouds; i++) {
      const x = ((hash(i + 40) * w + time * u * (0.6 + hash(i) * 0.8)) % (w + u * 30)) - u * 15;
      const y = h * (0.06 + hash(i + 50) * 0.28);
      const r = u * (3 + hash(i + 60) * 3);
      const c =
        s.weather === "rain" || s.weather === "storm" ? mix(L.cloud, 0x6a707a, 0.45) : L.cloud;
      g.ellipse(x, y, r * 2, r * 0.7).fill({ color: c, alpha: 0.75 });
      g.ellipse(x + r * 0.8, y - r * 0.35, r * 1.2, r * 0.6).fill({ color: c, alpha: 0.75 });
    }

    // Dashain kites in autumn.
    if (season === "autumn" && (s.weather === "clear" || s.weather === "cloudy")) {
      for (let i = 0; i < 3; i++) {
        const kx = w * (0.3 + i * 0.22) + Math.sin(time * 0.7 + i) * u * 2;
        const ky = h * (0.18 + i * 0.05) + Math.cos(time * 0.9 + i * 2) * u * 1.5;
        const k = u * 1.2;
        g.poly([kx, ky - k, kx + k * 0.8, ky, kx, ky + k, kx - k * 0.8, ky]).fill(
          L.jackets[i % L.jackets.length],
        );
        g.moveTo(kx, ky + k)
          .quadraticCurveTo(kx - u * 2, ky + u * 6, kx - u * 6, h * 0.62)
          .stroke({ width: 0.8, color: L.muted, alpha: 0.5 });
      }
    }

    // Trekkers walking up (and some coming down) during the day.
    if (!night) {
      const n = Math.min(16, Math.round(s.trekkersToday * 0.8));
      for (let i = 0; i < n; i++) {
        const seed = s.day * 31 + i;
        const goal = 1 + Math.floor(hash(seed) * (s.snowClosed ? s.snowClosed.from : 5));
        const down = hash(seed + 3) < 0.3;
        const start = 0.02 + hash(seed + 5) * 0.25;
        const prog = Math.max(0, Math.min(1, (f - start) / 0.5));
        const t = down ? goal - prog * Math.max(0.6, goal - 1) : 0.05 + prog * (goal - 0.05);
        if (prog >= 1 && !down) continue;
        const p = this.at(t);
        const off = (hash(seed + 9) - 0.5) * u * 0.8;
        if (this.walkerArt)
          this.walker(this.walkerArt.trekker, p.x + off, p.y, (time + i) * 5, down);
        else this.drawTrekker(g, p.x + off, p.y, L.jackets[i % L.jackets.length], time + i);
      }
    }

    // Porters.
    let idleAtRoadhead = 0;
    for (const p of s.porters) {
      if (p.phase === "home") continue;
      let pos: { x: number; y: number };
      if (p.phase === "idle") {
        const r = this.stops[0];
        pos = { x: r.x + u * 3 + idleAtRoadhead * u * 1.7, y: r.y - u * 0.4 };
        idleAtRoadhead++;
      } else {
        pos = this.at(porterPosition(p, f));
      }
      const loaded = p.phase === "up";
      if (this.walkerArt)
        this.walker(
          this.walkerArt.porter,
          pos.x,
          pos.y,
          p.phase === "idle" ? 0 : (time * 6 + p.id) * 0.8,
          !loaded,
        );
      else this.drawPorter(g, pos.x, pos.y, loaded, p.phase === "idle" ? 0 : time * 6 + p.id);
    }
    this.walkers.children.forEach((c, i) => (c.visible = i < this.walkerCount));

    // Smoke from busy lodges, lit windows at night.
    s.lodges.forEach((l, i) => {
      const p = this.stops[l.stop + 1];
      const { wide, tall } = this.lodgeBox(l);
      const left = p.x - wide / 2;
      const top = p.y - tall;
      const guests = l.last ? l.last.backpackers + l.last.comfort + l.last.group : 0;
      if (guests > 0 || f < 0.2) {
        for (let k = 0; k < 4; k++) {
          const ph = (time * 0.35 + k / 4 + i * 0.13) % 1;
          g.circle(
            left + wide * 0.72 + u * 0.4 + Math.sin(ph * 6 + k) * u * 0.6,
            top - u * 2.4 - ph * u * 5,
            u * (0.5 + ph * 1.1),
          ).fill({ color: L.smoke, alpha: 0.5 * (1 - ph) });
        }
      }
      if (night && guests > 0) {
        const rows = l.rooms > 5 ? 2 : 1;
        const perRow = Math.min(l.rooms, 5);
        let lit = Math.min(l.rooms, Math.ceil(guests / 2));
        for (let r = 0; r < rows && lit > 0; r++) {
          const cnt = r === 0 ? perRow : l.rooms - 5;
          for (let k = 0; k < cnt && lit > 0; k++, lit--) {
            const wx = left + (wide * (k + 0.5)) / Math.max(cnt, 1) - u * 0.55;
            const wy = top + u * 0.7 + r * u * 2.2;
            g.rect(wx, wy, u * 1.1, u * 1).fill(L.windowLit);
            g.circle(wx + u * 0.55, wy + u * 0.5, u * 1.6).fill({
              color: L.windowLit,
              alpha: 0.12,
            });
          }
        }
      }
    });

    // Night falls.
    if (dusk > 0) {
      g.rect(0, 0, w, h).fill({ color: L.dusk, alpha: dusk });
      if (night) {
        // Re-light windows over the dark.
        s.lodges.forEach((l) => {
          const guests = l.last ? l.last.backpackers + l.last.comfort + l.last.group : 0;
          if (guests === 0) return;
          const p = this.stops[l.stop + 1];
          g.circle(p.x, p.y - u * 1.5, u * 4).fill({
            color: L.windowLit,
            alpha: 0.12 * (dusk / 0.45),
          });
        });
      }
    }

    // Weather.
    if (s.weather === "rain" || (s.weather === "storm" && season === "monsoon")) {
      const n = s.weather === "storm" ? 140 : 80;
      for (let i = 0; i < n; i++) {
        const x = (hash(i) * w + time * u * 6) % w;
        const y = (hash(i + 500) * h + time * h * 0.9) % h;
        g.moveTo(x, y)
          .lineTo(x - u * 0.5, y + u * 2)
          .stroke({ width: Math.max(1, u * 0.12), color: L.rain, alpha: 0.6 });
      }
    } else if (s.weather === "snow" || s.weather === "storm") {
      const n = s.weather === "storm" ? 160 : 70;
      for (let i = 0; i < n; i++) {
        const x =
          (hash(i) * w + Math.sin(time + i) * u * 2 + (s.weather === "storm" ? time * u * 8 : 0)) %
          w;
        const y = (hash(i + 500) * h + time * h * 0.12) % h;
        g.circle(x, y, u * (0.2 + hash(i + 9) * 0.3)).fill({ color: 0xffffff, alpha: 0.85 });
      }
    }
  }

  private drawTrekker(g: Graphics, x: number, y: number, jacket: number, phase: number) {
    const L = this.look;
    const u = this.u;
    const bob = Math.abs(Math.sin(phase * 5)) * u * 0.15;
    g.rect(x - u * 0.25, y - u * 0.9, u * 0.18, u * 0.9).fill(L.porterCloth);
    g.rect(x + u * 0.07, y - u * 0.9, u * 0.18, u * 0.9).fill(L.porterCloth);
    g.roundRect(x - u * 0.45, y - u * 2.1 - bob, u * 0.9, u * 1.3, u * 0.2).fill(jacket);
    g.roundRect(x - u * 0.85, y - u * 2.2 - bob, u * 0.5, u * 1.1, u * 0.15).fill(
      mix(jacket, 0x000000, 0.35),
    );
    g.circle(x, y - u * 2.5 - bob, u * 0.38).fill(L.skin);
  }

  private drawPorter(g: Graphics, x: number, y: number, loaded: boolean, phase: number) {
    const L = this.look;
    const u = this.u;
    const bob = phase ? Math.abs(Math.sin(phase)) * u * 0.15 : 0;
    // Legs and body, leaning into the climb.
    g.rect(x - u * 0.3, y - u * 1, u * 0.2, u * 1).fill(L.porterCloth);
    g.rect(x + u * 0.1, y - u * 1, u * 0.2, u * 1).fill(L.porterCloth);
    g.roundRect(x - u * 0.45, y - u * 2.2 - bob, u * 0.9, u * 1.3, u * 0.2).fill(
      mix(L.porterCloth, L.wood, 0.3),
    );
    g.circle(x + u * 0.15, y - u * 2.55 - bob, u * 0.38).fill(L.skin);
    // Doko basket on the back, held by the strap over the head.
    const bx = x - u * 0.6;
    const by = y - u * 1.2 - bob;
    g.poly([
      bx - u * 0.5,
      by,
      bx - u * 1.3,
      by - u * 2.4,
      bx + u * 0.6,
      by - u * 2.4,
      bx + u * 0.2,
      by,
    ]).fill(L.basket);
    for (let i = 1; i < 4; i++) {
      g.moveTo(bx - u * (0.5 + i * 0.2), by - i * u * 0.6)
        .lineTo(bx + u * (0.2 + i * 0.1), by - i * u * 0.6)
        .stroke({ width: Math.max(0.5, u * 0.08), color: mix(L.basket, 0x000000, 0.3) });
    }
    if (loaded) {
      g.roundRect(bx - u * 1.2, by - u * 3.2, u * 1.7, u * 1, u * 0.3).fill(
        mix(L.stone, L.basket, 0.3),
      );
      g.roundRect(bx - u * 0.9, by - u * 3.8, u * 0.6, u * 0.9, u * 0.2).fill(L.bad);
    }
    g.moveTo(bx - u * 0.3, by - u * 2.2)
      .lineTo(x + u * 0.15, y - u * 2.85 - bob)
      .stroke({ width: Math.max(0.6, u * 0.1), color: L.wood });
  }
}
