/**
 * PixiJS drawing for the Holi colour battle, top-down: the brick-paved
 * square, the temple, chaityas, powder stalls and stone spouts, the paint on
 * the ground, the runners with their pichkaris, balloons in flight and
 * puffs of powder. Everything is drawn in code from the theme (look.ts).
 *
 * It knows no rules. Each animation frame it reads the ClientWorld (paint
 * grid, smoothed runner positions, the latest snapshot) and draws it.
 */

import {
  ARENA_H,
  ARENA_W,
  BARE,
  GRID_H,
  GRID_W,
  OBSTACLES,
  type ProjectileSnap,
  RULES,
  type Snapshot,
  SPOUTS,
  type Team,
} from "@khelghar/holi";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import { lightAndVignette, luma } from "@/lib/art";
import { hueOf, nearestByHue } from "@/lib/art/colour";
import { loadArtSet } from "@/lib/art/images";
import { type HoliLook, holiLook, mix } from "./look";
import type { ClientWorld, DisplayRunner } from "./world";

/** The paint canvas has this many pixels per grid cell. */
const PAINT_SCALE = 6;

/** On small screens, never zoom out past this many pixels per metre. */
const MIN_PX_PER_UNIT = 17;

interface RunnerSprite {
  root: Container;
  figure: Container;
  shadow: Graphics;
  you: Graphics;
  body: Graphics;
  stain: Graphics;
  stars: Graphics;
  shield: Graphics;
  label: Text;
  team: Team;
  /** Picture kid (lib/art/images.ts), standing upright and facing the aim. */
  pic?: Sprite;
  last?: { x: number; y: number; moved: number };
}

const BALLOONS = [
  "balloon-red",
  "balloon-yellow",
  "balloon-green",
  "balloon-blue",
  "balloon-orange",
] as const;
const BALLOON_HUES: [(typeof BALLOONS)[number], number][] = [
  ["balloon-red", 355],
  ["balloon-orange", 28],
  ["balloon-yellow", 50],
  ["balloon-green", 125],
  ["balloon-blue", 215],
];
const ART = [...BALLOONS, "kid-run", "kid-throw", "kid-soaked"] as const;

interface Puff {
  g: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
}

/** Small stable hash for per-cell and per-brick colour variation. */
const hash = (n: number) => {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

export class ArenaView {
  private app = new Application();
  private look: HoliLook;
  private camera = new Container();
  private ground = new Graphics();
  private paintCanvas: HTMLCanvasElement | null = null;
  private paintCtx: CanvasRenderingContext2D | null = null;
  private paintTexture: Texture | null = null;
  private paintSprite: Sprite | null = null;
  private spouts = new Graphics();
  private decor = new Graphics();
  private runnerLayer = new Container();
  private projLayer = new Container();
  private fxLayer = new Container();
  private reticle = new Graphics();
  private labels = new Container();
  private runners = new Map<number, RunnerSprite>();
  private art: Record<(typeof ART)[number], Texture | null> | null = null;
  private projectiles = new Map<number, Graphics>();
  private puffs: Puff[] = [];
  private scale = 20;
  private camX = ARENA_W / 2;
  private camY = ARENA_H / 2;
  private time = 0;
  private aimAt: { x: number; y: number } | null = null;
  private ready = false;
  private destroyed = false;

  constructor(
    private theme: Theme,
    private world: ClientWorld,
  ) {
    this.look = holiLook(theme);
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

    this.paintCanvas = document.createElement("canvas");
    this.paintCanvas.width = GRID_W * PAINT_SCALE;
    this.paintCanvas.height = GRID_H * PAINT_SCALE;
    this.paintCtx = this.paintCanvas.getContext("2d");
    this.paintTexture = Texture.from(this.paintCanvas);
    this.paintSprite = new Sprite(this.paintTexture);
    this.paintSprite.width = ARENA_W;
    this.paintSprite.height = ARENA_H;
    this.paintSprite.alpha = 0.9;

    this.camera.addChild(
      this.ground,
      this.paintSprite,
      this.spouts,
      this.decor,
      this.runnerLayer,
      this.projLayer,
      this.fxLayer,
      this.reticle,
    );
    this.app.stage.addChild(this.camera, this.labels);
    this.drawStatic();
    this.app.ticker.add(this.tick);
    this.ready = true;
    this.world.fullRepaint = true;
    void loadArtSet("holi", ART).then((set) => {
      if (this.destroyed || !set["kid-run"]) return;
      this.art = set;
      // Rebuild the runners as pictures.
      for (const s of this.runners.values()) {
        s.root.destroy({ children: true });
        s.label.destroy();
      }
      this.runners.clear();
      this.runnerLayer.sortableChildren = true;
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) {
      this.app.ticker.remove(this.tick);
      this.app.destroy(true, { children: true });
    }
    this.paintTexture?.destroy(true);
  }

  get canvas(): HTMLCanvasElement | null {
    return this.ready ? this.app.canvas : null;
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = holiLook(theme);
    if (!this.ready) return;
    this.drawStatic();
    for (const s of this.runners.values()) s.root.destroy({ children: true });
    this.runners.clear();
    for (const g of this.projectiles.values()) g.destroy();
    this.projectiles.clear();
    this.world.fullRepaint = true;
  }

  /** Canvas pixel (CSS px, relative to the canvas) to a spot in the square. */
  screenToWorld(px: number, py: number) {
    return { x: (px - this.camera.x) / this.scale, y: (py - this.camera.y) / this.scale };
  }

  /** Where the mouse points, for the balloon landing ring; null hides it. */
  setAim(p: { x: number; y: number } | null) {
    this.aimAt = p;
  }

  /** Effects for a new snapshot: powder puffs where balloons burst. */
  onSnap(s: Snapshot) {
    if (!this.ready) return;
    for (const [kind, , x, y] of s.cues) {
      if (kind === "pop") this.burst(x, y, this.colourAt(x, y), 16, 2.2);
    }
    for (let i = 0; i < s.splats.length; i += 4) {
      if (s.splats[i + 2] >= 0.8 && Math.random() < 0.5) {
        this.burst(s.splats[i], s.splats[i + 1], this.look.team[s.splats[i + 3] as Team], 3, 0.6);
      }
    }
  }

  private colourAt(x: number, y: number) {
    const gx = Math.floor(x * (GRID_W / ARENA_W)),
      gy = Math.floor(y * (GRID_H / ARENA_H));
    const v = this.world.grid[gy * GRID_W + gx];
    return v === 0 || v === 1 ? this.look.team[v] : this.look.gold;
  }

  // ---- drawing the square ---------------------------------------------------

  private drawStatic() {
    const L = this.look;
    const g = this.ground.clear();
    // On dark themes the brick colours are bright and busy: pull them close to
    // the ground and soften the mortar so the players stand out.
    const dark = luma(L.ground) < 0.3;
    g.rect(0, 0, ARENA_W, ARENA_H).fill(dark ? mix(L.mortar, L.ground, 0.6) : L.mortar);
    // Brick paving, laid in offset rows like the old squares.
    const bw = 1,
      bh = 0.5;
    for (let row = 0; row < ARENA_H / bh; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let x = -off; x < ARENA_W; x += bw) {
        const k = hash(row * 997 + Math.round((x + off) * 13));
        const c = L.bricks[Math.floor(k * L.bricks.length)];
        const x0 = Math.max(0, x + 0.03),
          x1 = Math.min(ARENA_W, x + bw - 0.03);
        g.rect(x0, row * bh + 0.03, x1 - x0, bh - 0.06).fill(
          mix(c, L.ground, dark ? 0.84 + k * 0.08 : 0.5 + k * 0.25),
        );
      }
    }
    // Afternoon light in the middle of the square, darker by the walls.
    lightAndVignette(g, { x: 0, y: 0, w: ARENA_W, h: ARENA_H }, 0, { light: 0.06, shade: 0.25 });
    // A worn border of stone around the square.
    g.rect(0, 0, ARENA_W, ARENA_H).stroke({
      width: 0.35,
      color: L.stoneDark,
      alpha: 0.8,
      alignment: 1,
    });

    const s = this.spouts.clear();
    for (const sp of SPOUTS) {
      s.circle(sp.x, sp.y, sp.r + 0.25).fill(L.stoneDark);
      s.circle(sp.x, sp.y, sp.r).fill(L.stone);
      s.circle(sp.x, sp.y, sp.r * 0.72).fill(mix(L.water, L.stoneDark, 0.25));
      s.circle(sp.x - sp.r * 0.2, sp.y - sp.r * 0.2, sp.r * 0.25).fill({
        color: 0xffffff,
        alpha: 0.18,
      });
      // The carved spout head on the wall side.
      const up = sp.y < ARENA_H / 2 ? -1 : 1;
      s.roundRect(sp.x - 0.3, sp.y + up * sp.r * 0.95 - 0.3, 0.6, 0.6, 0.15).fill(L.gold);
    }

    const d = this.decor.clear();
    const sh = { color: L.shadow.color, alpha: L.shadow.alpha * 0.35 };
    // Soft shadows first: each obstacle casts two faint, offset layers.
    for (const o of OBSTACLES) {
      for (const k of [0.25, 0.5]) {
        if (o.kind === "chaitya") d.circle(o.x + k, o.y + k * 1.2, o.r + k * 0.4).fill(sh);
        else d.roundRect(o.x + k, o.y + k * 1.2, o.w + k * 0.4, o.h + k * 0.4, 0.3).fill(sh);
      }
    }
    for (const o of OBSTACLES) {
      if (o.kind === "temple") {
        d.rect(o.x, o.y, o.w, o.h).fill(L.stoneDark);
        d.rect(o.x + 0.3, o.y + 0.3, o.w - 0.6, o.h - 0.6).fill(L.stone);
        d.rect(o.x + 0.6, o.y + 0.6, o.w - 1.2, o.h - 1.2).fill(L.stoneLight);
        // Pagoda roofs seen from above: tiers getting smaller.
        const cx = o.x + o.w / 2,
          cy = o.y + o.h / 2;
        const tiers = [
          [o.w - 1.6, o.h - 1.6],
          [o.w - 3.2, o.h - 3.0],
          [o.w - 4.8, o.h - 4.4],
        ];
        tiers.forEach(([w, h], i) => {
          d.rect(cx - w / 2 + 0.15, cy - h / 2 + 0.2, w, h).fill({
            color: L.shadow.color,
            alpha: 0.25,
          });
          d.rect(cx - w / 2, cy - h / 2, w, h)
            .fill(mix(L.roof, L.stoneLight, i * 0.12))
            .stroke({
              width: 0.12,
              color: L.roofEdge,
            });
          // Ridges from the corners.
          d.moveTo(cx - w / 2, cy - h / 2)
            .lineTo(cx + w / 2, cy + h / 2)
            .stroke({ width: 0.06, color: L.roofEdge, alpha: 0.5 });
          d.moveTo(cx + w / 2, cy - h / 2)
            .lineTo(cx - w / 2, cy + h / 2)
            .stroke({ width: 0.06, color: L.roofEdge, alpha: 0.5 });
        });
        d.circle(cx, cy, 0.45)
          .fill(L.gold)
          .stroke({ width: 0.08, color: mix(L.gold, 0x000000, 0.4) });
      } else if (o.kind === "stall") {
        d.rect(o.x, o.y, o.w, o.h).fill(L.roof);
        // Striped awning over the front half.
        const stripes = 6;
        for (let i = 0; i < stripes; i++) {
          d.rect(o.x + (o.w / stripes) * i, o.y, o.w / stripes, o.h * 0.45).fill(L.awning[i % 2]);
        }
        // Heaps of colour powder for sale.
        const heaps = [
          L.team[0],
          L.gold,
          L.team[1],
          mix(L.team[0], L.gold, 0.5),
          mix(L.team[1], 0x3aa860, 0.6),
        ];
        heaps.forEach((c, i) => {
          const hx = o.x + 0.45 + i * ((o.w - 0.9) / (heaps.length - 1));
          d.circle(hx, o.y + o.h * 0.72, 0.3).fill(c);
          d.circle(hx - 0.08, o.y + o.h * 0.68, 0.1).fill({ color: 0xffffff, alpha: 0.35 });
        });
      } else if (o.kind === "chaitya") {
        d.rect(o.x - o.r, o.y - o.r, o.r * 2, o.r * 2).fill(L.stoneDark);
        d.circle(o.x, o.y, o.r * 0.92)
          .fill(L.stoneLight)
          .stroke({ width: 0.08, color: L.stone });
        d.circle(o.x - o.r * 0.25, o.y - o.r * 0.25, o.r * 0.35).fill({
          color: 0xffffff,
          alpha: 0.15,
        });
        d.rect(o.x - 0.32, o.y - 0.32, 0.64, 0.64).fill(L.gold);
        d.circle(o.x, o.y, 0.16).fill(mix(L.gold, 0x000000, 0.3));
      }
    }
  }

  /**
   * Paint goes on a canvas PAINT_SCALE times finer than the grid: each
   * painted cell is a soft round blot, so the ground looks splashed, not
   * pixelated. Only the area around changed cells is redrawn.
   */
  private repaint() {
    const ctx = this.paintCtx;
    if (!ctx || !this.paintTexture) return;
    const w = this.world;
    if (!w.fullRepaint && w.dirty.length === 0) return;
    const K = PAINT_SCALE;
    let gx0 = 0,
      gy0 = 0,
      gx1 = GRID_W - 1,
      gy1 = GRID_H - 1;
    if (!w.fullRepaint) {
      gx0 = GRID_W;
      gy0 = GRID_H;
      gx1 = -1;
      gy1 = -1;
      for (const i of w.dirty) {
        const gx = i % GRID_W,
          gy = (i / GRID_W) | 0;
        if (gx < gx0) gx0 = gx;
        if (gx > gx1) gx1 = gx;
        if (gy < gy0) gy0 = gy;
        if (gy > gy1) gy1 = gy;
      }
    }
    w.fullRepaint = false;
    w.dirty = [];
    ctx.clearRect(gx0 * K, gy0 * K, (gx1 - gx0 + 1) * K, (gy1 - gy0 + 1) * K);
    ctx.save();
    ctx.beginPath();
    ctx.rect(gx0 * K, gy0 * K, (gx1 - gx0 + 1) * K, (gy1 - gy0 + 1) * K);
    ctx.clip();
    const shades = this.look.team.map((c) =>
      [0.9, 0.97, 1.04, 1.1].map((k) => {
        const r = Math.min(255, ((c >> 16) & 255) * k),
          g = Math.min(255, ((c >> 8) & 255) * k),
          b = Math.min(255, (c & 255) * k);
        return `rgb(${r | 0},${g | 0},${b | 0})`;
      }),
    );
    // Neighbours outside the box still spill a little into it.
    for (let gy = Math.max(0, gy0 - 1); gy <= Math.min(GRID_H - 1, gy1 + 1); gy++) {
      for (let gx = Math.max(0, gx0 - 1); gx <= Math.min(GRID_W - 1, gx1 + 1); gx++) {
        const i = gy * GRID_W + gx;
        const v = w.grid[i];
        if (v === BARE) continue;
        const h = hash(i);
        ctx.fillStyle = shades[v][(h * 4) | 0];
        ctx.beginPath();
        ctx.arc((gx + 0.5) * K, (gy + 0.5) * K, K * (0.72 + h * 0.18), 0, Math.PI * 2);
        ctx.fill();
        // Loose powder: a couple of small grains thrown past the blot.
        const h2 = hash(i * 7 + 3);
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.arc(
          (gx + 0.5 + (h2 - 0.5) * 1.6) * K,
          (gy + 0.5 + (h - 0.5) * 1.6) * K,
          K * (0.12 + h2 * 0.12),
          0,
          Math.PI * 2,
        );
        ctx.arc(
          (gx + 0.5 + (h - 0.5) * 1.9) * K,
          (gy + 0.5 + (h2 - 0.5) * 1.9) * K,
          K * 0.09,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
    this.paintTexture.source.update();
  }

  // ---- runners and things in the air ------------------------------------------

  private makeRunner(r: DisplayRunner): RunnerSprite {
    const L = this.look;
    const root = new Container();
    const shadow = new Graphics()
      .ellipse(0.1, 0.2, 0.62, 0.48)
      .fill({ color: L.shadow.color, alpha: L.shadow.alpha * 0.8 });
    const you = new Graphics();
    // A team-coloured disc underfoot, so sides are easy to tell apart.
    you
      .circle(0, 0, 0.78)
      .fill({ color: L.team[r.team], alpha: 0.35 })
      .stroke({ width: 0.06, color: L.team[r.team], alpha: 0.8 });
    if (r.id === this.world.mySeat) {
      you.circle(0, 0, 0.95).stroke({ width: 0.12, color: L.you, alpha: 0.9 });
    }
    const figure = new Container();
    figure.scale.set(1.2);
    const body = new Graphics();
    const team = r.team;
    const tc = L.team[team],
      td = L.teamDark[team];
    const art = this.art;
    if (art?.["kid-run"]) {
      // Picture kid in a white kurta, standing on the team disc.
      const pic = new Sprite(art["kid-run"]);
      pic.anchor.set(0.5, 0.92);
      pic.scale.set(1.9 / art["kid-run"].height);
      const stain = new Graphics();
      const stars = new Graphics();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        drawStar(stars, Math.cos(a) * 0.62, Math.sin(a) * 0.62 - 1.2, 0.16, L.gold);
      }
      stars.visible = false;
      const shield = new Graphics()
        .circle(0, -0.5, 0.95)
        .stroke({ width: 0.08, color: 0xffffff, alpha: 0.6 });
      shield.visible = false;
      root.addChild(shadow, you, pic, stars, shield);
      const label = new Text({
        text: r.id === this.world.mySeat ? "You" : "",
        style: {
          fontFamily: this.theme.fonts.body,
          fontSize: 12,
          fontWeight: "700",
          fill: L.textOnDark,
          stroke: { color: td, width: 3 },
        },
      });
      label.anchor.set(0.5, 1);
      this.runnerLayer.addChild(root);
      this.labels.addChild(label);
      return { root, figure, shadow, you, body, stain, stars, shield, label, team, pic };
    }
    // Pichkari: a brass tube held out front.
    body
      .roundRect(0.15, 0.12, 0.95, 0.16, 0.06)
      .fill(L.gold)
      .stroke({ width: 0.04, color: mix(L.gold, 0x000000, 0.4) });
    body.circle(1.1, 0.2, 0.07).fill(mix(L.gold, 0x000000, 0.3));
    // Shoulders in a white kurta with a team-coloured scarf.
    body.ellipse(0, 0, 0.42, 0.56).fill(L.kurta).stroke({ width: 0.06, color: td });
    body.ellipse(0.02, 0, 0.16, 0.56).fill(tc);
    // Hands.
    body.circle(0.32, 0.22, 0.12).fill(L.skin);
    body.circle(0.3, -0.3, 0.11).fill(L.skin);
    // Head with hair, seen from above.
    body.circle(0.02, 0, 0.3).fill(L.skin);
    body.circle(-0.06, 0, 0.27).fill(L.hair);
    const stain = new Graphics();
    figure.addChild(body, stain);
    const stars = new Graphics();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      drawStar(stars, Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.16, L.gold);
    }
    stars.visible = false;
    const shield = new Graphics()
      .circle(0, 0, 0.8)
      .stroke({ width: 0.08, color: 0xffffff, alpha: 0.6 });
    shield.visible = false;
    root.addChild(shadow, you, figure, stars, shield);
    const label = new Text({
      text: r.id === this.world.mySeat ? "You" : "",
      style: {
        fontFamily: this.theme.fonts.body,
        fontSize: 12,
        fontWeight: "700",
        fill: L.textOnDark,
        stroke: { color: td, width: 3 },
      },
    });
    label.anchor.set(0.5, 1);
    this.runnerLayer.addChild(root);
    this.labels.addChild(label);
    return { root, figure, shadow, you, body, stain, stars, shield, label, team };
  }

  setNames(names: Map<number, string>) {
    for (const [id, s] of this.runners) {
      const n = id === this.world.mySeat ? "You" : (names.get(id) ?? "");
      if (s.label.text !== n) s.label.text = n;
    }
    this.names = names;
  }
  private names = new Map<number, string>();

  /** The balloon picture nearest in colour to a team, if there is one. */
  private balloonFor(team: Team): Texture | null {
    if (!this.art) return null;
    const name = nearestByHue(
      hueOf(this.look.team[team]),
      BALLOON_HUES.filter(([n]) => this.art?.[n]),
    );
    return name ? (this.art[name] ?? null) : null;
  }

  private drawProjectile(p: ProjectileSnap, g: Graphics, ahead: number) {
    const L = this.look;
    const c = L.team[p.team];
    g.clear();
    if (p.k === "d") {
      const x = p.x + p.vx * ahead,
        y = p.y + p.vy * ahead;
      const len = Math.hypot(p.vx, p.vy) || 1;
      const tx = -(p.vx / len) * 0.45,
        ty = -(p.vy / len) * 0.45;
      g.moveTo(x + tx, y + ty)
        .lineTo(x, y)
        .stroke({ width: 0.18, color: c, alpha: 0.6, cap: "round" });
      g.circle(x, y, 0.14).fill(c);
      g.circle(x - 0.04, y - 0.04, 0.05).fill({ color: 0xffffff, alpha: 0.6 });
    } else {
      const t = Math.min(1, (p.t + ahead) / p.f);
      const x = p.sx + (p.tx - p.sx) * t,
        y = p.sy + (p.ty - p.sy) * t;
      const h = Math.sin(Math.PI * t);
      // Shadow on the ground, balloon up in the air.
      g.ellipse(x, y + 0.1, 0.32 * (1 - h * 0.4), 0.22 * (1 - h * 0.4)).fill({
        color: L.shadow.color,
        alpha: 0.35,
      });
      const by = y - h * 2.2,
        br = 0.34 * (1 + h * 0.35);
      const pic = this.balloonFor(p.team);
      if (pic) {
        // Balloon picture in the team's nearest colour, turning as it flies.
        let sp = g.children[0] as Sprite | undefined;
        if (!sp) {
          sp = new Sprite(pic);
          sp.anchor.set(0.5);
          g.addChild(sp);
        }
        sp.texture = pic;
        sp.scale.set((br * 2.6) / pic.height);
        sp.position.set(x, by);
        sp.rotation = Math.sin(t * Math.PI * 2) * 0.3;
      } else {
        g.circle(x, by, br).fill(c).stroke({ width: 0.05, color: L.teamDark[p.team] });
        g.circle(x - br * 0.35, by - br * 0.35, br * 0.3).fill({ color: 0xffffff, alpha: 0.5 });
        g.circle(x, by + br, 0.06).fill(L.teamDark[p.team]);
      }
      // Landing mark.
      g.circle(p.tx, p.ty, RULES.balloonDizzyRadius).stroke({
        width: 0.06,
        color: c,
        alpha: 0.25 + t * 0.35,
      });
    }
  }

  private burst(x: number, y: number, color: number, n: number, spread: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.4 + Math.random()) * spread * 1.6;
      const g = new Graphics()
        .circle(0, 0, 1)
        .fill({ color: mix(color, 0xffffff, Math.random() * 0.3), alpha: 1 });
      this.fxLayer.addChild(g);
      const max = 0.5 + Math.random() * 0.5;
      this.puffs.push({
        g,
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 0.15 + Math.random() * 0.35 * spread,
        life: max,
        max,
      });
    }
    if (this.puffs.length > 260) {
      for (const p of this.puffs.splice(0, this.puffs.length - 260)) p.g.destroy();
    }
  }

  // ---- every frame -----------------------------------------------------------

  private tick = () => {
    const dt = Math.min(0.1, this.app.ticker.deltaMS / 1000);
    this.time += dt;
    const w = this.world;
    w.frame(dt);
    this.layoutCamera(dt);
    this.repaint();

    const snap = w.snap;
    const ahead = w.sinceSnap();
    const seen = new Set<number>();
    for (const r of w.display.values()) {
      seen.add(r.id);
      let s = this.runners.get(r.id);
      if (s && s.team !== r.team) {
        s.root.destroy({ children: true });
        s.label.destroy();
        s = undefined;
      }
      if (!s) {
        s = this.makeRunner(r);
        this.runners.set(r.id, s);
        s.label.text = r.id === w.mySeat ? "You" : (this.names.get(r.id) ?? "");
      }
      s.root.position.set(r.dx, r.dy);
      let angle = Math.atan2(r.ay, r.ax);
      const dizzy = r.d > 0;
      if (s.pic && this.art) {
        // Picture kid: faces left or right with the aim, runs while moving,
        // and shows soaked while dizzy. Sorted by depth so nearer kids overlap.
        const moved = s.last ? Math.hypot(r.dx - s.last.x, r.dy - s.last.y) : 0;
        const movedAt = moved > 0.002 ? this.time : (s.last?.moved ?? -1);
        s.last = { x: r.dx, y: r.dy, moved: movedAt };
        const running = this.time - movedAt < 0.15;
        const tex = dizzy
          ? this.art["kid-soaked"]
          : running
            ? this.art["kid-run"]
            : (this.art["kid-throw"] ?? this.art["kid-run"]);
        if (tex) s.pic.texture = tex;
        const k = 1.9 / (this.art["kid-run"]?.height ?? 1);
        s.pic.scale.set(Math.cos(angle) < 0 ? -k : k, k);
        s.pic.y = running ? -Math.abs(Math.sin(this.time * 14)) * 0.08 : 0;
        s.root.zIndex = r.dy;
        s.stars.visible = dizzy;
        s.shield.visible = r.im && Math.floor(this.time * 8) % 2 === 0;
        const p = this.worldToScreen(r.dx, r.dy - 2.1);
        s.label.position.set(p.x, p.y);
        continue;
      }
      if (dizzy) angle += Math.sin(this.time * 9 + r.id) * 0.7;
      s.figure.rotation = angle;
      s.stars.visible = dizzy;
      s.stars.rotation = this.time * 5;
      s.shield.visible = r.im && Math.floor(this.time * 8) % 2 === 0;
      // Soaked runners show the other team's colour on their clothes.
      const soak = dizzy ? 1 : r.s / 100;
      s.stain.clear();
      if (soak > 0.02) {
        s.stain
          .ellipse(0, 0, 0.42, 0.56)
          .fill({ color: this.look.team[(1 - r.team) as Team], alpha: 0.15 + soak * 0.55 });
      }
      const p = this.worldToScreen(r.dx, r.dy - 1.0);
      s.label.position.set(p.x, p.y);
    }
    for (const [id, s] of this.runners) {
      if (seen.has(id)) continue;
      s.root.destroy({ children: true });
      s.label.destroy();
      this.runners.delete(id);
    }

    const live = new Set<number>();
    for (const p of snap?.projectiles ?? []) {
      live.add(p.id);
      let g = this.projectiles.get(p.id);
      if (!g) {
        g = new Graphics();
        this.projLayer.addChild(g);
        this.projectiles.set(p.id, g);
      }
      this.drawProjectile(p, g, snap?.phase === "playing" ? ahead : 0);
    }
    for (const [id, g] of this.projectiles) {
      if (live.has(id)) continue;
      g.destroy({ children: true });
      this.projectiles.delete(id);
    }

    this.puffs = this.puffs.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        p.g.destroy();
        return false;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.9;
      p.vy *= 0.9;
      const k = p.life / p.max;
      p.g.position.set(p.x, p.y);
      p.g.scale.set(p.r * (1.6 - k * 0.6));
      p.g.alpha = k * 0.8;
      return true;
    });

    // Balloon landing ring under the mouse.
    const rg = this.reticle.clear();
    const me = w.me;
    const mine = w.mySeat === null ? undefined : w.display.get(w.mySeat);
    if (this.aimAt && me && mine && snap?.phase === "playing" && mine.d === 0) {
      let tx = this.aimAt.x - me.x,
        ty = this.aimAt.y - me.y;
      const d = Math.hypot(tx, ty);
      if (d > RULES.balloonRange) {
        tx *= RULES.balloonRange / d;
        ty *= RULES.balloonRange / d;
      }
      const ok = mine.w >= RULES.balloonCost;
      const c = ok ? this.look.team[mine.team] : this.look.ink;
      rg.circle(me.x + tx, me.y + ty, RULES.balloonDizzyRadius).stroke({
        width: 0.08,
        color: c,
        alpha: ok ? 0.75 : 0.35,
      });
      rg.circle(me.x + tx, me.y + ty, 0.12).fill({ color: c, alpha: ok ? 0.9 : 0.4 });
    }
  };

  private worldToScreen(x: number, y: number) {
    return { x: this.camera.x + x * this.scale, y: this.camera.y + y * this.scale };
  }

  private layoutCamera(dt: number) {
    const W = this.app.screen.width,
      H = this.app.screen.height;
    if (W === 0 || H === 0) return;
    const fit = Math.min(W / ARENA_W, H / ARENA_H);
    // Never smaller than MIN_PX_PER_UNIT; on a tall phone screen, zoom in until
    // the square fills the height (no empty bands), then follow your runner.
    this.scale = Math.max(fit, MIN_PX_PER_UNIT, Math.min(H / ARENA_H, 26));
    const viewW = W / this.scale,
      viewH = H / this.scale;
    const me = this.world.mySeat === null ? undefined : this.world.display.get(this.world.mySeat);
    const target = me ? { x: me.dx, y: me.dy } : { x: ARENA_W / 2, y: ARENA_H / 2 };
    const clampAxis = (c: number, view: number, size: number) =>
      view >= size ? size / 2 : Math.max(view / 2, Math.min(size - view / 2, c));
    const tx = clampAxis(target.x, viewW, ARENA_W);
    const ty = clampAxis(target.y, viewH, ARENA_H);
    const k = 1 - Math.exp(-dt * 8);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
    if (Math.abs(this.camX - tx) > 10 || Math.abs(this.camY - ty) > 10) {
      this.camX = tx;
      this.camY = ty;
    }
    this.camera.scale.set(this.scale);
    this.camera.position.set(W / 2 - this.camX * this.scale, H / 2 - this.camY * this.scale);
  }
}

function drawStar(g: Graphics, x: number, y: number, r: number, color: number) {
  const pts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.poly(pts).fill(color);
}
