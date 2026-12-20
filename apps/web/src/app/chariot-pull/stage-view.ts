/**
 * PixiJS drawing for Chariot Pull: a side view of a Patan street during
 * the chariot festival. The tall chariot (pine-covered spire, red and gold
 * shrine, four big wooden wheels, the long curved front beam) rolls along
 * old brick houses while the team leans on two ropes in front of it.
 *
 * It knows nothing about the rules: the game hands it a function that
 * returns what to show each frame. Colours come from look.ts by theme.
 * The chariot sways a little when the team is out of time; it never tips.
 * The shrine is drawn empty: the deity is not shown.
 */

import type { Action, Cue, Judge, Route } from "@khelghar/chariot-pull";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, type Texture } from "pixi.js";
import { lightAndVignette } from "@/lib/art";
import { loadArtAnims, loadArtSet } from "@/lib/art/images";
import { JUDGE_LOOK, type StreetLook, streetLook } from "./look";

export interface PullerFrame {
  name: string;
  isYou: boolean;
  judge: Judge | null;
  action: Action | null;
  /** Run ms of their last pull, for the lean. */
  pulledAt: number | null;
}

export interface FrameState {
  /** ms into the run by the audio clock (negative in the count-in), or null when idle. */
  t: number | null;
  beatMs: number;
  distance: number;
  speed: number;
  sway: number;
  steady: boolean;
  /** Helpers are lifting a wire now. */
  hold: boolean;
  cue: Cue | null;
  route: Route | null;
  pullers: (PullerFrame | null)[];
  /** Run ms when the crowd last cheered. */
  cheerAt: number | null;
}

/** Base design height of the chariot art, in art units. */
const ART_H = 540;
/** Art units per metre of road. */
const UNITS_PER_M = 80;

const hash = (i: number) => {
  let x = (i + 1) * 374761393;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

export class StageView {
  private app = new Application();
  private sky = new Graphics();
  private far = new Graphics();
  private housesLayer = new Container();
  private crowd = new Graphics();
  private street = new Graphics();
  private features = new Graphics();
  private labels = new Container();
  private ropesBack = new Graphics();
  private chariot = new Container();
  private chariotArt = new Graphics();
  private wheels: Graphics[] = [];
  private helpers = new Graphics();
  private ropesFront = new Graphics();
  private pullers = new Graphics();
  /** Puller pictures (lib/art/images.ts): five frames of one pull, rest to full lean. */
  private pullerTex: Texture[] | null = null;
  private pullerArt = new Container();
  private nameTags = new Container();
  private wireLayer = new Graphics();
  private popups = new Container();

  private ready = false;
  private destroyed = false;
  private look: StreetLook;
  private geo = { w: 0, h: 0, s: 1, ground: 0, cx: 0, pxm: 80 };
  private shown = 0;
  private houseCache = new Map<number, Graphics>();
  private stopTexts = new Map<string, Text>();
  private youTag: Text | null = null;
  private clock = 0;

  constructor(
    theme: Theme,
    private getFrame: () => FrameState,
  ) {
    this.look = streetLook(theme.id);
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
    this.chariot.addChild(this.chariotArt);
    this.app.stage.addChild(
      this.sky,
      this.far,
      this.housesLayer,
      this.crowd,
      this.street,
      this.features,
      this.labels,
      this.ropesBack,
      this.helpers,
      this.chariot,
      this.wireLayer,
      this.ropesFront,
      this.pullerArt,
      this.pullers,
      this.vignette,
      this.nameTags,
      this.popups,
    );
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add((tk) => this.tick(tk.deltaMS));
    this.ready = true;
    this.layout();
    void loadArtAnims("chariot-pull", ["puller"] as const).then((a) => {
      if (!this.destroyed && a.puller) this.pullerTex = a.puller;
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.look = streetLook(theme.id);
    if (this.ready) this.layout();
  }

  /** A word over your puller, like "Perfect!". */
  flash(text: string, color: number) {
    if (!this.ready || !text) return;
    const { s } = this.geo;
    const label = new Text({
      text,
      style: {
        fontFamily: "system-ui, sans-serif",
        fontSize: Math.max(14, 22 * s),
        fontWeight: "700",
        fill: color,
        stroke: { color: 0x000000, width: 3 },
      },
    });
    label.anchor.set(0.5);
    const you = this.youSpot();
    label.position.set(you.x, you.y - 40 * s);
    this.popups.addChild(label);
    let age = 0;
    const fade = (tk: { deltaMS: number }) => {
      age += tk.deltaMS;
      label.y -= tk.deltaMS * 0.04;
      label.alpha = Math.max(0, 1 - age / 700);
      if (age > 700) {
        this.app.ticker.remove(fade);
        label.destroy();
      }
    };
    this.app.ticker.add(fade);
  }

  // ---- layout and static art -------------------------------------------

  private layout() {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const ground = h * 0.84;
    const s = (h * 0.78) / ART_H;
    const cx = w < 640 ? w * 0.24 : w * 0.28;
    this.geo = { w, h, s, ground, cx, pxm: UNITS_PER_M * s };
    for (const g of this.houseCache.values()) g.destroy();
    this.houseCache.clear();
    this.drawSky();
    this.drawChariot();
    // Haze over the far hills and darker screen edges, drawn once per size.
    const vg = this.vignette.clear();
    lightAndVignette(vg, { x: 0, y: 0, w, h }, 0, { light: 0, shade: 0.24 });
  }
  private vignette = new Graphics();

  private drawSky() {
    const { w, h, ground } = this.geo;
    const L = this.look;
    const g = this.sky.clear();
    const bands = 24;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (ground * i) / bands, w, ground / bands + 1).fill(
        mix(L.skyTop, L.skyBottom, i / (bands - 1)),
      );
    }
    g.rect(0, ground, w, h - ground).fill(L.street);
    // Paving stones in the street, and a shadow line along the house fronts.
    for (let x = 0; x < w; x += 22) g.moveTo(x, ground).lineTo(x - (x - w / 2) * 0.15, h);
    g.stroke({ width: 1, color: 0x000000, alpha: 0.08 });
    for (let i = 1; i < 4; i++)
      g.moveTo(0, ground + ((h - ground) * i) / 4).lineTo(w, ground + ((h - ground) * i) / 4);
    g.stroke({ width: 1, color: 0x000000, alpha: 0.06 });
    for (let i = 0; i < 4; i++)
      g.rect(0, ground, w, 3 + i * 3).fill({ color: 0x000000, alpha: 0.05 });
    if (L.stars) {
      for (let i = 0; i < 60; i++) {
        g.circle(hash(i) * w, hash(i + 99) * ground * 0.6, hash(i + 7) < 0.2 ? 1.6 : 1).fill({
          color: 0xffffff,
          alpha: 0.7,
        });
      }
      g.circle(w * 0.82, ground * 0.18, 18 * this.geo.s + 6).fill(L.sun);
    } else {
      g.circle(w * 0.82, ground * 0.2, 26 * this.geo.s + 8).fill({ color: L.sun, alpha: 0.9 });
    }
  }

  private drawChariot() {
    const L = this.look;
    const g = this.chariotArt.clear();
    const s = this.geo.s;
    const P = (pts: number[]) => pts.map((v) => v * s);

    // Far wheels, behind.
    for (const x of [-48, 72]) g.circle(x * s, -38 * s, 34 * s).fill(L.woodDark);

    // Front beam (Karkotak): long and curved up at the tip.
    g.moveTo(80 * s, -74 * s)
      .quadraticCurveTo(170 * s, -70 * s, 214 * s, -112 * s)
      .stroke({ width: 13 * s, color: L.wood, cap: "round" });
    g.moveTo(80 * s, -70 * s)
      .quadraticCurveTo(170 * s, -64 * s, 214 * s, -106 * s)
      .stroke({ width: 3 * s, color: L.woodDark, cap: "round" });
    g.circle(216 * s, -116 * s, 9 * s).fill(L.gold);
    g.circle(219 * s, -118 * s, 3 * s).fill(L.woodDark);

    // Chassis.
    g.rect(-104 * s, -86 * s, 208 * s, 18 * s).fill(L.woodDark);
    g.rect(-104 * s, -90 * s, 208 * s, 5 * s).fill(L.wood);

    // Red skirt with a gold border and a scalloped hem.
    g.rect(-98 * s, -128 * s, 196 * s, 40 * s).fill(L.cloth);
    g.rect(-98 * s, -128 * s, 196 * s, 5 * s).fill(L.gold);
    for (let x = -98; x < 98; x += 14) {
      g.poly(P([x, -88, x + 14, -88, x + 7, -80])).fill(L.cloth);
      g.circle((x + 7) * s, -80 * s, 2 * s).fill(L.gold);
    }
    for (let x = -84; x <= 84; x += 28) g.circle(x * s, -108 * s, 4 * s).fill(L.gold);

    // The shrine: floor, pillars, carved struts, a dark empty inside.
    g.rect(-84 * s, -136 * s, 168 * s, 9 * s).fill(L.gold);
    g.rect(-70 * s, -192 * s, 140 * s, 56 * s).fill(mix(L.cloth, 0x000000, 0.45));
    for (const x of [-74, -26, 22, 68]) g.rect(x * s, -194 * s, 6 * s, 60 * s).fill(L.wood);
    for (const x of [-74, 68]) {
      g.moveTo((x + 3) * s, -168 * s)
        .lineTo((x < 0 ? x - 18 : x + 24) * s, -196 * s)
        .stroke({ width: 4 * s, color: L.wood });
    }
    // Garland across the shrine.
    for (let x = -66; x <= 66; x += 6) {
      g.circle(x * s, (-184 + Math.sin((x / 66) * Math.PI) * 6) * s, 2.6 * s).fill(
        x % 12 === 0 ? L.marigold[0] : L.marigold[1],
      );
    }

    // Golden tiered roof.
    g.poly(P([-96, -194, 96, -194, 66, -212, -66, -212])).fill(L.gold);
    g.poly(P([-70, -212, 70, -212, 48, -226, -48, -226])).fill(mix(L.gold, 0x000000, 0.15));
    for (let x = -88; x <= 88; x += 11) g.rect(x * s, -194 * s, 2 * s, 7 * s).fill(L.gold);

    // Cloth band at the foot of the spire.
    g.rect(-62 * s, -238 * s, 124 * s, 12 * s).fill(0xf2ead8);
    for (let x = -62; x < 62; x += 12) g.rect(x * s, -238 * s, 6 * s, 12 * s).fill(L.cloth);

    // The spire, covered in pine branches.
    const spire = [
      -60, -238, -56, -300, -44, -370, -28, -430, -12, -478, 0, -500, 12, -478, 28, -430, 44, -370,
      56, -300, 60, -238,
    ];
    g.poly(P(spire)).fill(L.pine);
    const halfWidth = (y: number) => {
      // Matches the outline above, roughly.
      const t = (-y - 238) / (500 - 238);
      return 60 * (1 - t) ** 0.8;
    };
    let k = 0;
    for (let y = -244; y > -492; y -= 8) {
      const hw = halfWidth(y);
      for (let x = -hw + 4; x < hw - 2; x += 7) {
        k++;
        const c = hash(k) < 0.45 ? L.pineDark : hash(k) < 0.75 ? L.pineLight : L.pine;
        const jx = x + (hash(k + 3) - 0.5) * 3;
        g.poly(P([jx - 4, y, jx + 4, y, jx, y + 7])).fill(c);
      }
    }
    // Marigold bands and a few hanging strings.
    for (const y of [-276, -346, -414]) {
      const hw = halfWidth(y);
      for (let x = -hw; x <= hw; x += 5) {
        g.circle(x * s, (y + Math.cos((x / hw) * Math.PI) * 3) * s, 2.8 * s).fill(
          Math.round(x / 5) % 2 === 0 ? L.marigold[0] : L.marigold[1],
        );
      }
    }
    for (const x of [-30, 0, 30]) {
      for (let y = -276; y < -250; y += 5) g.circle(x * s, y * s, 2.2 * s).fill(L.marigold[0]);
    }

    // Gilded top: a small umbrella and a pinnacle.
    g.poly(P([-14, -494, 14, -494, 0, -506])).fill(L.gold);
    g.circle(0, -510 * s, 5 * s).fill(L.gold);
    g.circle(0, -519 * s, 3.5 * s).fill(L.gold);
    g.rect(-1 * s, -536 * s, 2 * s, 16 * s).fill(L.gold);

    // Near wheels: big, solid, wooden, they turn as it rolls.
    if (this.wheels.length === 0) {
      for (let i = 0; i < 2; i++) {
        const wg = new Graphics();
        this.wheels.push(wg);
        this.chariot.addChild(wg);
      }
    }
    [-60, 60].forEach((x, i) => {
      const wg = this.wheels[i].clear();
      wg.position.set(x * s, -38 * s);
      wg.circle(0, 0, 38 * s).fill(L.wood);
      wg.circle(0, 0, 38 * s).stroke({ width: 5 * s, color: L.woodDark });
      wg.circle(0, 0, 25 * s).stroke({ width: 2 * s, color: L.woodDark });
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        wg.moveTo(Math.cos(ang) * 9 * s, Math.sin(ang) * 9 * s)
          .lineTo(Math.cos(ang) * 33 * s, Math.sin(ang) * 33 * s)
          .stroke({ width: 3 * s, color: L.woodDark });
      }
      wg.circle(0, 0, 9 * s).fill(L.woodDark);
      // A red sindoor mark by the hub.
      wg.circle(15 * s, 0, 3 * s).fill(L.cloth);
    });
  }

  private makeHouse(i: number): Graphics {
    const L = this.look;
    const s = this.geo.s;
    const g = new Graphics();
    const temple = i % 9 === 4;
    const width = temple ? 150 : 80 + Math.floor(hash(i) * 50);
    if (temple) {
      // A small pagoda temple on a stepped plinth.
      g.rect(0, -16 * s, width * s, 16 * s).fill(0x8d8172);
      g.rect(12 * s, -30 * s, (width - 24) * s, 14 * s).fill(0x9d917f);
      g.rect(40 * s, -92 * s, (width - 80) * s, 62 * s).fill(L.brick[0]);
      g.rect(64 * s, -80 * s, 22 * s, 50 * s).fill(L.window);
      const tiers = [
        [20, -92, width - 20, -108],
        [36, -132, width - 36, -146],
        [52, -168, width - 52, -180],
      ];
      g.rect(48 * s, -132 * s, (width - 96) * s, 40 * s).fill(L.brick[1]);
      g.rect(60 * s, -168 * s, (width - 120) * s, 36 * s).fill(L.brick[2]);
      for (const [x1, y1, x2, y2] of tiers) {
        g.poly([x1 * s, y1 * s, x2 * s, y1 * s, (x2 - 22) * s, y2 * s, (x1 + 22) * s, y2 * s]).fill(
          L.roof,
        );
      }
      g.rect((width / 2 - 3) * s, -200 * s, 6 * s, 22 * s).fill(L.gold);
      g.circle((width / 2) * s, -202 * s, 5 * s).fill(L.gold);
      return g;
    }
    const floors = 3 + Math.floor(hash(i + 5) * 2);
    const floorH = 46;
    const height = floors * floorH + 10;
    const brick = L.brick[Math.floor(hash(i + 11) * L.brick.length)];
    g.rect(0, -height * s, width * s, height * s).fill(brick);
    // Brick courses.
    for (let y = 8; y < height; y += 8) {
      g.rect(0, -y * s, width * s, 0.8 * s).fill({ color: L.brickDark, alpha: 0.25 });
    }
    // Ground floor: wooden shutters of a shop.
    g.rect(8 * s, -40 * s, (width - 16) * s, 36 * s).fill(L.wood);
    for (let x = 14; x < width - 12; x += 10)
      g.rect(x * s, -38 * s, 1.5 * s, 32 * s).fill(L.woodDark);
    // Carved windows on the floors above.
    for (let f = 1; f < floors; f++) {
      const y = -(f * floorH + 36);
      const count = width > 110 ? 3 : 2;
      for (let n = 0; n < count; n++) {
        const wx = ((n + 0.5) * width) / count - 11;
        const glow = L.windowGlow && hash(i * 7 + f * 3 + n) < 0.5;
        g.rect((wx - 4) * s, (y - 4) * s, 30 * s, 32 * s).fill(L.woodDark);
        g.rect(wx * s, y * s, 22 * s, 24 * s).fill(glow ? L.windowGlow! : L.window);
        for (let lx = 4; lx < 22; lx += 5)
          g.rect((wx + lx) * s, y * s, 1 * s, 24 * s).fill(L.woodDark);
        for (let ly = 4; ly < 24; ly += 5)
          g.rect(wx * s, (y + ly) * s, 22 * s, 1 * s).fill(L.woodDark);
      }
    }
    // Tiled roof overhang with struts.
    g.poly([
      -8 * s,
      -height * s,
      (width + 8) * s,
      -height * s,
      (width - 4) * s,
      -(height + 14) * s,
      4 * s,
      -(height + 14) * s,
    ]).fill(L.roof);
    for (const x of [6, width - 8]) {
      g.moveTo(x * s, -(height - 18) * s)
        .lineTo((x < 10 ? x - 6 : x + 6) * s, -height * s)
        .stroke({ width: 2 * s, color: L.woodDark });
    }
    return g;
  }

  // ---- every frame -------------------------------------------------------

  private tick(dt: number) {
    if (!this.ready) return;
    this.clock += dt;
    const f = this.getFrame();
    const { s, ground, cx, pxm, w, h } = this.geo;
    const L = this.look;
    const beat = f.beatMs || 600;

    // Glide toward where the chariot is, a little ahead while it rolls.
    const target = f.distance + (f.steady ? 0 : f.speed * 0.4);
    if (Math.abs(target - this.shown) > 6) this.shown = target;
    else this.shown += (target - this.shown) * Math.min(1, dt / 180);
    const pos = this.shown;
    const X = (m: number, par = 1) => cx + (m - pos) * pxm * par;

    // Distant hills and peaks.
    const far = this.far.clear();
    const off = -(pos * pxm * 0.08);
    const peakY = ground * 0.42;
    for (let i = -1; i < 7; i++) {
      const base = ((off % (w / 2)) + (w / 2) * 2) % (w / 2);
      const x = base + (i - 1) * (w / 2) * 0.5;
      far
        .poly([
          x,
          ground * 0.66,
          x + w * 0.12,
          peakY + hash(i + 40) * 30 * s,
          x + w * 0.25,
          ground * 0.66,
        ])
        .fill(L.peaks);
      far
        .poly([
          x + w * 0.09,
          peakY + 20 * s + hash(i + 40) * 30 * s,
          x + w * 0.12,
          peakY + hash(i + 40) * 30 * s,
          x + w * 0.15,
          peakY + 20 * s + hash(i + 40) * 30 * s,
        ])
        .fill(L.snow);
    }
    far.rect(0, ground * 0.64, w, ground * 0.36).fill(L.hills);

    // The house row (slight parallax), built once per house and reused.
    const par = 0.85;
    const houseSpan = (i: number) => (i % 9 === 4 ? 150 : 80 + Math.floor(hash(i) * 50)) + 6;
    // Houses are laid out in art units from x = 0 at the start of the route.
    const leftArt = pos * UNITS_PER_M * par - cx / s - 200;
    const rightArt = leftArt + w / s + 400;
    let i = 0;
    let x0 = -300;
    while (x0 + houseSpan(i) < leftArt) {
      x0 += houseSpan(i);
      i++;
      if (i > 5000) break;
    }
    const seen = new Set<number>();
    for (let x = x0, j = i; x < rightArt; x += houseSpan(j), j++) {
      seen.add(j);
      let g = this.houseCache.get(j);
      if (!g) {
        g = this.makeHouse(j);
        this.houseCache.set(j, g);
        this.housesLayer.addChild(g);
      }
      g.position.set(cx + (x - pos * UNITS_PER_M * par) * s, ground - 2 * s);
    }
    for (const [j, g] of this.houseCache) {
      if (!seen.has(j)) {
        g.destroy();
        this.houseCache.delete(j);
      }
    }

    // The crowd along the houses, waving when they cheer.
    const t = f.t ?? this.clock;
    const cheering = f.cheerAt !== null && f.t !== null && f.t - f.cheerAt < 2500;
    const crowd = this.crowd.clear();
    const spacing = 15 * s;
    const shift = (((pos * pxm * 0.95) % spacing) + spacing) % spacing;
    for (let n = -1, x = -shift; x < w + spacing; x += spacing, n++) {
      const id = Math.floor((pos * pxm * 0.95) / spacing) + n;
      if (hash(id + 500) < 0.25) continue;
      const bob = cheering ? Math.abs(Math.sin(t / 180 + id)) * 4 * s : 0;
      const y = ground - 4 * s - bob;
      const body = L.clothes[Math.floor(hash(id + 3) * L.clothes.length)];
      crowd.roundRect(x - 5 * s, y - 16 * s, 10 * s, 18 * s, 3 * s).fill(body);
      crowd.circle(x, y - 21 * s, 4.5 * s).fill(L.skin[Math.floor(hash(id + 9) * L.skin.length)]);
      if (cheering && hash(id + 1) < 0.6) {
        crowd
          .moveTo(x + 3 * s, y - 14 * s)
          .lineTo(x + 7 * s, y - 28 * s)
          .stroke({ width: 2 * s, color: body });
      }
    }

    // The street: paving lines scroll by.
    const st = this.street.clear();
    st.rect(0, ground, w, h - ground).fill(L.street);
    st.rect(0, ground, w, 3 * s).fill(L.streetLine);
    const tile = 28 * s;
    const tOff = (((pos * pxm) % tile) + tile) % tile;
    for (let x = -tOff; x < w; x += tile) {
      st.moveTo(x, ground + 4 * s)
        .lineTo(x - 18 * s, h)
        .stroke({ width: 1, color: L.streetLine, alpha: 0.6 });
    }
    for (let y = ground + 14 * s; y < h; y += 14 * s)
      st.rect(0, y, w, 1).fill({ color: L.streetLine, alpha: 0.5 });

    // Route features: corners, lanes, wires, stops.
    const ft = this.features.clear();
    const wl = this.wireLayer.clear();
    const route = f.route;
    const usedStops = new Set<string>();
    if (route) {
      for (const feat of route.features) {
        const x1 = X(feat.from);
        const x2 = X(feat.to);
        if (x2 < -200 || x1 > w + 200) continue;
        if (feat.kind === "left" || feat.kind === "right") {
          // Painted arrows on the street and a sign post.
          for (let m = feat.from; m < feat.to; m += 1.2) {
            this.arrow(ft, X(m), ground + (h - ground) * 0.55, feat.kind, 12 * s, 0xf2ead8, 0.8);
          }
          ft.rect(x1 - 2 * s, ground - 70 * s, 4 * s, 70 * s).fill(L.woodDark);
          ft.roundRect(x1 - 22 * s, ground - 92 * s, 44 * s, 24 * s, 4 * s).fill(0xf2ead8);
          this.arrow(ft, x1, ground - 80 * s, feat.kind, 14 * s, L.cloth, 1);
        } else if (feat.kind === "narrow") {
          // Walls close in: a shadow on the street, a wall corner at each end.
          ft.rect(x1, ground, x2 - x1, h - ground).fill({ color: L.shade, alpha: 0.18 });
          for (const x of [x1, x2]) {
            ft.rect(x - 10 * s, ground - 120 * s, 20 * s, 120 * s + (h - ground)).fill(L.brickDark);
          }
        } else if (feat.kind === "wire") {
          const xw = X(feat.from);
          const near = Math.abs(feat.from - pos) < 2.5;
          const lifted = near && (f.hold || pos > feat.from - 1);
          const wireY = ground - 300 * s;
          for (const px of [xw - 70 * s, xw + 70 * s]) {
            wl.rect(px - 3 * s, wireY - 10 * s, 6 * s, ground - wireY + 10 * s).fill(0x5b5b5b);
          }
          if (lifted) {
            // Helpers hold the wire up over the spire with bamboo poles.
            const topY = ground - 560 * s;
            wl.moveTo(xw - 70 * s, wireY - 8 * s)
              .quadraticCurveTo(xw, topY - 40 * s, xw + 70 * s, wireY - 8 * s)
              .stroke({ width: 2, color: L.wire });
            for (const dx of [-22, 22]) {
              wl.moveTo(xw + dx * s, topY + 6 * s)
                .lineTo(xw + dx * 3 * s, ground - 150 * s)
                .stroke({ width: 4 * s, color: 0xc8a45a });
            }
          } else {
            wl.moveTo(xw - 70 * s, wireY - 8 * s)
              .quadraticCurveTo(xw, wireY + 20 * s, xw + 70 * s, wireY - 8 * s)
              .stroke({ width: 2, color: L.wire });
          }
        }
      }
      for (const stop of route.stops) {
        const x = X(stop.at);
        if (x < -200 || x > w + 200) continue;
        usedStops.add(stop.name);
        const top = ground - 250 * s;
        for (const px of [x - 60 * s, x + 60 * s])
          ft.rect(px - 3 * s, top, 6 * s, ground - top).fill(L.woodDark);
        ft.rect(x - 64 * s, top, 128 * s, 30 * s).fill(L.cloth);
        ft.rect(x - 64 * s, top + 28 * s, 128 * s, 3 * s).fill(L.gold);
        for (let mx = -58; mx <= 58; mx += 6) {
          ft.circle(
            x + mx * s,
            top + 34 * s + Math.sin((mx / 58) * Math.PI) * 10 * s,
            2.5 * s,
          ).fill(L.marigold[(mx / 6) & 1]);
        }
        let label = this.stopTexts.get(stop.name);
        if (!label) {
          label = new Text({
            text: stop.name,
            style: {
              fontFamily: "system-ui, sans-serif",
              fontSize: 15,
              fontWeight: "700",
              fill: 0xffffff,
            },
          });
          label.anchor.set(0.5);
          this.stopTexts.set(stop.name, label);
          this.labels.addChild(label);
        }
        label.scale.set(Math.max(0.7, s * 1.1));
        label.position.set(x, top + 15 * s);
        label.visible = true;
      }
    }
    for (const [name, label] of this.stopTexts) if (!usedStops.has(name)) label.visible = false;

    // The chariot: rolls, and rocks gently when the team is out of time.
    const rock = f.steady ? 0 : f.sway * 0.045 * Math.sin((t / beat) * Math.PI);
    this.chariot.position.set(cx, ground + 10 * s);
    this.chariot.rotation += (rock - this.chariot.rotation) * Math.min(1, dt / 120);
    const roll = (pos * UNITS_PER_M) / 38;
    for (const wg of this.wheels) wg.rotation = roll;

    // Handlers steadying the chariot with props.
    const hp = this.helpers.clear();
    if (f.steady) {
      for (const dx of [-120, 118]) {
        const hx = cx + dx * s;
        this.person(hp, hx, ground + 14 * s, 0, L.clothes[dx < 0 ? 1 : 4], L.skin[1], 1);
        hp.moveTo(hx + (dx < 0 ? 6 : -6) * s, ground - 40 * s)
          .lineTo(cx + (dx < 0 ? -70 : 70) * s, ground - 220 * s)
          .stroke({ width: 4 * s, color: 0xc8a45a });
      }
    }

    // The team on two ropes.
    const pullers = f.pullers;
    const n = pullers.length;
    const tipX = cx + 214 * s;
    const tipY = ground + 10 * s - 112 * s;
    const startX = tipX + 36 * s;
    const endX = w - 24 * s;
    const gap = n > 0 ? Math.max(18 * s, (endX - startX) / Math.ceil(n / 2)) : 0;
    const handY = [ground - 30 * s, ground - 40 * s];
    const feetY = [ground + 22 * s, ground + 8 * s];
    const rb = this.ropesBack.clear();
    const rf = this.ropesFront.clear();
    for (const r of [0, 1]) {
      const gr = r === 0 ? rf : rb;
      const lastX = startX + gap * (Math.ceil(n / 2) - 0.3);
      gr.moveTo(tipX, tipY)
        .lineTo(lastX + 30 * s, handY[r] + 4 * s)
        .stroke({ width: 4 * s, color: L.rope });
    }
    const pg = this.pullers.clear();
    let youAt: { x: number; y: number } | null = null;
    let shownArt = 0;
    pullers.forEach((p, idx) => {
      if (!p) return;
      const r = idx % 2;
      const col = Math.floor(idx / 2);
      const x = startX + gap * col + (r === 1 ? gap * 0.45 : 0);
      const since = p.pulledAt !== null && f.t !== null ? f.t - p.pulledAt : 9999;
      const pull = since >= 0 && since < 260 ? Math.sin((since / 260) * Math.PI) : 0;
      const lean = 0.25 + pull * 0.35 + (f.steady ? -0.15 : 0);
      const scale = r === 1 ? 0.92 : 1;
      const tex = this.pullerTex;
      if (tex) {
        // Picture puller: the frame follows the pull, resting to full lean.
        let sp = this.pullerArt.children[shownArt] as Sprite | undefined;
        if (!sp) {
          sp = new Sprite();
          sp.anchor.set(0.5, 1);
          this.pullerArt.addChild(sp);
        }
        shownArt++;
        const k = Math.min(
          tex.length - 1,
          Math.round((f.steady ? 0 : 0.25 + pull * 0.75) * (tex.length - 1)),
        );
        sp.texture = tex[k];
        sp.scale.set((80 * s * scale) / tex[0].height);
        sp.position.set(x, feetY[r] + 2 * s);
        sp.rotation = p.action === "left" ? -0.08 : p.action === "right" ? 0.08 : 0;
        sp.visible = true;
        pg.ellipse(x, feetY[r] + 2 * s, 16 * s * scale, 4 * s * scale).fill({
          color: 0x000000,
          alpha: 0.22,
        });
      } else
        this.person(
          pg,
          x,
          feetY[r],
          lean,
          L.clothes[(idx * 3 + 1) % L.clothes.length],
          L.skin[idx % L.skin.length],
          scale,
          p.action,
        );
      if (p.judge && p.judge !== "rest") {
        pg.circle(x, feetY[r] - 74 * s * scale, 4 * s).fill(JUDGE_LOOK[p.judge].color);
      }
      if (p.isYou) {
        youAt = { x, y: feetY[r] - 70 * s };
        pg.poly([
          x - 6 * s,
          feetY[r] - 92 * s,
          x + 6 * s,
          feetY[r] - 92 * s,
          x,
          feetY[r] - 84 * s,
        ]).fill(0xffffff);
      }
    });
    this.pullerArt.children.forEach((c, i) => (c.visible = i < shownArt));
    this.youSpotCache = youAt;
    if (youAt) {
      if (!this.youTag) {
        this.youTag = new Text({
          text: "You",
          style: {
            fontFamily: "system-ui, sans-serif",
            fontSize: 13,
            fontWeight: "700",
            fill: 0xffffff,
            stroke: { color: 0x000000, width: 3 },
          },
        });
        this.youTag.anchor.set(0.5, 1);
        this.nameTags.addChild(this.youTag);
      }
      const y: { x: number; y: number } = youAt;
      this.youTag.position.set(y.x, y.y - 24 * s);
      this.youTag.visible = true;
    } else if (this.youTag) this.youTag.visible = false;
  }

  private youSpotCache: { x: number; y: number } | null = null;

  private youSpot() {
    return this.youSpotCache ?? { x: this.geo.w * 0.7, y: this.geo.ground - 60 * this.geo.s };
  }

  /** A puller (or a helper), facing right. lean in radians, forward. */
  private person(
    g: Graphics,
    x: number,
    feet: number,
    lean: number,
    cloth: number,
    skin: number,
    scale: number,
    action: Action | null = null,
  ) {
    const s = this.geo.s * scale;
    const hipX = x;
    const hipY = feet - 26 * s;
    const sideLean = action === "left" ? -0.12 : action === "right" ? 0.12 : 0;
    const a = lean + sideLean;
    const shX = hipX - Math.sin(a) * 30 * s;
    const shY = hipY - Math.cos(a) * 30 * s;
    // Legs, braced.
    g.moveTo(hipX, hipY)
      .lineTo(hipX + 12 * s, feet)
      .stroke({ width: 5 * s, color: 0x2c2c2c, cap: "round" });
    g.moveTo(hipX, hipY)
      .lineTo(hipX - 10 * s, feet)
      .stroke({ width: 5 * s, color: 0x2c2c2c, cap: "round" });
    // Body.
    g.moveTo(hipX, hipY)
      .lineTo(shX, shY)
      .stroke({ width: 11 * s, color: cloth, cap: "round" });
    // Arms forward to the rope... the rope runs back toward the chariot (to the left).
    g.moveTo(shX, shY + 3 * s)
      .lineTo(shX - 16 * s, shY + 12 * s)
      .stroke({ width: 4 * s, color: skin, cap: "round" });
    // Head, with a dhaka topi on some.
    const hx = shX - Math.sin(a) * 9 * s;
    const hy = shY - Math.cos(a) * 9 * s;
    g.circle(hx, hy, 6 * s).fill(skin);
    if (cloth === this.look.clothes[2] || cloth === this.look.clothes[6]) {
      g.poly([
        hx - 6 * s,
        hy - 4 * s,
        hx + 6 * s,
        hy - 4 * s,
        hx + 4 * s,
        hy - 10 * s,
        hx - 5 * s,
        hy - 9 * s,
      ]).fill(0x3b5ba5);
    }
  }

  private arrow(
    g: Graphics,
    x: number,
    y: number,
    dir: "left" | "right",
    size: number,
    color: number,
    alpha: number,
  ) {
    const d = dir === "left" ? -1 : 1;
    g.poly([
      x - d * size,
      y - size * 0.35,
      x + d * size * 0.2,
      y - size * 0.35,
      x + d * size * 0.2,
      y - size * 0.7,
      x + d * size,
      y,
      x + d * size * 0.2,
      y + size * 0.7,
      x + d * size * 0.2,
      y + size * 0.35,
      x - d * size,
      y + size * 0.35,
    ]).fill({ color, alpha });
  }
}

function mix(a: number, b: number, t: number) {
  const ch = (c: number, sh: number) => (c >> sh) & 255;
  const m = (sh: number) => Math.round(ch(a, sh) + (ch(b, sh) - ch(a, sh)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}
