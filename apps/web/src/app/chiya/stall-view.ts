/**
 * PixiJS drawing for Chiya Pasal: the street, the stall (cart, shop, tea
 * house or café), the stoves with their kettles, and the customers waiting
 * in line. Every colour comes from the theme (theme.games.chiya).
 *
 * It knows nothing about the rules: the game calls sync() every frame with
 * the queue, and events() with what just happened.
 */

import {
  type Customer,
  type CustomerType,
  type ItemId,
  type Progress,
  type ShopEvent,
  STAGES,
} from "@khelghar/chiya";
import type { ChiyaLook, Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, type Texture } from "pixi.js";
import { woodGrain } from "@/lib/art";
import { loadArtAnims } from "@/lib/art/images";

/** Signboard words per stage (Latin letters, so every device can show them). */
const SIGN = ["CHIYA", "CHIYA PASAL", "CHIYA GHAR", "CAFÉ"];

interface Person {
  id: number;
  root: Container;
  body: Graphics;
  bubble: Container;
  bubbleBg: Graphics;
  ring: Graphics;
  x: number;
  targetX: number;
  /** Walking off: -1 left, +1 right, 0 still in line. */
  leaving: 0 | 1 | -1;
  happy: boolean;
  bob: number;
  item: ItemId;
  /** Picture customer (lib/art/images.ts): standing, holding a glass, drinking, walking. */
  pic?: Sprite;
  frames?: Texture[];
}

interface Puff {
  g: Graphics;
  life: number;
  vx: number;
  vy: number;
}

interface Floater {
  t: Text;
  life: number;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** An arc that starts its own path (Pixi would otherwise join it to the last point). */
function arc(g: Graphics, cx: number, cy: number, r: number, a0: number, a1: number) {
  return g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r).arc(cx, cy, r, a0, a1);
}

function mix(a: number, b: number, t: number) {
  const ar = (a >> 16) & 255,
    ag = (a >> 8) & 255,
    ab = a & 255;
  const br = (b >> 16) & 255,
    bg = (b >> 8) & 255,
    bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * t) << 16) |
    (Math.round(ag + (bg - ag) * t) << 8) |
    Math.round(ab + (bb - ab) * t)
  );
}

export class StallView {
  private app = new Application();
  private scene = new Graphics();
  private signLayer = new Container();
  private stoveLayer = new Graphics();
  private steam = new Container();
  private people = new Container();
  private fx = new Container();
  private ready = false;
  private destroyed = false;
  private progress: Progress | null = null;
  private persons = new Map<number, Person>();
  private customerArt: Partial<Record<CustomerType, Texture[]>> | null = null;
  private puffs: Puff[] = [];
  private floaters: Floater[] = [];
  private queue: readonly Customer[] = [];
  private time = 0;
  private sceneKey = "";
  private flash = 0;

  constructor(
    private theme: Theme,
    private onTap: () => void,
  ) {}

  private get look(): ChiyaLook {
    return this.theme.games.chiya;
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
    this.app.canvas.style.cursor = "pointer";
    this.app.stage.addChild(
      this.scene,
      this.signLayer,
      this.stoveLayer,
      this.steam,
      this.people,
      this.fx,
    );
    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = this.app.screen;
    this.app.stage.on("pointerdown", () => this.onTap());
    this.app.renderer.on("resize", () => {
      this.sceneKey = "";
      this.redraw();
    });
    this.app.ticker.add((t) => this.frame(t.deltaMS / 1000));
    void loadArtAnims("chiya", ["student", "oldman", "porter", "tourist"] as const).then((a) => {
      if (this.destroyed || !a.student) return;
      // Which picture customer stands in for which kind of customer.
      this.customerArt = {
        student: a.student,
        office: a.oldman ?? a.student,
        driver: a.porter ?? a.student,
        trekker: a.tourist ?? a.student,
      };
    });
    this.ready = true;
    this.redraw();
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.sceneKey = "";
    for (const p of this.persons.values()) p.root.destroy({ children: true });
    this.persons.clear();
    this.redraw();
  }

  setProgress(p: Progress) {
    this.progress = p;
    this.redraw();
  }

  // ---- geometry ----------------------------------------------------------

  private get W() {
    return this.app.screen.width;
  }
  private get H() {
    return this.app.screen.height;
  }
  /** One unit: the scene is laid out in units of a hundredth of the height. */
  private get u() {
    return this.H / 100;
  }
  private get groundY() {
    return this.H * 0.8;
  }
  /** Left edge of the stall; customers line up to the left of it. */
  private get stallX() {
    return this.W * (this.W > this.H * 1.3 ? 0.5 : 0.46);
  }
  private get counterX() {
    return this.stallX + 2 * this.u;
  }
  private get spacing() {
    return Math.min(13 * this.u, (this.counterX - 4 * this.u) / 6);
  }
  private slotX(i: number) {
    return this.counterX - 7 * this.u - i * this.spacing;
  }

  // ---- static scene ------------------------------------------------------

  private redraw() {
    if (!this.ready || !this.progress) return;
    const p = this.progress;
    const key = [
      this.W,
      this.H,
      this.theme.id,
      p.stage,
      p.upgrades.stove,
      p.upgrades.bench,
      p.upgrades.sign,
      p.upgrades.wifi,
      p.upgrades.radio,
    ].join("|");
    if (key === this.sceneKey) return;
    this.sceneKey = key;
    this.drawScene();
  }

  private drawScene() {
    const g = this.scene;
    const L = this.look;
    const { W, H, u } = this;
    const p = this.progress!;
    g.clear();

    // Sky in soft bands.
    const bands = 36;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (i * this.groundY) / bands, W, this.groundY / bands + 1).fill(
        mix(L.sky[0], L.sky[1], i / (bands - 1)),
      );
    }
    if (L.skyDots.length) {
      const r = rng(7);
      for (let i = 0; i < 40; i++) {
        g.circle(r() * W, r() * this.groundY * 0.6, (0.2 + r() * 0.35) * u).fill({
          color: L.skyDots[i % L.skyDots.length],
          alpha: 0.5 + r() * 0.5,
        });
      }
    }
    // Far mountains, pale with haze, behind the hills.
    const rf = rng(19);
    g.moveTo(0, this.groundY - 26 * u);
    for (let x = 0; x <= W + 30 * u; x += 18 * u) g.lineTo(x, this.groundY - (24 + rf() * 22) * u);
    g.lineTo(W, this.groundY)
      .lineTo(0, this.groundY)
      .closePath()
      .fill(mix(L.hills, L.sky[1], 0.55));
    // Hills on the skyline (always the same shape).
    const r = rng(3);
    g.moveTo(0, this.groundY - 18 * u);
    for (let x = 0; x <= W + 20 * u; x += 10 * u) g.lineTo(x, this.groundY - (14 + r() * 14) * u);
    g.lineTo(W, this.groundY).lineTo(0, this.groundY).closePath().fill(L.hills);
    g.moveTo(0, this.groundY - 8 * u);
    for (let x = 0; x <= W + 20 * u; x += 14 * u) g.lineTo(x, this.groundY - (5 + r() * 8) * u);
    g.lineTo(W, this.groundY)
      .lineTo(0, this.groundY)
      .closePath()
      .fill(mix(L.hills, L.street, 0.45));

    // Street: a stone kerb, worn tarmac with patches, and the centre line.
    g.rect(0, this.groundY, W, H - this.groundY).fill(L.street);
    g.rect(0, this.groundY, W, 2.2 * u).fill(mix(L.street, 0xffffff, 0.12));
    for (let x = 0; x < W; x += 9 * u)
      g.rect(x, this.groundY, 0.3 * u, 2.2 * u).fill({ color: 0x000000, alpha: 0.18 });
    const rs = rng(29);
    for (let i = 0; i < 26; i++) {
      g.ellipse(
        rs() * W,
        this.groundY + (4 + (rs() * (H - this.groundY - 6 * u)) / u) * u,
        (2 + rs() * 6) * u,
        (0.5 + rs()) * u,
      ).fill({
        color: rs() < 0.5 ? 0x000000 : 0xffffff,
        alpha: 0.05,
      });
    }
    for (let x = u * 2; x < W; x += 12 * u)
      g.rect(x, this.groundY + 12 * u, 6 * u, 0.8 * u).fill(L.streetLine);
    g.rect(0, this.groundY + 2.2 * u, W, 0.8 * u).fill(mix(L.street, 0x000000, 0.25));

    if (p.stage === 0) this.drawCart(g);
    else this.drawShop(g, p.stage);

    // Benches in front for waiting customers.
    for (let b = 0; b < Math.min(p.upgrades.bench, 2); b++) {
      const bx = this.slotX(1 + b * 3) - 6 * u;
      g.rect(bx, this.groundY - 6 * u, 16 * u, 1.6 * u).fill(L.wood);
      g.rect(bx + u, this.groundY - 4.4 * u, 1.2 * u, 4.4 * u).fill(L.woodDark);
      g.rect(bx + 13.8 * u, this.groundY - 4.4 * u, 1.2 * u, 4.4 * u).fill(L.woodDark);
    }
    // Radio on the counter.
    if (p.upgrades.radio > 0) {
      const rx = this.counterX + 1.5 * u,
        ry = this.counterTop - 5 * u;
      g.roundRect(rx, ry, 7 * u, 4.6 * u, 0.8 * u).fill(L.woodDark);
      g.circle(rx + 2.2 * u, ry + 2.3 * u, 1.4 * u).fill(mix(L.woodDark, L.wood, 0.6));
      g.rect(rx + 4.4 * u, ry + 1.2 * u, 1.8 * u, 0.5 * u).fill(L.sign.text);
      g.moveTo(rx + 6 * u, ry)
        .lineTo(rx + 8.5 * u, ry - 4 * u)
        .stroke({ width: 0.3 * u, color: L.woodDark });
    }
    this.layoutStoves();
  }

  private counterTop = 0;
  private stoveSpots: { x: number; y: number }[] = [];

  private drawCart(g: Graphics) {
    const L = this.look,
      u = this.u;
    const x = this.counterX,
      w = Math.min(46 * u, this.W - x - 3 * u);
    const top = this.groundY - 26 * u;
    this.counterTop = top;
    // Awning poles and striped awning.
    g.rect(x + u, top - 30 * u, 1.2 * u, 30 * u).fill(L.woodDark);
    g.rect(x + w - 2.2 * u, top - 30 * u, 1.2 * u, 30 * u).fill(L.woodDark);
    this.awning(g, x - 2 * u, top - 34 * u, w + 4 * u, 6 * u);
    // Sign hanging under the awning.
    this.signboard(g, x + w / 2, top - 22 * u, Math.min(w * 0.6, 26 * u), 0);
    // Cart body and wheels.
    g.roundRect(x, top, w, 14 * u, u).fill(L.wood);
    for (let i = 1; i < 5; i++) g.rect(x, top + i * 2.8 * u, w, 0.3 * u).fill(L.woodDark);
    g.rect(x - u, top - 1.2 * u, w + 2 * u, 1.6 * u).fill(L.woodDark);
    for (const wx of [x + 8 * u, x + w - 8 * u]) {
      g.circle(wx, this.groundY - 5.5 * u, 5.5 * u).fill(L.woodDark);
      g.circle(wx, this.groundY - 5.5 * u, 3.8 * u).fill(L.wood);
      g.circle(wx, this.groundY - 5.5 * u, 1.2 * u).fill(L.woodDark);
    }
    // A stool.
    g.rect(x + w + u, this.groundY - 8 * u, 7 * u, 1.4 * u).fill(L.wood);
    g.rect(x + w + 2 * u, this.groundY - 6.6 * u, u, 6.6 * u).fill(L.woodDark);
    g.rect(x + w + 6 * u, this.groundY - 6.6 * u, u, 6.6 * u).fill(L.woodDark);
    this.stoveSpots = [{ x: x + w * 0.35, y: top }];
    this.shelf(g, x + w * 0.62, top, w * 0.3);
  }

  private drawShop(g: Graphics, stage: number) {
    const L = this.look,
      u = this.u;
    const x = this.stallX,
      right = this.W + 2 * u;
    const w = right - x;
    const storeys = stage >= 2 ? 2 : 1;
    const wallTop = this.groundY - (storeys === 2 ? 66 : 48) * u;
    const top = this.groundY - 22 * u;
    this.counterTop = top;
    // Walls, with a shaded side edge and a soft light from the left.
    g.rect(x, wallTop, w, this.groundY - wallTop).fill(L.wall);
    for (let i = 0; i < 6; i++)
      g.rect(x, wallTop, w, ((this.groundY - wallTop) * (0.25 * (6 - i))) / 6).fill({
        color: 0x000000,
        alpha: 0.025,
      });
    g.rect(x, wallTop, 2.2 * u, this.groundY - wallTop).fill(L.wallShade);
    // Brick lines on the tea house.
    if (stage === 2) {
      for (let y = wallTop + 3 * u; y < this.groundY; y += 3 * u)
        g.rect(x, y, w, 0.25 * u).fill({ color: L.wallShade, alpha: 0.5 });
    }
    // Roof.
    if (stage === 1) {
      // Tin roof with ridges.
      g.moveTo(x - 4 * u, wallTop)
        .lineTo(right, wallTop - 8 * u)
        .lineTo(right, wallTop + 2 * u)
        .lineTo(x - 4 * u, wallTop + 3 * u)
        .closePath()
        .fill(L.roof);
      for (let rx = x; rx < right; rx += 3 * u) {
        const t = (rx - x + 4 * u) / (right - x + 4 * u);
        g.moveTo(rx, wallTop - t * 8 * u + 3 * u * (1 - t))
          .lineTo(rx, wallTop + 2.6 * u)
          .stroke({ width: 0.3 * u, color: mix(L.roof, 0x000000, 0.3) });
      }
    } else {
      // Sloped tile roof with a wooden strut (tea house) or a flat café parapet.
      if (stage === 2) {
        g.moveTo(x - 6 * u, wallTop + 2 * u)
          .lineTo(x + 6 * u, wallTop - 8 * u)
          .lineTo(right, wallTop - 8 * u)
          .lineTo(right, wallTop + 2 * u)
          .closePath()
          .fill(L.roof);
        g.rect(x - 6 * u, wallTop + 2 * u, right - x + 6 * u, 1.2 * u).fill(L.woodDark);
      } else {
        g.rect(x - 2 * u, wallTop - 4 * u, right - x + 2 * u, 5 * u).fill(L.roof);
        g.rect(x - 2 * u, wallTop + u, right - x + 2 * u, 0.8 * u).fill(L.woodDark);
      }
    }
    // Upstairs carved windows (tea house and café).
    if (storeys === 2) {
      const winY = wallTop + 8 * u;
      for (let wx = x + 8 * u; wx + 12 * u < right; wx += 18 * u)
        this.carvedWindow(g, wx, winY, 12 * u, 14 * u, stage);
    }
    // Shop opening behind the counter, glowing warm.
    const openTop = top - 22 * u;
    g.rect(x + 4 * u, openTop, w - 6 * u, 22 * u).fill(mix(L.wallShade, 0x000000, 0.35));
    g.rect(x + 4 * u, openTop, w - 6 * u, 22 * u).fill({
      color: L.glow,
      alpha: stage === 3 ? 0.35 : 0.18,
    });
    // Hanging lamps in the café.
    if (stage === 3) {
      for (let lx = x + 14 * u; lx < right - 6 * u; lx += 16 * u) {
        g.moveTo(lx, openTop)
          .lineTo(lx, openTop + 2 * u)
          .stroke({ width: 0.25 * u, color: L.woodDark });
        g.moveTo(lx - 2 * u, openTop + 3.6 * u)
          .lineTo(lx, openTop + 1.8 * u)
          .lineTo(lx + 2 * u, openTop + 3.6 * u)
          .closePath()
          .fill(L.woodDark);
        g.circle(lx, openTop + 4 * u, 0.9 * u).fill(L.glow);
        g.circle(lx, openTop + 4.4 * u, 3 * u).fill({ color: L.glow, alpha: 0.16 });
      }
    }
    // Awning over the opening.
    this.awning(g, x - 3 * u, openTop - 5 * u, w + 3 * u, 5.5 * u);
    // Signboard above the awning.
    const signW = Math.min(w * 0.7, 40 * u);
    this.signboard(g, x + 4 * u + (w - 6 * u) / 2, openTop - 12 * u, signW, stage);
    // Counter, with wood grain and a shadow on the street in front.
    g.rect(x + 2 * u, this.groundY, w, 2.5 * u).fill({ color: 0x000000, alpha: 0.18 });
    g.rect(x + 2 * u, top, w, this.groundY - top).fill(L.wood);
    woodGrain(g, { x: x + 2 * u, y: top, w, h: this.groundY - top }, L.wood, {
      seed: 6,
      lines: 12,
      alpha: 0.16,
    });
    g.rect(x + u, top - 1.4 * u, w, 1.8 * u).fill(L.woodDark);
    for (let px = x + 6 * u; px < right; px += 10 * u)
      g.rect(px, top + 3 * u, 0.4 * u, this.groundY - top - 5 * u).fill({
        color: L.woodDark,
        alpha: 0.6,
      });
    // Wi-Fi sign.
    if (this.progress!.upgrades.wifi > 0) {
      const wx = right - 10 * u,
        wy = openTop + 4 * u;
      for (let i = 3; i >= 1; i--)
        arc(g, wx, wy + 4 * u, i * 1.3 * u, Math.PI * 1.25, Math.PI * 1.75).stroke({
          width: 0.5 * u,
          color: L.sign.text,
        });
      g.circle(wx, wy + 4 * u, 0.5 * u).fill(L.sign.text);
    }
    const n = STAGES[stage].maxStoves;
    const span = Math.min(w - 16 * u, n * 14 * u);
    this.stoveSpots = Array.from({ length: n }, (_, i) => ({
      x: x + 10 * u + (span / n) * (i + 0.5),
      y: top,
    }));
    this.shelf(g, x + 12 * u + span, top - 18 * u, Math.min(right - x - span - 16 * u, 24 * u));
  }

  private awning(g: Graphics, x: number, y: number, w: number, h: number) {
    const L = this.look,
      u = this.u;
    const stripe = 4 * u;
    let i = 0;
    for (let sx = x; sx < x + w; sx += stripe, i++) {
      const sw = Math.min(stripe, x + w - sx);
      g.rect(sx, y, sw, h).fill(L.awning[i % L.awning.length]);
      // Scalloped edge.
      g.circle(sx + sw / 2, y + h, sw / 2).fill(L.awning[i % L.awning.length]);
    }
    g.rect(x, y, w, 0.5 * u).fill({ color: 0x000000, alpha: 0.15 });
  }

  private signs: Text[] = [];
  private signboard(g: Graphics, cx: number, cy: number, w: number, stage: number) {
    const L = this.look,
      u = this.u;
    const h = 7 * u;
    g.roundRect(cx - w / 2, cy - h / 2, w, h, u).fill(L.sign.board);
    g.roundRect(
      cx - w / 2 + 0.6 * u,
      cy - h / 2 + 0.6 * u,
      w - 1.2 * u,
      h - 1.2 * u,
      0.6 * u,
    ).stroke({ width: 0.3 * u, color: L.sign.text, alpha: 0.6 });
    for (const t of this.signs) t.destroy();
    this.signs = [];
    const t = new Text({
      text: SIGN[stage],
      style: {
        fontFamily: this.theme.fonts.heading,
        fontSize: Math.max(10, 4 * u * (1 + (0.15 * (this.progress?.upgrades.sign ?? 0)) / 6)),
        fontWeight: "700",
        fill: L.sign.text,
        letterSpacing: 0.5 * u,
      },
    });
    t.anchor.set(0.5);
    t.position.set(cx, cy);
    if (t.width > w - 2 * u) t.scale.set((w - 2 * u) / t.width);
    this.signLayer.addChild(t);
    this.signs.push(t);
  }

  private carvedWindow(g: Graphics, x: number, y: number, w: number, h: number, stage: number) {
    const L = this.look,
      u = this.u;
    g.rect(x - u, y - u, w + 2 * u, h + 2 * u).fill(L.woodDark);
    g.rect(x, y, w, h).fill(
      stage === 3 ? { color: L.glow, alpha: 0.75 } : mix(L.woodDark, L.glow, 0.35),
    );
    // Lattice.
    for (let i = 1; i < 4; i++) g.rect(x + (w * i) / 4 - 0.2 * u, y, 0.4 * u, h).fill(L.wood);
    for (let i = 1; i < 4; i++) g.rect(x, y + (h * i) / 4 - 0.2 * u, w, 0.4 * u).fill(L.wood);
    // Carved lintel.
    g.rect(x - 2 * u, y - 2.4 * u, w + 4 * u, 1.6 * u).fill(L.wood);
    for (let i = 0; i < 6; i++)
      g.circle(x - u + ((w + 2 * u) * i) / 5, y - 1.6 * u, 0.45 * u).fill(L.woodDark);
  }

  /** Jars and glasses on a shelf. */
  private shelf(g: Graphics, x: number, y: number, w: number) {
    if (w < 6 * this.u) return;
    const L = this.look,
      u = this.u;
    g.rect(x, y - 0.6 * u, w, 0.8 * u).fill(L.woodDark);
    let i = 0;
    for (let jx = x + u; jx + 3 * u < x + w; jx += 4 * u, i++) {
      if (i % 2 === 0) {
        g.roundRect(jx, y - 5 * u, 3 * u, 4.4 * u, 0.6 * u).fill({ color: L.glass, alpha: 0.85 });
        g.roundRect(jx + 0.3 * u, y - 3 * u, 2.4 * u, 2.2 * u, 0.4 * u).fill(
          i % 4 === 0 ? L.tea : L.awning[1 % L.awning.length],
        );
        g.rect(jx - 0.2 * u, y - 5.6 * u, 3.4 * u, 0.9 * u).fill(L.woodDark);
      } else {
        this.glass(g, jx + 1.5 * u, y - 0.6 * u, 1, true);
      }
    }
  }

  /** A small chiya glass standing on (cx, bottom). */
  private glass(
    g: Graphics,
    cx: number,
    bottom: number,
    scale: number,
    full: boolean,
    dark = false,
  ) {
    const L = this.look,
      u = this.u * scale;
    g.moveTo(cx - 1.3 * u, bottom - 3.6 * u)
      .lineTo(cx + 1.3 * u, bottom - 3.6 * u)
      .lineTo(cx + u, bottom)
      .lineTo(cx - u, bottom)
      .closePath()
      .fill({ color: L.glass, alpha: 0.9 });
    if (full) {
      g.moveTo(cx - 1.15 * u, bottom - 2.8 * u)
        .lineTo(cx + 1.15 * u, bottom - 2.8 * u)
        .lineTo(cx + 0.95 * u, bottom - 0.3 * u)
        .lineTo(cx - 0.95 * u, bottom - 0.3 * u)
        .closePath()
        .fill(dark ? mix(L.tea, 0x000000, 0.55) : L.tea);
    }
  }

  // ---- stoves ------------------------------------------------------------

  private layoutStoves() {
    this.drawStoves(0);
  }

  private drawStoves(t: number) {
    const g = this.stoveLayer;
    const L = this.look,
      u = this.u;
    g.clear();
    if (!this.progress) return;
    const owned = 1 + this.progress.upgrades.stove;
    this.stoveSpots.forEach((s, i) => {
      const have = i < owned;
      const busy = have && i < this.queue.length;
      const bw = 9 * u;
      const by = s.y - 4.4 * u;
      if (!have) {
        // An empty spot waiting for a stove.
        g.roundRect(s.x - bw / 2, by, bw, 4.2 * u, 0.6 * u).stroke({
          width: 0.3 * u,
          color: L.woodDark,
          alpha: 0.5,
        });
        return;
      }
      g.roundRect(s.x - bw / 2, by, bw, 4.2 * u, 0.6 * u).fill(L.stove);
      g.rect(s.x - bw / 2 + u, by + 1.2 * u, bw - 2 * u, 0.5 * u).fill({
        color: L.flame,
        alpha: 0.35,
      });
      // Flame: flickers, bigger while brewing.
      const flick = 0.75 + 0.25 * Math.sin(t * 14 + i * 2) + (busy ? 0.35 : 0);
      for (let f = -1; f <= 1; f++) {
        const fh = (1.4 + (f === 0 ? 0.8 : 0)) * u * flick;
        g.moveTo(s.x + f * 1.6 * u - 0.8 * u, by)
          .quadraticCurveTo(s.x + f * 1.6 * u, by - fh * 1.8, s.x + f * 1.6 * u + 0.8 * u, by)
          .closePath()
          .fill({ color: L.flame, alpha: 0.9 });
      }
      // Kettle.
      const ky = by - 2.2 * u;
      g.ellipse(s.x, ky - 2.4 * u, 3.6 * u, 3 * u).fill(L.kettle);
      g.rect(s.x - 3.2 * u, ky - 0.6 * u, 6.4 * u, 0.8 * u).fill(mix(L.kettle, 0x000000, 0.25));
      g.moveTo(s.x + 3 * u, ky - 3 * u)
        .lineTo(s.x + 6.2 * u, ky - 5.6 * u)
        .stroke({ width: 0.9 * u, color: L.kettle, cap: "round" });
      arc(g, s.x - 0.2 * u, ky - 5.2 * u, 2.4 * u, Math.PI * 1.05, Math.PI * 1.95).stroke({
        width: 0.5 * u,
        color: mix(L.kettle, 0x000000, 0.35),
      });
      g.circle(s.x, ky - 5.4 * u, 0.6 * u).fill(mix(L.kettle, 0x000000, 0.35));
    });
  }

  private puff(x: number, y: number, big = false) {
    const g = new Graphics();
    const u = this.u;
    g.circle(0, 0, (big ? 2.2 : 1.4) * u).fill({ color: this.look.steam, alpha: 0.7 });
    g.position.set(x, y);
    this.steam.addChild(g);
    this.puffs.push({
      g,
      life: 1,
      vx: (Math.random() - 0.3) * 4 * u,
      vy: -(6 + Math.random() * 5) * u,
    });
  }

  // ---- people ------------------------------------------------------------

  private makePerson(c: Customer): Person {
    const root = new Container();
    const body = new Graphics();
    const bubble = new Container();
    const bubbleBg = new Graphics();
    const ring = new Graphics();
    bubble.addChild(bubbleBg, ring);
    root.addChild(body, bubble);
    this.drawPerson(body, c.type, c.id);
    this.drawBubble(bubbleBg, c.item);
    this.people.addChild(root);
    const x = -10 * this.u;
    root.position.set(x, this.groundY);
    const frames = this.customerArt?.[c.type];
    let pic: Sprite | undefined;
    if (frames && frames.length >= 4) {
      body.visible = false;
      pic = new Sprite(frames[0]);
      pic.anchor.set(0.5, 1);
      pic.scale.set((33 * this.u) / frames[0].height);
      root.addChildAt(pic, 0);
    }
    return {
      id: c.id,
      root,
      body,
      bubble,
      bubbleBg,
      ring,
      x,
      targetX: x,
      leaving: 0,
      happy: false,
      bob: Math.random() * 6,
      item: c.item,
      pic,
      frames,
    };
  }

  private drawPerson(g: Graphics, type: CustomerType, id: number) {
    const L = this.look,
      u = this.u;
    const skin = L.people.skin[id % L.people.skin.length];
    const shirt = L.people[type];
    const dark = mix(shirt, 0x000000, 0.35);
    // Trekker's big backpack sits behind the body.
    if (type === "trekker") {
      g.roundRect(-5.2 * u, -22 * u, 5 * u, 11 * u, 1.4 * u).fill(mix(shirt, 0x000000, 0.2));
      g.rect(-5.4 * u, -14 * u, 5.4 * u, 0.8 * u).fill(dark);
      g.roundRect(-4.6 * u, -11.6 * u, 6 * u, 2 * u, u).fill(L.people.trousers);
    }
    if (type === "student") g.roundRect(-4.6 * u, -19 * u, 3.4 * u, 7 * u, u).fill(dark);
    // Legs and body.
    g.rect(-1.9 * u, -9 * u, 1.6 * u, 9 * u).fill(L.people.trousers);
    g.rect(0.3 * u, -9 * u, 1.6 * u, 9 * u).fill(L.people.trousers);
    g.roundRect(-3 * u, -21 * u, 6 * u, 13 * u, 1.6 * u).fill(shirt);
    // Arms.
    g.roundRect(2.4 * u, -19.5 * u, 1.6 * u, 9 * u, 0.8 * u).fill(mix(shirt, 0x000000, 0.12));
    if (type === "office") {
      g.moveTo(-0.5 * u, -20.6 * u)
        .lineTo(0.5 * u, -20.6 * u)
        .lineTo(0.8 * u, -13 * u)
        .lineTo(0, -12 * u)
        .lineTo(-0.8 * u, -13 * u)
        .closePath()
        .fill(L.awning[0]);
      // Laptop bag.
      g.roundRect(3 * u, -12 * u, 4.4 * u, 3.4 * u, 0.5 * u).fill(L.people.trousers);
    }
    if (type === "student") g.rect(-0.8 * u, -21 * u, 0.8 * u, 7 * u).fill(dark);
    // Head.
    g.circle(0, -24.6 * u, 3.4 * u).fill(skin);
    g.circle(1.4 * u, -25 * u, 0.4 * u).fill(L.people.hair);
    if (type === "driver") {
      // Cap with a brim.
      g.roundRect(-3.4 * u, -28.6 * u, 6.8 * u, 2.6 * u, 1.2 * u).fill(dark);
      g.roundRect(1 * u, -26.6 * u, 4 * u, 0.9 * u, 0.4 * u).fill(dark);
    } else if (type === "trekker") {
      // Sun hat.
      g.ellipse(0, -26.8 * u, 5.4 * u, 1.1 * u).fill(mix(L.wood, 0xffffff, 0.35));
      g.roundRect(-2.6 * u, -30 * u, 5.2 * u, 3.4 * u, 1.4 * u).fill(mix(L.wood, 0xffffff, 0.35));
    } else {
      arc(g, 0, -25 * u, 3.5 * u, Math.PI * 1.05, Math.PI * 1.95).fill(L.people.hair);
      g.rect(-3.4 * u, -26 * u, 1.4 * u, 2.4 * u).fill(L.people.hair);
    }
  }

  private drawBubble(g: Graphics, item: ItemId) {
    const L = this.look,
      u = this.u;
    const y = -38 * u;
    g.roundRect(-4.6 * u, y - 4.2 * u, 9.2 * u, 8.4 * u, 2.4 * u).fill(L.bubble);
    g.moveTo(-1.2 * u, y + 4 * u)
      .lineTo(0, y + 6 * u)
      .lineTo(1.2 * u, y + 4 * u)
      .closePath()
      .fill(L.bubble);
    this.icon(g, item, 0, y);
  }

  /** Small picture of each menu item, centred on (x, y). */
  private icon(g: Graphics, item: ItemId, x: number, y: number) {
    const L = this.look,
      u = this.u;
    const ink = L.bubbleText;
    switch (item) {
      case "dudh-chiya":
        this.glass(g, x, y + 2.6 * u, 1.2, true);
        break;
      case "kalo-chiya":
        this.glass(g, x, y + 2.6 * u, 1.2, true, true);
        break;
      case "masala-chiya":
        this.glass(g, x - 0.6 * u, y + 2.6 * u, 1.2, true);
        // A cardamom pod and a cinnamon stick beside the glass.
        g.ellipse(x + 2.4 * u, y + 1.6 * u, 0.6 * u, 1 * u).fill(0x6f8f3a);
        g.rect(x + 1.4 * u, y - 2.4 * u, 0.6 * u, 3.4 * u).fill(mix(L.tea, 0x000000, 0.3));
        break;
      case "biskut":
        g.circle(x, y, 2.7 * u).fill(0xd9a85a);
        g.circle(x, y, 2.7 * u).stroke({ width: 0.3 * u, color: mix(0xd9a85a, 0x000000, 0.3) });
        for (const [dx, dy] of [
          [-1, -1],
          [1, -1],
          [0, 0],
          [-1, 1],
          [1, 1],
        ])
          g.circle(x + dx * 1.1 * u, y + dy * 1.1 * u, 0.3 * u).fill(mix(0xd9a85a, 0x000000, 0.4));
        break;
      case "samosa":
        g.moveTo(x, y - 2.8 * u)
          .lineTo(x + 3 * u, y + 2.2 * u)
          .lineTo(x - 3 * u, y + 2.2 * u)
          .closePath()
          .fill(0xcf9440);
        g.moveTo(x, y - 2.8 * u)
          .lineTo(x + 0.4 * u, y + 2.2 * u)
          .stroke({ width: 0.3 * u, color: mix(0xcf9440, 0x000000, 0.35) });
        break;
      case "sel-roti":
        g.circle(x, y, 2.8 * u).stroke({ width: 1.3 * u, color: 0xb8742e });
        g.circle(x, y, 2.8 * u).stroke({ width: 0.3 * u, color: 0xe0a85a });
        break;
      case "coffee":
        g.roundRect(x - 2.4 * u, y - 1.8 * u, 4 * u, 4 * u, 0.6 * u).fill(L.glass);
        arc(g, x + 1.8 * u, y, 1.2 * u, -Math.PI / 2, Math.PI / 2).stroke({
          width: 0.5 * u,
          color: L.glass,
        });
        g.rect(x - 2 * u, y - 1.4 * u, 3.2 * u, 0.9 * u).fill(mix(L.tea, 0x000000, 0.5));
        g.ellipse(x - 0.4 * u, y + 2.4 * u, 3.4 * u, 0.6 * u).fill(mix(L.glass, ink, 0.25));
        break;
    }
  }

  // ---- per frame ---------------------------------------------------------

  /** The game calls this every frame with the line as it stands. */
  sync(queue: readonly Customer[]) {
    this.queue = queue;
    if (!this.ready) return;
    const seen = new Set<number>();
    queue.forEach((c, i) => {
      seen.add(c.id);
      let p = this.persons.get(c.id);
      if (!p) {
        p = this.makePerson(c);
        this.persons.set(c.id, p);
      }
      p.targetX = this.slotX(i);
      // Ring: brewing progress at the stove, otherwise patience.
      const g = p.ring;
      g.clear();
      const u = this.u;
      const stoveCount = 1 + (this.progress?.upgrades.stove ?? 0);
      const y = -38 * u;
      if (i < stoveCount || c.done > 0) {
        const f = c.done / c.work;
        g.roundRect(-4.6 * u, y + 5 * u, 9.2 * u, 1.2 * u, 0.6 * u).fill({
          color: 0x000000,
          alpha: 0.25,
        });
        g.roundRect(-4.6 * u, y + 5 * u, 9.2 * u * f, 1.2 * u, 0.6 * u).fill(this.look.tea);
      } else {
        const f = Math.max(0, c.patience / c.maxPatience);
        const col = f > 0.35 ? this.look.patience[0] : this.look.patience[1];
        arc(g, 0, y, 5.6 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f).stroke({
          width: 0.7 * u,
          color: col,
        });
      }
    });
    for (const [id, p] of this.persons) {
      if (!seen.has(id) && p.leaving === 0) {
        // Gone from the line without a served/left event yet (theme swap); walk off.
        p.leaving = -1;
      }
    }
  }

  events(list: ShopEvent[]) {
    if (!this.ready) return;
    for (const e of list) {
      if (e.kind === "served") {
        const p = this.persons.get(e.id);
        if (p) {
          p.leaving = -1;
          p.happy = true;
          p.bubble.visible = false;
          p.ring.clear();
          // Carry the order away.
          const g = new Graphics();
          this.icon(g, e.item, 3.4 * this.u, -13 * this.u);
          p.root.addChild(g);
          this.float(`+Rs ${e.amount}`, p.root.x, this.groundY - 32 * this.u);
        }
        const s = this.stoveSpots[0];
        if (s) this.puff(s.x, s.y - 12 * this.u, true);
      } else if (e.kind === "left") {
        const p = this.persons.get(e.id);
        if (p) {
          p.leaving = -1;
          p.bubble.alpha = 0.35;
          p.root.alpha = 0.85;
        }
      }
    }
  }

  /** A tap: splash of steam at the front stove. */
  pour() {
    if (!this.ready || this.queue.length === 0) return;
    const s = this.stoveSpots[0];
    if (!s) return;
    this.flash = 1;
    this.puff(s.x + 6 * this.u, s.y - 14 * this.u);
  }

  private float(text: string, x: number, y: number) {
    const t = new Text({
      text,
      style: {
        fontFamily: this.theme.fonts.body,
        fontSize: Math.max(12, 4.2 * this.u),
        fontWeight: "800",
        fill: this.look.coin,
        stroke: { color: this.look.sign.board, width: Math.max(3, 1 * this.u) },
      },
    });
    t.anchor.set(0.5);
    t.position.set(x, y);
    this.fx.addChild(t);
    this.floaters.push({ t, life: 1 });
  }

  private frame(dt: number) {
    if (!this.progress) return;
    dt = Math.min(dt, 0.1);
    this.time += dt;
    this.drawStoves(this.time);
    const u = this.u;
    // Steam from kettles that are brewing.
    const owned = 1 + this.progress.upgrades.stove;
    this.stoveSpots.forEach((s, i) => {
      if (i < owned && i < this.queue.length && Math.random() < dt * 3)
        this.puff(s.x + 6 * u, s.y - 12 * u);
    });
    // People walk to their spot, or off the left edge.
    const speed = 40 * u;
    for (const [id, p] of this.persons) {
      if (p.leaving) {
        p.x -= speed * 1.2 * dt;
        p.root.alpha = Math.max(0, p.root.alpha - (p.happy ? 0 : dt * 0.4));
        if (p.x < -12 * u) {
          p.root.destroy({ children: true });
          this.persons.delete(id);
          continue;
        }
      } else {
        const d = p.targetX - p.x;
        p.x += Math.sign(d) * Math.min(Math.abs(d), speed * dt);
      }
      const walking = p.leaving !== 0 || Math.abs(p.targetX - p.x) > 0.5;
      p.bob += dt * (walking ? 12 : 2);
      p.root.position.set(p.x, this.groundY - (walking ? Math.abs(Math.sin(p.bob)) * 0.9 * u : 0));
      p.root.scale.x = p.leaving ? -1 : 1;
      if (p.pic && p.frames)
        p.pic.texture =
          p.frames[p.happy ? (walking && Math.sin(p.bob) > 0.6 ? 2 : 1) : walking ? 3 : 0];
      p.bubble.scale.x = p.leaving ? -1 : 1;
      p.bubble.y = Math.sin(p.bob * 0.5) * 0.4 * u;
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const f = this.puffs[i];
      f.life -= dt * 0.9;
      f.g.x += f.vx * dt;
      f.g.y += f.vy * dt;
      f.g.alpha = Math.max(0, f.life * 0.8);
      f.g.scale.set(1 + (1 - f.life) * 1.6);
      if (f.life <= 0) {
        f.g.destroy();
        this.puffs.splice(i, 1);
      }
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt * 0.8;
      f.t.y -= 14 * u * dt;
      f.t.alpha = Math.min(1, f.life * 2);
      if (f.life <= 0) {
        f.t.destroy();
        this.floaters.splice(i, 1);
      }
    }
    this.flash = Math.max(0, this.flash - dt * 4);
  }
}
