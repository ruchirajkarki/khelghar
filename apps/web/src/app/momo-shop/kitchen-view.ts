/**
 * PixiJS drawing for the momo kitchen. It draws whatever GameState it is
 * given (it knows the rules only through the shared package) and reports
 * taps as a Hit. Everything is drawn in code: no image files.
 */

import {
  burnMs,
  type CookSlot,
  dishFor,
  FILLING_NAMES,
  type GameEvent,
  type GameState,
  levelOf,
  playerSpot,
  readyMs,
  STATION_NAMES,
  STYLE_NAMES,
  type StationId,
  type Tray,
  TUNING,
} from "@khelghar/momo-shop";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, TextStyle, type Texture } from "pixi.js";
import { darken, lightAndVignette, lighten, luma, rng, woodGrain } from "@/lib/art";
import { loadArtSet } from "@/lib/art/images";
import {
  CHEF_Y,
  DOOR,
  dogSpot,
  H,
  type Hit,
  helpfulStations,
  hitTest,
  passRect,
  type Rect,
  SHELF,
  STATION_H,
  STATION_Y,
  spotX,
  stationRects,
  ticketRect,
  W,
} from "./kitchen-layout";
import {
  FOOD,
  type KitchenLook,
  kitchenLook,
  METAL,
  mix,
  PAPER,
  SEAT_COLORS,
  SKIN,
  WOOD,
} from "./look";

const TAU = Math.PI * 2;
const COUNTER_TOP = STATION_Y + 96;
const COUNTER_FRONT = COUNTER_TOP + 16;

// ---- food -----------------------------------------------------------------

function momoColors(cook: Tray["cook"]): [number, number] {
  switch (cook) {
    case "raw":
      return [FOOD.dough, FOOD.doughShade];
    case "steamed":
      return [FOOD.steamed, FOOD.steamedShade];
    case "fried":
      return [FOOD.fried, FOOD.friedShade];
    default:
      return [FOOD.burnt, FOOD.burntShade];
  }
}

function drawMomo(g: Graphics, x: number, y: number, r: number, cook: Tray["cook"], tilt: number) {
  const [face, shade] = momoColors(cook);
  g.circle(x + r * 0.12, y + r * 0.22, r).fill({ color: 0x000000, alpha: 0.18 });
  g.circle(x, y, r).fill(shade);
  g.circle(x - r * 0.08, y - r * 0.1, r * 0.86).fill(face);
  // Pleats twisting into a little knot on top.
  for (let i = 0; i < 5; i++) {
    const a = tilt + (i / 5) * TAU;
    g.moveTo(x + Math.cos(a) * r * 0.2, y + Math.sin(a) * r * 0.2)
      .lineTo(x + Math.cos(a + 0.5) * r * 0.78, y + Math.sin(a + 0.5) * r * 0.78)
      .stroke({ width: Math.max(1, r * 0.13), color: shade, cap: "round" });
  }
  g.circle(x, y, r * 0.18).fill(shade);
}

/** A plate (or jhol bowl) of momo, centred on x, y. s = scale (1 is about 70 px wide). */
export function drawTray(g: Graphics, x: number, y: number, s: number, tray: Tray, time = 0) {
  if (tray.jhol) {
    g.circle(x, y + 3 * s, 36 * s).fill({ color: 0x000000, alpha: 0.18 });
    g.circle(x, y, 36 * s).fill(METAL.mid);
    g.circle(x, y, 32 * s).fill(FOOD.jholDark);
    g.circle(x - 2 * s, y - 2 * s, 29 * s).fill(FOOD.jhol);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.1;
      g.circle(x + Math.cos(a) * 22 * s, y + Math.sin(a) * 22 * s, 2.2 * s).fill({
        color: 0xfff1c4,
        alpha: 0.7,
      });
    }
  } else {
    g.circle(x, y + 3 * s, 35 * s).fill({ color: 0x000000, alpha: 0.18 });
    g.circle(x, y, 35 * s).fill(METAL.mid);
    g.circle(x, y, 32 * s).fill(METAL.light);
    g.circle(x - 4 * s, y - 4 * s, 22 * s).fill({ color: METAL.shine, alpha: 0.45 });
  }
  const spots = [
    [-12, -9],
    [11, -11],
    [14, 9],
    [-8, 13],
    [0, 0],
  ];
  spots.forEach(([dx, dy], i) => drawMomo(g, x + dx * s, y + dy * s, 9.5 * s, tray.cook, i * 1.3));
  if (tray.achar) {
    if (tray.jhol) {
      for (let i = 0; i < 6; i++)
        g.circle(x + (i * 7 - 18) * s, y + 24 * s, 1.6 * s).fill(FOOD.sesame);
    } else {
      g.circle(x + 22 * s, y + 18 * s, 9 * s).fill(FOOD.acharDark);
      g.circle(x + 21 * s, y + 17 * s, 7.5 * s).fill(FOOD.achar);
      g.circle(x + 19 * s, y + 15 * s, 2 * s).fill({ color: 0xffffff, alpha: 0.35 });
    }
  }
  // Which filling: a little coloured flag.
  g.circle(x - 26 * s, y - 22 * s, 7 * s).fill(0xffffff);
  g.circle(x - 26 * s, y - 22 * s, 5.5 * s).fill(FOOD.filling[tray.filling]);
  if (tray.cook === "burnt") {
    for (let i = 0; i < 3; i++) {
      const ox = (i - 1) * 12 * s;
      const rise = ((time / 30 + i * 13) % 26) * s;
      g.moveTo(x + ox, y - 18 * s - rise)
        .lineTo(x + ox + 4 * s, y - 26 * s - rise)
        .stroke({
          width: 3 * s,
          color: 0x555555,
          alpha: 0.5 * (1 - rise / (26 * s)),
          cap: "round",
        });
    }
  }
}

// ---- people and the dog ---------------------------------------------------

function drawTopi(g: Graphics, x: number, y: number, w: number, color: number) {
  // A Dhaka-style topi: taller on one side, with a woven pattern.
  g.poly([x - w, y + 2, x + w, y - 2, x + w * 0.85, y - w * 0.75, x - w * 0.8, y - w * 0.62]).fill(
    color,
  );
  const dark = mix(color, 0x000000, 0.35);
  const light = mix(color, 0xffffff, 0.45);
  for (let i = -2; i <= 2; i++) {
    g.circle(x + i * w * 0.32, y - w * 0.32, w * 0.07).fill(i % 2 ? dark : light);
  }
  g.moveTo(x - w, y + 2)
    .lineTo(x + w, y - 2)
    .stroke({ width: 2, color: dark });
}

function drawChef(
  g: Graphics,
  x: number,
  y: number,
  color: number,
  skin: number,
  bob: number,
  walking: boolean,
) {
  g.ellipse(x, y + 46, 30, 8).fill({ color: 0x000000, alpha: 0.2 });
  const step = walking ? Math.sin(bob * 14) * 5 : 0;
  g.roundRect(x - 15 + step, y + 22, 11, 22, 4).fill(0x3b3a40);
  g.roundRect(x + 4 - step, y + 22, 11, 22, 4).fill(0x3b3a40);
  const by = y + (walking ? Math.abs(Math.sin(bob * 14)) * -3 : Math.sin(bob * 2) * 1.2);
  g.roundRect(x - 26, by - 22, 52, 52, 18).fill(mix(color, 0x000000, 0.15));
  g.roundRect(x - 20, by - 16, 40, 44, 12).fill(0xf7f2e8);
  g.rect(x - 20, by + 4, 40, 5).fill(color);
  g.circle(x - 28, by + 4, 8).fill(skin);
  g.circle(x + 28, by + 4, 8).fill(skin);
  g.circle(x, by - 38, 19).fill(skin);
  g.circle(x - 6, by - 38, 2.3).fill(0x2a1d16);
  g.circle(x + 6, by - 38, 2.3).fill(0x2a1d16);
  g.moveTo(x - 5, by - 30)
    .quadraticCurveTo(x, by - 26, x + 5, by - 30)
    .stroke({ width: 2, color: 0x6a3a2a, cap: "round" });
  drawTopi(g, x, by - 50, 17, color);
}

type Mood = "happy" | "ok" | "cross";

function drawFace(
  g: Graphics,
  x: number,
  y: number,
  r: number,
  face: number,
  mood: Mood,
  vip: boolean,
) {
  const skin = SKIN[face % SKIN.length];
  g.circle(x, y, r).fill(skin);
  // Hair or a topi.
  if (vip) drawTopi(g, x, y - r * 0.55, r * 0.95, 0xc9a227);
  else if (face % 3 === 0)
    drawTopi(
      g,
      x,
      y - r * 0.55,
      r * 0.95,
      [0x7a2f3b, 0x2f4f7a, 0x4a6b2f][face % 3 === 0 ? (face / 3) % 3 : 0],
    );
  else {
    g.moveTo(x - r, y - r * 0.1)
      .arc(x, y, r, Math.PI * 1.05, Math.PI * 1.95)
      .closePath()
      .fill(0x2b1e18);
  }
  const ey = y - r * 0.05;
  if (mood === "cross") {
    g.moveTo(x - r * 0.55, ey - r * 0.38)
      .lineTo(x - r * 0.15, ey - r * 0.22)
      .stroke({ width: 2, color: 0x2a1d16 });
    g.moveTo(x + r * 0.55, ey - r * 0.38)
      .lineTo(x + r * 0.15, ey - r * 0.22)
      .stroke({ width: 2, color: 0x2a1d16 });
  }
  g.circle(x - r * 0.35, ey, r * 0.11).fill(0x2a1d16);
  g.circle(x + r * 0.35, ey, r * 0.11).fill(0x2a1d16);
  const my = y + r * 0.42;
  if (mood === "happy") {
    g.moveTo(x - r * 0.35, my - 2)
      .quadraticCurveTo(x, my + r * 0.3, x + r * 0.35, my - 2)
      .stroke({ width: 2, color: 0x5a2a20, cap: "round" });
  } else if (mood === "ok") {
    g.moveTo(x - r * 0.3, my)
      .lineTo(x + r * 0.3, my)
      .stroke({ width: 2, color: 0x5a2a20, cap: "round" });
  } else {
    g.moveTo(x - r * 0.35, my + 3)
      .quadraticCurveTo(x, my - r * 0.3, x + r * 0.35, my + 3)
      .stroke({ width: 2, color: 0x5a2a20, cap: "round" });
  }
}

function drawDog(g: Graphics, x: number, y: number, facing: 1 | -1, t: number, tray: Tray | null) {
  const f = facing;
  const run = Math.sin(t / 60);
  g.ellipse(x, y + 22, 34, 6).fill({ color: 0x000000, alpha: 0.2 });
  const body = 0xa8743f;
  const dark = 0x7a5129;
  for (const [lx, ph] of [
    [-18, 0],
    [-8, Math.PI],
    [10, Math.PI / 2],
    [20, -Math.PI / 2],
  ] as const) {
    const swing = Math.sin(t / 60 + ph) * 5;
    g.moveTo(x + lx * f, y + 6)
      .lineTo(x + (lx + swing) * f, y + 22)
      .stroke({ width: 5, color: dark, cap: "round" });
  }
  g.moveTo(x - 26 * f, y - 4)
    .lineTo(x - 38 * f, y - 14 + run * 5)
    .stroke({ width: 5, color: body, cap: "round" });
  g.ellipse(x, y, 28, 13).fill(body);
  g.circle(x + 28 * f, y - 10, 12).fill(body);
  g.ellipse(x + 38 * f, y - 6, 7, 5).fill(mix(body, 0xffffff, 0.2));
  g.circle(x + 44 * f, y - 7, 2.5).fill(0x1d1410);
  g.poly([x + 22 * f, y - 18, x + 18 * f, y - 30, x + 30 * f, y - 20]).fill(dark);
  g.circle(x + 31 * f, y - 13, 2).fill(0x1d1410);
  if (tray) drawTray(g, x + 46 * f, y + 2, 0.36, tray, t);
}

// ---- the view ----------------------------------------------------------------

interface Float {
  id: number;
  text: string;
  x: number;
  y: number;
  color: number;
  born: number;
}

export interface RenderOptions {
  mySeat: number | null;
  /** New events since the last frame (for floating coins). */
  events: GameEvent[];
}

export class KitchenView {
  private app = new Application();
  private root = new Container();
  private bg = new Graphics();
  private g = new Graphics();
  private labels = new Container();
  private top = new Graphics();
  private topLabels = new Container();
  private pool = new Map<string, { t: Text; key: string }>();
  private used = new Set<string>();
  /** Customer face pictures (lib/art/images.ts), reused frame to frame by key. */
  private pics = new Container();
  private picPool = new Map<string, Sprite>();
  private picUsed = new Set<string>();
  private faces: Record<
    "face-happy" | "face-waiting" | "face-impatient" | "face-angry",
    Texture | null
  > | null = null;
  private look: KitchenLook;
  private bgKey = "";
  private floats: Float[] = [];
  private floatId = 0;
  private last: GameState | null = null;
  private ready = false;
  private destroyed = false;
  private stolen: Tray | null = null;

  constructor(
    theme: Theme,
    private onHit: (hit: Hit) => void,
  ) {
    this.look = kitchenLook(theme);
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
    this.root.addChild(this.bg, this.g, this.pics, this.labels, this.top, this.topLabels);
    this.app.stage.addChild(this.root);
    this.app.canvas.addEventListener("pointerdown", this.pointer);
    this.ready = true;
    void loadArtSet("momo-shop", [
      "face-happy",
      "face-waiting",
      "face-impatient",
      "face-angry",
    ] as const).then((a) => {
      if (!this.destroyed && a["face-happy"]) this.faces = a;
    });
  }

  /** A customer's face picture by how patient they still are; false if there is none. */
  private facePic(key: string, x: number, y: number, r: number, share: number): boolean {
    const f = this.faces;
    if (!f) return false;
    const tex =
      share > 0.5
        ? f["face-happy"]
        : share > 0.25
          ? f["face-waiting"]
          : share > 0.1
            ? f["face-impatient"]
            : f["face-angry"];
    if (!tex) return false;
    let sp = this.picPool.get(key);
    if (!sp) {
      sp = new Sprite();
      sp.anchor.set(0.5);
      this.pics.addChild(sp);
      this.picPool.set(key, sp);
    }
    sp.texture = tex;
    sp.scale.set((r * 2.5) / Math.max(tex.width, tex.height));
    sp.position.set(x, y - r * 0.15);
    sp.visible = true;
    this.picUsed.add(key);
    return true;
  }

  setTheme(theme: Theme) {
    this.look = kitchenLook(theme);
    this.bgKey = "";
    for (const { t } of this.pool.values()) t.destroy();
    this.pool.clear();
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) {
      this.app.canvas.removeEventListener("pointerdown", this.pointer);
      this.app.destroy(true, { children: true });
    }
  }

  private pointer = (e: PointerEvent) => {
    if (!this.last) return;
    const r = this.app.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    const hit = hitTest(this.last, x, y);
    if (hit) this.onHit(hit);
  };

  /** A text label, reused frame to frame by key. */
  private label(
    key: string,
    text: string,
    x: number,
    y: number,
    size: number,
    color: number,
    opts: {
      ax?: number;
      ay?: number;
      bold?: boolean;
      top?: boolean;
      alpha?: number;
      heading?: boolean;
    } = {},
  ) {
    const styleKey = `${size}|${color}|${opts.bold}|${opts.heading}`;
    let entry = this.pool.get(key);
    if (!entry || entry.key !== styleKey) {
      entry?.t.destroy();
      const t = new Text({
        text,
        style: new TextStyle({
          fontFamily: opts.heading ? this.look.headingFont : this.look.font,
          fontSize: size,
          fill: color,
          fontWeight: opts.bold ? "700" : "500",
        }),
        resolution: 2,
      });
      entry = { t, key: styleKey };
      this.pool.set(key, entry);
    }
    const t = entry.t;
    if (t.text !== text) t.text = text;
    const parent = opts.top ? this.topLabels : this.labels;
    if (t.parent !== parent) parent.addChild(t);
    t.anchor.set(opts.ax ?? 0.5, opts.ay ?? 0.5);
    t.position.set(x, y);
    t.alpha = opts.alpha ?? 1;
    t.visible = true;
    this.used.add(key);
  }

  render(s: GameState, opts: RenderOptions) {
    if (!this.ready || this.destroyed) return;
    this.last = s;
    const now = performance.now();
    const sc = this.app.screen.width / W;
    this.root.scale.set(sc);
    this.used.clear();
    this.picUsed.clear();

    const level = levelOf(s);
    const key = `${level.id}|${this.look.wall}|${this.look.floor}`;
    if (key !== this.bgKey) {
      this.bgKey = key;
      this.drawBackground(s);
    }

    const g = this.g;
    g.clear();
    this.top.clear();
    const rects = stationRects(level.stations);
    const me =
      opts.mySeat === null ? null : (s.players.find((p) => p.seat === opts.mySeat) ?? null);

    this.drawSign(s);
    this.drawOrders(s, now);
    this.drawShelf(s, now);

    // Stations, with your own spot outlined and arrows where you could go.
    const helpful = me && s.phase === "playing" ? helpfulStations(s, me) : [];
    for (const id of level.stations) {
      const r = rects[id];
      const mine = me && !me.walk && me.at === id;
      if (mine) {
        g.roundRect(r.x - 3, r.y - 6, r.w + 6, STATION_H + 10, 14).stroke({
          width: 3,
          color: this.look.accent,
          alpha: 0.9,
        });
      }
      this.drawStation(id, r, s, now);
      if (helpful.includes(id) && !mine) {
        const ax = r.x + r.w / 2;
        const ay = r.y - 14 + Math.sin(now / 180) * 4;
        g.poly([ax - 10, ay - 10, ax + 10, ay - 10, ax, ay + 2]).fill({
          color: this.look.accent,
          alpha: 0.95,
        });
      }
      this.label(`st-${id}`, STATION_NAMES[id], r.x + r.w / 2, COUNTER_FRONT + 21, 15, 0xf6ead8, {
        bold: true,
      });
    }

    this.drawChefs(s, opts.mySeat, now);
    const dog = dogSpot(s);
    if (dog && s.dog) {
      if (s.dog.phase === "leaving" && s.dog.withTray && !this.stolen) {
        this.stolen = { id: 0, filling: "buff", cook: "steamed", achar: false, jhol: false };
      }
      if (!s.dog || s.dog.phase === "coming") this.stolen = null;
      drawDog(
        g,
        dog.x,
        dog.y,
        dog.facing,
        now,
        s.dog.phase === "leaving" && s.dog.withTray ? this.stolen : null,
      );
      if (s.dog.phase === "coming") {
        this.label(
          "dog-tip",
          "Tap to shoo!",
          dog.x,
          dog.y - 44 + Math.sin(now / 120) * 2,
          15,
          0xffffff,
          { bold: true, top: true },
        );
        this.top
          .roundRect(dog.x - 54, dog.y - 56, 108, 24, 12)
          .fill({ color: this.look.danger, alpha: 0.9 });
      }
    } else this.stolen = null;

    // Load shedding: the lights go down, a candle keeps going.
    if (s.powerOffMs > 0) {
      this.top.rect(0, 0, W, H).fill({ color: 0x05060c, alpha: 0.45 });
      const r = rects.steamer;
      if (r) {
        const flick = 0.85 + Math.sin(now / 70) * 0.08 + Math.sin(now / 23) * 0.05;
        this.top.circle(r.x + r.w / 2, r.y + 40, 70 * flick).fill({ color: 0xffb347, alpha: 0.08 });
      }
      const secs = Math.ceil(s.powerOffMs / 1000);
      this.top.roundRect(W / 2 - 150, 140, 300, 34, 17).fill({ color: 0x111111, alpha: 0.8 });
      this.label("power", `Load shedding: ${secs} s`, W / 2, 157, 18, 0xffd27a, {
        bold: true,
        top: true,
      });
    }

    this.drawFloats(s, opts.events, now);

    if (s.phase === "countdown") {
      const n = Math.ceil(s.countdownMs / 1000);
      this.top.rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.35 });
      this.label("count", n > 0 ? String(n) : "Go!", W / 2, H / 2 - 20, 120, 0xffffff, {
        bold: true,
        top: true,
        heading: true,
      });
      this.label("count-sub", level.place, W / 2, H / 2 + 60, 26, 0xffffff, { top: true });
    }

    for (const [k, sp] of this.picPool) {
      if (this.picUsed.has(k)) continue;
      if (k.startsWith("o-")) {
        sp.destroy();
        this.picPool.delete(k);
      } else sp.visible = false;
    }
    for (const [k, entry] of this.pool) {
      if (this.used.has(k)) continue;
      // Labels for orders and floating coins come and go: free them.
      if (k.startsWith("o-") || k.startsWith("float-")) {
        entry.t.destroy();
        this.pool.delete(k);
      } else entry.t.visible = false;
    }
  }

  // ---- pieces of the picture ----------------------------------------------

  private drawBackground(s: GameState) {
    const L = this.look;
    const bg = this.bg;
    const level = levelOf(s);
    bg.clear();
    bg.rect(0, 0, W, COUNTER_TOP).fill(L.wall);
    // Bricks on the back wall, each a slightly different tone.
    const rand = rng(21);
    for (let y = 132; y < COUNTER_TOP; y += 30) {
      for (let x = (y / 30) % 2 ? 0 : -24; x < W; x += 48) {
        const tone = rand();
        const c =
          tone < 0.33
            ? darken(L.wallTile, 0.08)
            : tone < 0.66
              ? L.wallTile
              : lighten(L.wallTile, 0.06);
        bg.roundRect(x + 2, y + 2, 44, 26, 3).fill(c);
        bg.rect(x + 4, y + 3, 40, 2).fill({ color: 0xffffff, alpha: 0.05 });
      }
    }
    // Soot from the stoves darkens the wall towards the top.
    const soot = luma(L.wall) > 0.6 ? 0.015 : 0.035;
    for (let i = 0; i < 6; i++)
      bg.rect(0, 0, W, 132 + ((COUNTER_TOP - 132) * (0.18 * (6 - i))) / 6).fill({
        color: 0x000000,
        alpha: soot,
      });
    bg.rect(0, 126, W, 6).fill(L.wallTrim);
    // Order rail.
    bg.rect(8, 6, W - 16, 5).fill(METAL.mid);
    // Door to the street (where the dog comes in).
    const d = DOOR;
    bg.rect(d.x - 8, d.y - 8, d.w + 16, d.h + 8).fill(WOOD.dark);
    bg.rect(d.x, d.y, d.w, d.h).fill(mix(0x9fc5e8, L.wall, 0.25));
    bg.rect(d.x, d.y + d.h - 40, d.w, 40).fill(0x8f8a80);
    for (let i = 0; i < 9; i++) {
      bg.moveTo(d.x + 6 + i * 11, d.y)
        .lineTo(d.x + 6 + i * 11, d.y + 64)
        .stroke({ width: 2, color: [0xc0392b, 0xf1c40f, 0x27ae60][i % 3], alpha: 0.8 });
    }
    // Window with the shop sign above it.
    const wx = 800;
    bg.rect(wx, 150, 180, 112).fill(WOOD.dark);
    bg.rect(wx + 8, 158, 164, 96).fill(mix(0xbfd8ec, L.wall, 0.2));
    bg.rect(wx + 86, 158, 8, 96).fill(WOOD.dark);
    bg.rect(wx + 8, 202, 164, 6).fill(WOOD.dark);
    if (level.id === 3) {
      // Wedding: strings of marigold.
      for (let i = 0; i < 14; i++)
        bg.circle(wx + 14 + i * 12, 160 + Math.sin(i / 2) * 6, 5).fill(i % 2 ? 0xf39c12 : 0xe67e22);
    }
    // Pass shelf.
    bg.roundRect(SHELF.x - 10, SHELF.y + SHELF.h - 16, SHELF.w + 20, 18, 4).fill(WOOD.mid);
    bg.rect(SHELF.x - 10, SHELF.y + SHELF.h - 16, SHELF.w + 20, 4).fill(WOOD.light);
    bg.rect(SHELF.x + 20, SHELF.y + SHELF.h, 10, 16).fill(WOOD.dark);
    bg.rect(SHELF.x + SHELF.w - 30, SHELF.y + SHELF.h, 10, 16).fill(WOOD.dark);
    // Counter along the stations.
    bg.rect(0, COUNTER_TOP, W, 16).fill(L.counterTop);
    bg.rect(0, COUNTER_TOP, W, 3).fill({ color: 0xffffff, alpha: 0.18 });
    const front = { x: 0, y: COUNTER_FRONT, w: W, h: STATION_Y + STATION_H - COUNTER_FRONT };
    bg.rect(front.x, front.y, front.w, front.h).fill(L.counterFront);
    woodGrain(bg, front, L.counterFront, { seed: 4, lines: 10, alpha: 0.18 });
    // Floor.
    const fy = STATION_Y + STATION_H;
    bg.rect(0, fy, W, H - fy).fill(L.floor);
    // Stone flags of slightly different tones.
    for (let y = fy; y < H; y += 52) {
      for (let x = ((y - fy) / 52) % 2 ? -52 : 0; x < W; x += 104) {
        const tone = rand();
        if (tone > 0.6)
          bg.rect(x + 1, y + 1, 102, 50).fill({
            color: tone > 0.8 ? 0xffffff : 0x000000,
            alpha: 0.04,
          });
      }
    }
    for (let y = fy; y < H; y += 52) {
      bg.moveTo(0, y).lineTo(W, y).stroke({ width: 1, color: L.floorLine, alpha: 0.6 });
      for (let x = ((y - fy) / 52) % 2 ? 0 : 52; x < W; x += 104) {
        bg.moveTo(x, y)
          .lineTo(x, y + 52)
          .stroke({ width: 1, color: L.floorLine, alpha: 0.6 });
      }
    }
    // Shadow under the counter, and the warm light of the kitchen on the floor.
    for (let i = 0; i < 5; i++) bg.rect(0, fy, W, 4 + i * 5).fill({ color: 0x000000, alpha: 0.05 });
    for (let i = 1; i <= 5; i++) {
      bg.ellipse(W / 2, fy + (H - fy) * 0.45, W * 0.12 * i, (H - fy) * 0.12 * i).fill({
        color: 0xffe2a8,
        alpha: 0.012,
      });
    }
    lightAndVignette(bg, { x: 0, y: 0, w: W, h: H }, 0, {
      light: 0,
      shade: luma(L.floor) > 0.6 ? 0.07 : 0.18,
    });
  }

  private drawSign(s: GameState) {
    const level = levelOf(s);
    const g = this.g;
    g.roundRect(812, 132, 156, 22, 6).fill(0x7b2d26);
    const name = level.id === 3 ? "Wedding kitchen" : `${level.name} Momo Pasal`;
    this.label("sign", name, 890, 143, 13, 0xf8e7c4, { bold: true, heading: true });
  }

  private drawOrders(s: GameState, now: number) {
    const g = this.g;
    s.orders.slice(0, 6).forEach((o, i) => {
      const r = ticketRect(i);
      const share = o.leftMs / o.patienceMs;
      const shake = share < 0.2 ? Math.sin(now / 40 + i) * 2 : 0;
      const x = r.x + shake;
      g.moveTo(x + r.w / 2, 6)
        .lineTo(x + r.w / 2, r.y + 8)
        .stroke({ width: 2, color: METAL.dark });
      g.roundRect(x + 2, r.y + 4, r.w, r.h, 8).fill({ color: 0x000000, alpha: 0.18 });
      g.roundRect(x, r.y + 2, r.w, r.h, 8).fill(PAPER.face);
      if (o.vip) g.roundRect(x, r.y + 2, r.w, r.h, 8).stroke({ width: 3, color: 0xd4a017 });
      const band = o.style === "fried" ? FOOD.fried : o.style === "jhol" ? FOOD.jhol : METAL.mid;
      g.roundRect(x, r.y + 2, r.w, 8, 4).fill(band);
      g.circle(x + r.w / 2, r.y + 8, 3).fill(METAL.dark);
      const mood: Mood = share > 0.5 ? "happy" : share > 0.2 ? "ok" : "cross";
      if (!this.facePic(`o-f-${o.id}`, x + 28, r.y + 40, 18, share))
        drawFace(g, x + 28, r.y + 40, 18, o.face, mood, o.vip);
      drawTray(g, x + r.w - 40, r.y + 44, 0.62, dishFor(o), now);
      this.label(`o-a-${o.id}`, FILLING_NAMES[o.filling], x + 10, r.y + 76, 14, PAPER.ink, {
        ax: 0,
        bold: true,
      });
      this.label(
        `o-b-${o.id}`,
        STYLE_NAMES[o.style],
        x + 10,
        r.y + 92,
        13,
        mix(PAPER.ink, PAPER.face, 0.3),
        { ax: 0 },
      );
      if (o.vip || o.rush) {
        const tag = o.vip ? "Regular" : levelOf(s).id === 3 ? "Guest" : "Tourist";
        g.roundRect(x + r.w - 62, r.y + 80, 56, 18, 9).fill(o.vip ? 0xd4a017 : 0x2f78c4);
        this.label(`o-c-${o.id}`, tag, x + r.w - 34, r.y + 89, 11, 0xffffff, { bold: true });
      }
      // Patience bar.
      const bw = r.w - 16;
      g.roundRect(x + 8, r.y + r.h - 6, bw, 6, 3).fill(PAPER.line);
      const color = share > 0.5 ? 0x3fa45b : share > 0.2 ? 0xe0a526 : 0xd0453a;
      g.roundRect(x + 8, r.y + r.h - 6, Math.max(4, bw * share), 6, 3).fill(color);
    });
    if (!s.orders.length && s.phase === "playing") {
      this.label("no-orders", "Waiting for customers…", W / 2, 60, 18, this.look.muted);
    }
  }

  private drawShelf(s: GameState, now: number) {
    const g = this.g;
    this.label("shelf", "Pass shelf", SHELF.x + SHELF.w / 2, SHELF.y - 6, 13, this.look.muted, {
      bold: true,
    });
    s.pass.forEach((tray, i) => {
      const r = passRect(i, s.pass.length);
      if (tray) drawTray(g, r.x + r.w / 2, r.y + r.h / 2 + 2, 0.78, tray, now);
      else
        g.roundRect(r.x + 14, r.y + 6, r.w - 28, r.h - 10, 10).stroke({
          width: 2,
          color: this.look.muted,
          alpha: 0.35,
        });
    });
  }

  private drawCookSlots(
    slots: CookSlot[],
    kind: "steamer" | "fryer",
    r: Rect,
    s: GameState,
    now: number,
  ) {
    const g = this.g;
    const n = slots.length;
    const cols = n <= 2 ? n : 2;
    const rows = Math.ceil(n / cols);
    const cellW = (r.w - 16) / cols;
    const cellH = 84 / rows;
    const rad = Math.min(cellW, cellH) / 2 - 3;
    const off = kind === "steamer" && s.powerOffMs > 0;
    slots.forEach((slot, i) => {
      const cx = r.x + 8 + cellW * (i % cols) + cellW / 2;
      const cy = r.y + 10 + cellH * Math.floor(i / cols) + cellH / 2;
      if (kind === "steamer") {
        g.circle(cx, cy, rad).fill(METAL.dark);
        g.circle(cx, cy, rad - 3).fill(METAL.mid);
        g.circle(cx, cy, rad - 7).fill(mix(METAL.light, METAL.mid, 0.4));
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU;
          g.circle(cx + Math.cos(a) * (rad - 12), cy + Math.sin(a) * (rad - 12), 1.5).fill(
            METAL.dark,
          );
        }
      } else {
        g.circle(cx, cy, rad).fill(0x2b2b2e);
        g.circle(cx, cy, rad - 4).fill(0xc98a1e);
        g.circle(cx - rad * 0.2, cy - rad * 0.2, rad * 0.5).fill({ color: 0xf2c14e, alpha: 0.5 });
      }
      if (!slot.tray) return;
      const ms = slot.ms;
      const cook =
        ms >= burnMs(kind)
          ? "burnt"
          : ms >= readyMs(kind)
            ? kind === "steamer"
              ? "steamed"
              : "fried"
            : "raw";
      drawTray(g, cx, cy, (rad - 6) / 36, { ...slot.tray, cook }, now);
      if (kind === "fryer" && cook !== "burnt") {
        for (let k = 0; k < 4; k++) {
          const a = now / 300 + k * 1.7;
          g.circle(cx + Math.cos(a) * rad * 0.7, cy + Math.sin(a * 1.3) * rad * 0.7, 2.5).fill({
            color: 0xfff0b3,
            alpha: 0.7,
          });
        }
      }
      // Progress ring: cooking, ready, about to spoil, spoiled.
      const ready = readyMs(kind);
      const spoil = burnMs(kind);
      let color = this.look.accent;
      let frac = ms / ready;
      if (ms >= spoil) {
        color = 0x2a1d16;
        frac = 1;
      } else if (ms >= ready) {
        const left = (spoil - ms) / (spoil - ready);
        frac = left;
        color = left < 0.35 ? (Math.floor(now / 160) % 2 ? 0xd0453a : 0xffd27a) : 0x3fa45b;
      }
      g.moveTo(cx + rad, cy)
        .arc(cx, cy, rad, 0, TAU)
        .stroke({ width: 4, color: 0x000000, alpha: 0.25 });
      g.moveTo(cx + Math.cos(-Math.PI / 2) * rad, cy + Math.sin(-Math.PI / 2) * rad)
        .arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, frac))
        .stroke({ width: 4, color, cap: "round" });
      if (kind === "steamer" && !off && ms < spoil) {
        for (let k = 0; k < 3; k++) {
          const rise = (now / 25 + k * 22 + i * 9) % 60;
          g.circle(
            cx - 10 + k * 10 + Math.sin(rise / 9) * 4,
            cy - rad - rise * 0.6,
            6 + rise / 10,
          ).fill({ color: 0xffffff, alpha: 0.35 * (1 - rise / 60) });
        }
      }
    });
    if (off)
      this.label("steam-off", "OFF", r.x + r.w / 2, r.y + 92, 14, 0xffd27a, {
        bold: true,
        top: true,
      });
  }

  private drawStation(id: StationId, r: Rect, s: GameState, now: number) {
    const g = this.g;
    const cx = r.x + r.w / 2;
    switch (id) {
      case "fold": {
        g.roundRect(r.x + 6, r.y + 30, r.w - 12, 66, 8).fill(mix(WOOD.light, 0xffffff, 0.25));
        g.roundRect(r.x + 6, r.y + 30, r.w - 12, 66, 8).stroke({ width: 2, color: WOOD.mid });
        for (let k = 0; k < 10; k++) {
          g.circle(r.x + 16 + ((k * 37) % (r.w - 30)), r.y + 40 + ((k * 23) % 50), 2).fill({
            color: 0xffffff,
            alpha: 0.6,
          });
        }
        // Wrappers and the filling bowl.
        for (let k = 0; k < 3; k++)
          g.circle(r.x + 24 + k * 6, r.y + 62 - k * 3, 12)
            .fill(FOOD.dough)
            .stroke({ width: 1, color: FOOD.doughShade });
        const bx = r.x + r.w - 32;
        g.circle(bx, r.y + 56, 20).fill(METAL.mid);
        g.circle(bx, r.y + 56, 16).fill(FOOD.filling[s.fold.filling]);
        for (let k = 0; k < 5; k++)
          g.circle(bx - 8 + k * 4, r.y + 52 + (k % 2) * 6, 2).fill({ color: 0xffffff, alpha: 0.3 });
        // Folding: momos appear as you tap.
        for (let k = 0; k < s.fold.taps; k++) {
          drawMomo(g, r.x + 26 + (k % 3) * 18, r.y + 18 + Math.floor(k / 3) * 0, 7, "raw", k);
        }
        const pips = TUNING.foldTaps;
        for (let k = 0; k < pips; k++) {
          g.circle(cx - (pips - 1) * 6 + k * 12, r.y + 84, 4).fill(
            k < s.fold.taps ? this.look.accent : { color: 0x000000, alpha: 0.2 },
          );
        }
        this.label(
          "fold-filling",
          FILLING_NAMES[s.fold.filling],
          bx,
          r.y + 22,
          12,
          this.look.text,
          { bold: true },
        );
        break;
      }
      case "steamer":
      case "fryer": {
        g.roundRect(r.x + 4, r.y + 4, r.w - 8, 92, 8).fill(0x3a3a3f);
        g.roundRect(r.x + 4, r.y + 4, r.w - 8, 92, 8).stroke({ width: 2, color: 0x222225 });
        this.drawCookSlots(s[id], id, r, s, now);
        break;
      }
      case "jhol": {
        g.roundRect(r.x + 10, r.y + 78, r.w - 20, 18, 4).fill(0x3a3a3f);
        const pr = Math.min(r.w / 2 - 14, 40);
        g.ellipse(cx, r.y + 58, pr + 6, pr * 0.55 + 4).fill(METAL.dark);
        g.ellipse(cx, r.y + 54, pr, pr * 0.5).fill(METAL.mid);
        const level = s.pot.servings / TUNING.potServings;
        if (level > 0) {
          g.ellipse(
            cx,
            r.y + 54 + (1 - level) * 8,
            pr - 5,
            (pr - 5) * 0.45 * (0.4 + 0.6 * level),
          ).fill(FOOD.jhol);
          for (let k = 0; k < 3; k++) {
            const a = now / 400 + k * 2;
            g.circle(cx + Math.cos(a) * pr * 0.4, r.y + 54 + Math.sin(a) * 6, 2).fill({
              color: 0xfff1c4,
              alpha: 0.7,
            });
          }
        }
        g.moveTo(cx + pr * 0.4, r.y + 50)
          .lineTo(cx + pr + 14, r.y + 14)
          .stroke({ width: 4, color: METAL.dark, cap: "round" });
        this.label(
          "pot",
          `${s.pot.servings}/${TUNING.potServings}`,
          cx,
          r.y + 18,
          13,
          this.look.text,
          { bold: true },
        );
        break;
      }
      case "achar": {
        // A grinding stone and two jars.
        g.roundRect(r.x + 10, r.y + 58, r.w - 50, 34, 8).fill(0x7d7a74);
        g.roundRect(r.x + 16, r.y + 64, r.w - 62, 22, 6).fill(0x8f8b84);
        g.roundRect(r.x + 22, r.y + 66, 46, 12, 6).fill(0x6a6760);
        g.circle(r.x + 54, r.y + 82, 6).fill(FOOD.achar);
        for (let k = 0; k < 2; k++) {
          const jx = r.x + r.w - 26;
          const jy = r.y + 20 + k * 38;
          g.roundRect(jx - 14, jy, 28, 32, 6).fill({ color: 0xe8f1f2, alpha: 0.6 });
          g.roundRect(jx - 12, jy + 8, 24, 22, 5).fill(k ? FOOD.achar : 0x8a9b3a);
          g.rect(jx - 15, jy - 4, 30, 6).fill(0xc0392b);
        }
        break;
      }
      case "serve": {
        g.rect(r.x + 8, r.y, r.w - 16, 92).fill(WOOD.dark);
        g.rect(r.x + 14, r.y + 6, r.w - 28, 70).fill(mix(0xbfd8ec, this.look.wall, 0.3));
        // Hungry customers peeking in.
        const waiting = Math.min(3, s.orders.length);
        for (let k = 0; k < waiting; k++) {
          const o = s.orders[k];
          const share = o.leftMs / o.patienceMs;
          const fx = r.x + 30 + k * ((r.w - 60) / 2);
          if (!this.facePic(`serve-${k}`, fx, r.y + 56, 13, share))
            drawFace(
              g,
              fx,
              r.y + 56,
              13,
              o.face,
              share > 0.5 ? "happy" : share > 0.2 ? "ok" : "cross",
              o.vip,
            );
        }
        g.rect(r.x + 8, r.y + 76, r.w - 16, 16).fill(WOOD.mid);
        g.circle(cx, r.y + 76, 9).fill(0xd4a017);
        g.rect(cx - 12, r.y + 76, 24, 4).fill(0x9c7612);
        break;
      }
      case "bin": {
        g.roundRect(cx - 24, r.y + 36, 48, 58, 6).fill(0x5f6b5c);
        g.roundRect(cx - 28, r.y + 28, 56, 12, 4).fill(0x4a5448);
        for (let k = -1; k <= 1; k++)
          g.rect(cx + k * 12 - 2, r.y + 46, 4, 40).fill({ color: 0x000000, alpha: 0.2 });
        break;
      }
    }
  }

  private drawChefs(s: GameState, mySeat: number | null, now: number) {
    const g = this.g;
    const stations = levelOf(s).stations;
    // Cooks sharing a station stand side by side.
    const spots = s.players.map((p) => ({ p, spot: playerSpot(s, p) }));
    const sorted = [...spots].sort(
      (a, b) => (a.p.seat === mySeat ? 1 : 0) - (b.p.seat === mySeat ? 1 : 0),
    );
    for (const { p, spot } of sorted) {
      const same = spots.filter((o) => Math.abs(o.spot - spot) < 0.3);
      const idx = same.findIndex((o) => o.p.seat === p.seat);
      const x = spotX(stations, spot) + (idx - (same.length - 1) / 2) * 62;
      const y = CHEF_Y;
      const color = SEAT_COLORS[p.seat % 4];
      drawChef(g, x, y, color, SKIN[(p.seat * 2 + 1) % SKIN.length], now / 1000 + p.seat, !!p.walk);
      if (p.hand) drawTray(g, x, y + 2, 0.62, p.hand, now);
      if (p.busy) {
        const k = 1 - p.busy.leftMs / p.busy.totalMs;
        const bx = x + 40;
        const byy = y - 44;
        g.circle(bx, byy, 12).fill({ color: 0x000000, alpha: 0.45 });
        g.moveTo(bx, byy - 12)
          .arc(bx, byy, 12, -Math.PI / 2, -Math.PI / 2 + TAU * k)
          .stroke({ width: 4, color: 0xffffff });
      }
      if (p.seat === mySeat && s.players.length > 1) {
        g.ellipse(x, y + 46, 34 + Math.sin(now / 200) * 2, 10).stroke({
          width: 3,
          color: this.look.accent,
        });
      }
      const name = p.seat === mySeat && s.players.length > 1 ? `${p.name} (you)` : p.name;
      const ny = y + 65 + (idx % 2) * 26;
      g.roundRect(x - 50, ny - 11, 100, 22, 11).fill({ color: 0x000000, alpha: 0.35 });
      this.label(`name-${p.seat}`, name, x, ny, 13, 0xffffff, { bold: true });
    }
  }

  private drawFloats(s: GameState, events: GameEvent[], now: number) {
    const rects = stationRects(levelOf(s).stations);
    for (const e of events) {
      if (e.coins === undefined || e.coins === 0) continue;
      let x = W / 2;
      let y = 140;
      if (e.kind === "serve" && rects.serve)
        [x, y] = [rects.serve.x + rects.serve.w / 2, STATION_Y - 10];
      else if (e.kind === "bin" && rects.bin)
        [x, y] = [rects.bin.x + rects.bin.w / 2, STATION_Y - 10];
      else if (e.kind === "dogStole") [x, y] = [DOOR.x + DOOR.w + 40, DOOR.y + 40];
      this.floats.push({
        id: ++this.floatId,
        text: e.coins > 0 ? `+${e.coins}` : `${e.coins}`,
        x,
        y,
        color: e.coins > 0 ? 0x3fa45b : this.look.danger,
        born: now,
      });
    }
    this.floats = this.floats.filter((f) => now - f.born < 1400);
    this.floats.forEach((f) => {
      const k = (now - f.born) / 1400;
      this.label(`float-${f.id}`, f.text, f.x, f.y - k * 50, 28, f.color, {
        bold: true,
        top: true,
        alpha: 1 - k * k,
        heading: true,
      });
    });
  }
}
