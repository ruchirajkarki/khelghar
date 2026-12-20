/**
 * PixiJS drawing for Tihar Lights: a neighbourhood at night, houses with
 * number plaques, strings of lights between them, and a diyo at each door
 * that lights up when the house has exactly its number.
 *
 * It knows nothing about the rules and has no colours of its own: every
 * colour and sound comes from the theme. React tells it what to show, and
 * it reports taps and drags.
 */

import type { Theme, TiharLightsLook } from "@khelghar/themes";
import type { Board, HouseState } from "@khelghar/tihar-lights";
import { Application, Container, Graphics, Text, type Texture } from "pixi.js";
import { darken, lightAndVignette, lighten } from "@/lib/art";
import { artSprite } from "@/lib/art/actor";
import { loadArtSet } from "@/lib/art/images";

export interface SceneState {
  strings: readonly number[];
  states: readonly HouseState[];
  /** House picked by a tap, waiting for a second tap. */
  selected: number | null;
  /** Link to flash because it is in the way. */
  blockedFlash: number | null;
  /** Link to flash as a hint. */
  hintFlash: number | null;
  solved: boolean;
}

export interface SceneEvents {
  /** The player asked to change the strings on a link. */
  onLink(link: number): void;
  /** The player picked or dropped a house. */
  onSelect(house: number | null): void;
}

type Bulb = { g: Graphics; phase: number; base: number };
type Flame = { g: Graphics; glow: Graphics; phase: number; lit: boolean };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function mix(a: number, b: number, t: number) {
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

export class SceneView {
  private app = new Application();
  private sky = new Graphics();
  private stars = new Graphics();
  private ground = new Graphics();
  private wires = new Container();
  private houses = new Container();
  private fx = new Container();
  private ready = false;
  private destroyed = false;
  private board: Board | null = null;
  private state: SceneState | null = null;
  private bulbs: Bulb[] = [];
  private flames: Flame[] = [];
  private sparks: { g: Graphics; vx: number; vy: number; life: number }[] = [];
  private starList: { x: number; y: number; r: number; p: number }[] = [];
  private time = 0;
  private solvedAt = -1;
  private litBefore = new Set<number>();
  private drag: { house: number; x: number; y: number; moved: boolean } | null = null;
  private preview = new Graphics();
  /** The lit diyo picture (lib/art/images.ts), once loaded. */
  private diyoTex: Texture | null = null;

  constructor(
    private theme: Theme,
    private events: SceneEvents,
  ) {}

  private get look(): TiharLightsLook {
    return this.theme.games.tiharLights;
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
    this.app.stage.addChild(
      this.sky,
      this.stars,
      this.ground,
      this.wires,
      this.preview,
      this.houses,
      this.fx,
    );
    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = this.app.screen;
    this.app.stage.on("pointerdown", (e) => this.down(e.global.x, e.global.y));
    this.app.stage.on("pointermove", (e) => this.move(e.global.x, e.global.y));
    this.app.stage.on("pointerup", (e) => this.up(e.global.x, e.global.y));
    this.app.stage.on("pointerupoutside", () => {
      this.drag = null;
      this.preview.clear();
    });
    this.app.renderer.on("resize", () => this.redrawAll());
    this.app.ticker.add((t) => this.tick(t.deltaMS / 1000));
    this.ready = true;
    this.redrawAll();
    void loadArtSet("tihar-lights", ["diyo"] as const).then((a) => {
      if (this.destroyed || !a.diyo) return;
      this.diyoTex = a.diyo;
      this.redrawAll();
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    if (this.ready) this.redrawAll();
  }

  setBoard(board: Board) {
    this.board = board;
    this.solvedAt = -1;
    this.litBefore = new Set();
    this.starList = [];
    if (this.ready) this.redrawAll();
  }

  update(state: SceneState) {
    const prev = this.state;
    this.state = state;
    if (state.solved && !prev?.solved) this.solvedAt = this.time;
    if (!state.solved) this.solvedAt = -1;
    if (this.ready) this.redrawPieces();
  }

  // --- geometry -----------------------------------------------------------

  private get w() {
    return this.app.screen.width;
  }
  private get h() {
    return this.app.screen.height;
  }

  /** Cell size and top-left of the grid. */
  private get grid() {
    const p = this.board!.puzzle;
    const cell = Math.min(this.w / (p.width + 0.3), this.h / (p.height + 0.5));
    const ox = (this.w - cell * p.width) / 2;
    const oy = (this.h - cell * p.height) / 2 + cell * 0.12;
    return { cell, ox, oy };
  }

  private centre(house: number) {
    const { cell, ox, oy } = this.grid;
    const hs = this.board!.puzzle.houses[house];
    return { x: ox + (hs.x + 0.5) * cell, y: oy + (hs.y + 0.5) * cell };
  }

  private houseAt(x: number, y: number): number | null {
    if (!this.board) return null;
    const { cell } = this.grid;
    let best: number | null = null;
    let bestD = cell * 0.48;
    for (const h of this.board.puzzle.houses) {
      const c = this.centre(h.id);
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bestD) {
        bestD = d;
        best = h.id;
      }
    }
    return best;
  }

  /** A link whose gap (between the two houses) holds the point. */
  private linkAt(x: number, y: number): number | null {
    if (!this.board) return null;
    const { cell } = this.grid;
    for (const l of this.board.links) {
      const a = this.centre(l.a);
      const b = this.centre(l.b);
      if (l.dir === "across") {
        if (Math.abs(y - a.y) < cell * 0.32 && x > a.x + cell * 0.4 && x < b.x - cell * 0.4)
          return l.id;
      } else if (Math.abs(x - a.x) < cell * 0.32 && y > a.y + cell * 0.4 && y < b.y - cell * 0.4)
        return l.id;
    }
    return null;
  }

  /** The link leaving a house in the direction of a drag. */
  private linkToward(house: number, dx: number, dy: number): number | null {
    const board = this.board!;
    const hs = board.puzzle.houses[house];
    for (const id of board.linksOf[house]) {
      const l = board.links[id];
      const other = board.puzzle.houses[l.a === house ? l.b : l.a];
      const ox = Math.sign(other.x - hs.x);
      const oy = Math.sign(other.y - hs.y);
      if (
        Math.abs(dx) > Math.abs(dy)
          ? ox === Math.sign(dx) && oy === 0
          : oy === Math.sign(dy) && ox === 0
      )
        return id;
    }
    return null;
  }

  // --- input --------------------------------------------------------------

  private down(x: number, y: number) {
    if (!this.board || this.state?.solved) return;
    const house = this.houseAt(x, y);
    this.drag = house === null ? null : { house, x, y, moved: false };
  }

  private move(x: number, y: number) {
    const hover = this.houseAt(x, y) !== null || this.linkAt(x, y) !== null;
    this.app.canvas.style.cursor = hover && !this.state?.solved ? "pointer" : "default";
    if (!this.drag) return;
    const dx = x - this.drag.x;
    const dy = y - this.drag.y;
    this.preview.clear();
    if (Math.hypot(dx, dy) < this.grid.cell * 0.3) return;
    this.drag.moved = true;
    const link = this.linkToward(this.drag.house, dx, dy);
    if (link === null) return;
    const l = this.board!.links[link];
    const a = this.centre(l.a);
    const b = this.centre(l.b);
    this.preview
      .moveTo(a.x, a.y)
      .lineTo(b.x, b.y)
      .stroke({ width: this.grid.cell * 0.16, color: this.look.select, alpha: 0.35, cap: "round" });
  }

  private up(x: number, y: number) {
    const drag = this.drag;
    this.drag = null;
    this.preview.clear();
    if (!this.board || this.state?.solved) return;
    if (drag?.moved) {
      const link = this.linkToward(drag.house, x - drag.x, y - drag.y);
      if (link !== null) {
        this.events.onLink(link);
        this.events.onSelect(null);
      }
      return;
    }
    const house = this.houseAt(x, y);
    const selected = this.state?.selected ?? null;
    if (house !== null) {
      if (selected !== null && selected !== house) {
        const link = this.board.links.find(
          (l) => (l.a === selected && l.b === house) || (l.b === selected && l.a === house),
        );
        if (link) {
          this.events.onLink(link.id);
          this.events.onSelect(null);
          return;
        }
      }
      this.events.onSelect(selected === house ? null : house);
      return;
    }
    const link = this.linkAt(x, y);
    if (link !== null) {
      this.events.onLink(link);
      return;
    }
    this.events.onSelect(null);
  }

  // --- drawing ------------------------------------------------------------

  private redrawAll() {
    if (!this.ready) return;
    this.drawSky();
    this.drawGround();
    this.redrawPieces();
  }

  private drawSky() {
    const look = this.look;
    const g = this.sky.clear();
    const bands = 48;
    for (let i = 0; i < bands; i++) {
      g.rect(0, (this.h * i) / bands, this.w, this.h / bands + 1).fill(
        mix(look.sky[0], look.sky[1], i / (bands - 1)),
      );
    }
    if (!this.starList.length) {
      const r = rng(
        this.board ? this.board.puzzle.houses.length * 7919 + this.board.puzzle.width : 3,
      );
      for (let i = 0; i < 90; i++)
        this.starList.push({ x: r(), y: r(), r: 0.4 + r() * 1.1, p: r() * 6.28 });
    }
  }

  private drawGround() {
    const g = this.ground.clear();
    if (!this.board) return;
    const look = this.look;
    const { cell, ox, oy } = this.grid;
    const p = this.board.puzzle;
    // A brick-paved lane: rounded slab, brick courses, darker edges.
    const lane = {
      x: ox - cell * 0.08,
      y: oy - cell * 0.08,
      w: cell * p.width + cell * 0.16,
      h: cell * p.height + cell * 0.16,
    };
    g.roundRect(lane.x, lane.y, lane.w, lane.h, cell * 0.3).fill({
      color: look.ground,
      alpha: 0.7,
    });
    const course = Math.max(6, cell * 0.22);
    const brick = course * 2.2;
    let row = 0;
    for (let y = lane.y + course; y < lane.y + lane.h - course * 0.5; y += course, row++) {
      g.moveTo(lane.x + cell * 0.15, y).lineTo(lane.x + lane.w - cell * 0.15, y);
      const shift = row % 2 ? brick / 2 : 0;
      for (let x = lane.x + cell * 0.15 + shift; x < lane.x + lane.w - cell * 0.15; x += brick) {
        g.moveTo(x, y - course).lineTo(x, y);
      }
    }
    g.stroke({ width: 1, color: look.dot, alpha: 0.09 });
    lightAndVignette(g, lane, cell * 0.3, { light: 0.03, shade: 0.35 });
    const occupied = new Set(p.houses.map((h) => h.y * p.width + h.x));
    for (let y = 0; y < p.height; y++) {
      for (let x = 0; x < p.width; x++) {
        if (occupied.has(y * p.width + x)) continue;
        g.circle(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, Math.max(1.2, cell * 0.035)).fill({
          color: look.dot,
          alpha: 0.7,
        });
      }
    }
  }

  private redrawPieces() {
    for (const c of [this.wires, this.houses]) {
      for (const child of c.removeChildren()) child.destroy({ children: true });
    }
    this.bulbs = [];
    this.flames = [];
    if (!this.board || !this.state) return;
    this.drawWires();
    this.drawHouses();
  }

  private drawWires() {
    const board = this.board!;
    const state = this.state!;
    const look = this.look;
    const { cell } = this.grid;
    const r = rng(17);
    for (const l of board.links) {
      const count = state.strings[l.id];
      const flash = (state.blockedFlash === l.id || state.hintFlash === l.id) && count > 0;
      if (state.hintFlash === l.id && count === 0) {
        // Show where the hint wants strings: a soft dashed glow.
        const a = this.centre(l.a);
        const b = this.centre(l.b);
        const g = new Graphics();
        g.moveTo(a.x, a.y)
          .lineTo(b.x, b.y)
          .stroke({ width: cell * 0.12, color: look.select, alpha: 0.4, cap: "round" });
        this.wires.addChild(g);
      }
      if (!count) continue;
      const a = this.centre(l.a);
      const b = this.centre(l.b);
      const offsets = count === 1 ? [0] : [-cell * 0.1, cell * 0.1];
      for (const off of offsets) {
        const across = l.dir === "across";
        const ax = across ? a.x : a.x + off;
        const ay = across ? a.y + off : a.y;
        const bx = across ? b.x : b.x + off;
        const by = across ? b.y + off : b.y;
        const len = Math.hypot(bx - ax, by - ay);
        // A gentle sag (down for across strings, sideways for hanging ones).
        const sag = Math.min(cell * 0.16, len * 0.06);
        const cx = (ax + bx) / 2 + (across ? 0 : sag * 0.6);
        const cy = (ay + by) / 2 + (across ? sag : 0);
        const wire = new Graphics();
        wire
          .moveTo(ax, ay)
          .quadraticCurveTo(cx, cy, bx, by)
          .stroke({
            width: Math.max(1.2, cell * 0.025),
            color: flash ? (state.blockedFlash === l.id ? look.blocked : look.select) : look.wire,
            alpha: 0.95,
          });
        this.wires.addChild(wire);
        const n = Math.max(2, Math.floor(len / (cell * 0.28)));
        for (let i = 1; i < n; i++) {
          const t = i / n;
          const x = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * cx + t * t * bx;
          const y = (1 - t) * (1 - t) * ay + 2 * (1 - t) * t * cy + t * t * by;
          const color = look.bulbs[(i + l.id) % look.bulbs.length];
          const g = new Graphics();
          g.circle(0, 0, cell * 0.11).fill({ color, alpha: 0.1 });
          g.circle(0, 0, cell * 0.08).fill({ color, alpha: 0.14 });
          g.circle(0, 0, cell * 0.05).fill({ color, alpha: 0.95 });
          g.position.set(x, y + cell * 0.03);
          g.blendMode = "add";
          this.wires.addChild(g);
          this.bulbs.push({ g, phase: r() * 6.28, base: 0.85 });
        }
      }
    }
  }

  private drawHouses() {
    const board = this.board!;
    const state = this.state!;
    const look = this.look;
    for (const hs of board.puzzle.houses) {
      const st = state.states[hs.id];
      const lit = st === "lit";
      const c = this.centre(hs.id);
      const box = new Container();
      box.position.set(c.x, c.y);
      // Draw at a size where houses nearly fill their cell (they are never side by side),
      // a little bigger still on small screens so the numbers stay readable.
      const cell = this.grid.cell * (this.grid.cell < 36 ? 1.5 : 1.22);

      // Warm glow behind a lit house.
      const glow = new Graphics();
      for (let k = 0; k < 5; k++)
        glow.circle(0, 0, cell * (0.62 - k * 0.07)).fill({ color: look.diyo.glow, alpha: 0.045 });
      glow.blendMode = "add";
      glow.visible = lit;
      box.addChild(glow);

      const g = new Graphics();
      const bw = cell * 0.62;
      const bh = cell * 0.44;
      const top = -bh * 0.35;
      // Selected ring.
      if (state.selected === hs.id) {
        g.circle(0, 0, cell * 0.46).stroke({ width: cell * 0.05, color: look.select, alpha: 0.9 });
      }
      // Walls.
      const wall = lit ? look.house.wallLit : look.house.wall;
      // Soft shadow on the lane.
      g.ellipse(0, top + bh + cell * 0.03, bw * 0.62, cell * 0.06).fill({
        color: 0x000000,
        alpha: 0.3,
      });
      g.roundRect(-bw / 2, top, bw, bh, cell * 0.04).fill(wall);
      // Brick courses and a darker plinth.
      for (let k = 1; k < 5; k++) {
        const y = top + (bh * k) / 5;
        g.moveTo(-bw / 2 + 2, y).lineTo(bw / 2 - 2, y);
      }
      g.stroke({ width: 1, color: darken(wall, 0.25), alpha: 0.35 });
      g.rect(-bw / 2, top + bh * 0.84, bw, bh * 0.16).fill({
        color: darken(wall, 0.3),
        alpha: 0.6,
      });
      g.roundRect(-bw / 2, top, bw, bh, cell * 0.04).stroke({
        width: Math.max(1, cell * 0.02),
        color: look.house.trim,
      });
      // Two-tier sloped roof with wide eaves, like a Newari house.
      const eave = bw * 0.62;
      g.poly([
        -eave,
        top + cell * 0.02,
        eave,
        top + cell * 0.02,
        bw * 0.34,
        top - cell * 0.13,
        -bw * 0.34,
        top - cell * 0.13,
      ]).fill(look.house.roof);
      g.poly([
        -bw * 0.4,
        top - cell * 0.12,
        bw * 0.4,
        top - cell * 0.12,
        bw * 0.16,
        top - cell * 0.24,
        -bw * 0.16,
        top - cell * 0.24,
      ]).fill(look.house.roof);
      // Roof tile lines and a light ridge.
      for (let k = 1; k < 6; k++) {
        const t = k / 6;
        g.moveTo(-eave + (eave - bw * 0.34) * 0 + 2 * eave * t, top + cell * 0.02).lineTo(
          -bw * 0.34 + bw * 0.68 * t,
          top - cell * 0.13,
        );
      }
      g.stroke({ width: 1, color: darken(look.house.roof, 0.35), alpha: 0.5 });
      g.moveTo(-bw * 0.16, top - cell * 0.24)
        .lineTo(bw * 0.16, top - cell * 0.24)
        .stroke({ width: Math.max(1, cell * 0.02), color: lighten(look.house.roof, 0.25) });
      g.moveTo(-eave, top + cell * 0.02)
        .lineTo(eave, top + cell * 0.02)
        .stroke({ width: Math.max(1, cell * 0.018), color: look.house.trim });
      // Carved struts under the eaves.
      for (const sx of [-1, 1]) {
        g.moveTo(sx * bw * 0.5, top + bh * 0.25)
          .lineTo(sx * eave * 0.92, top + cell * 0.02)
          .stroke({ width: Math.max(1, cell * 0.016), color: look.house.trim });
      }
      // A lit house gets a marigold garland along the eaves.
      if (lit) {
        const n = 9;
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          const x = -eave * 0.85 + eave * 1.7 * t;
          const y = top + cell * 0.04 + Math.sin(t * Math.PI * 3) ** 2 * cell * 0.035;
          g.circle(x, y, Math.max(1.2, cell * 0.022)).fill(k % 2 ? look.diyo.glow : look.diyo.clay);
        }
      }
      // Carved windows either side of the plaque.
      for (const sx of [-1, 1]) {
        const wx = sx * bw * 0.36 - cell * 0.045;
        const wy = top + bh * 0.22;
        g.rect(wx, wy, cell * 0.09, cell * 0.11).fill(
          lit ? look.house.windowLit : look.house.window,
        );
        g.rect(wx, wy, cell * 0.09, cell * 0.11).stroke({
          width: Math.max(1, cell * 0.014),
          color: look.house.trim,
        });
        g.moveTo(wx + cell * 0.045, wy)
          .lineTo(wx + cell * 0.045, wy + cell * 0.11)
          .stroke({ width: 1, color: look.house.trim, alpha: 0.8 });
      }
      box.addChild(g);

      // Number plaque.
      const plaque = new Graphics();
      const pr = cell * 0.19;
      const fill =
        st === "over" ? look.plaque.overFill : lit ? look.plaque.litFill : look.plaque.fill;
      plaque.circle(0, cell * 0.02, pr).fill(fill);
      plaque
        .circle(0, cell * 0.02, pr)
        .stroke({ width: Math.max(1, cell * 0.022), color: look.house.trim });
      box.addChild(plaque);
      const text = new Text({
        text: String(hs.need),
        style: {
          fontFamily: this.theme.fonts.heading,
          fontSize: Math.round(cell * 0.25),
          fontWeight: "700",
          fill: st === "over" ? look.plaque.overText : lit ? look.plaque.litText : look.plaque.text,
        },
      });
      text.anchor.set(0.5);
      text.position.set(0, cell * 0.025);
      text.resolution = 2;
      box.addChild(text);

      // Diyo on the doorstep.
      // Off to one side, so strings running down don't cover it.
      const diyo = new Graphics();
      diyo.x = -bw * 0.36;
      const dy = top + bh + cell * 0.07;
      diyo.ellipse(0, dy, cell * 0.11, cell * 0.04).fill(look.diyo.clay);
      diyo
        .ellipse(0, dy - cell * 0.012, cell * 0.08, cell * 0.018)
        .fill({ color: 0x000000, alpha: 0.25 });
      box.addChild(diyo);
      const flameGlow = new Graphics();
      flameGlow
        .circle(0, dy - cell * 0.06, cell * 0.12)
        .fill({ color: look.diyo.glow, alpha: 0.35 });
      flameGlow.blendMode = "add";
      flameGlow.x = diyo.x;
      const flame = new Graphics();
      flame
        .moveTo(0, dy - cell * 0.13)
        .quadraticCurveTo(cell * 0.04, dy - cell * 0.04, 0, dy - cell * 0.02)
        .quadraticCurveTo(-cell * 0.04, dy - cell * 0.04, 0, dy - cell * 0.13)
        .fill(look.diyo.flame);
      flame.pivot.set(0, dy - cell * 0.02);
      flame.position.set(diyo.x, dy - cell * 0.02);
      flame.visible = lit;
      flameGlow.visible = lit;
      box.addChild(flameGlow, flame);
      if (lit && this.diyoTex) {
        // The lit clay diyo picture, its flame swaying like the drawn one.
        diyo.visible = false;
        flame.visible = false;
        const pic = artSprite(this.diyoTex, cell * 0.24);
        pic.position.set(diyo.x, dy + cell * 0.04);
        box.addChild(pic);
      }
      this.flames.push({ g: flame, glow: flameGlow, phase: hs.id * 1.7, lit });

      // A little pop when a house has just been lit.
      if (lit && !this.litBefore.has(hs.id)) {
        box.scale.set(1.12);
        this.spark(c.x, c.y - this.grid.cell * 0.1, 6);
      }
      this.houses.addChild(box);
    }
    this.litBefore = new Set(
      board.puzzle.houses.filter((h) => state.states[h.id] === "lit").map((h) => h.id),
    );
  }

  private spark(x: number, y: number, n: number) {
    const { cell } = this.grid;
    const look = this.look;
    for (let i = 0; i < n; i++) {
      const g = new Graphics();
      g.circle(0, 0, Math.max(1, cell * 0.025)).fill(look.bulbs[i % look.bulbs.length]);
      g.blendMode = "add";
      g.position.set(x + (Math.random() - 0.5) * cell * 0.3, y);
      this.fx.addChild(g);
      this.sparks.push({
        g,
        vx: (Math.random() - 0.5) * cell * 0.6,
        vy: -cell * (0.6 + Math.random() * 0.8),
        life: 1 + Math.random() * 0.6,
      });
    }
  }

  // --- animation ----------------------------------------------------------

  private tick(dt: number) {
    this.time += dt;
    const t = this.time;
    // Stars twinkle.
    const s = this.stars.clear();
    for (const st of this.starList) {
      if (st.y > 0.7) continue;
      s.circle(st.x * this.w, st.y * this.h * 0.9, st.r).fill({
        color: this.look.stars,
        alpha: 0.35 + 0.35 * Math.sin(t * 1.3 + st.p) ** 2,
      });
    }
    // Bulbs breathe; brighter once solved.
    const solved = this.solvedAt >= 0;
    for (const b of this.bulbs) {
      const wave = solved
        ? 0.75 + 0.25 * Math.sin(t * 4 - b.g.x * 0.02)
        : b.base + 0.15 * Math.sin(t * 2 + b.phase);
      b.g.alpha = wave;
    }
    // Flames flicker.
    for (const f of this.flames) {
      if (!f.lit) continue;
      const k = 1 + 0.08 * Math.sin(t * 9 + f.phase) + 0.05 * Math.sin(t * 13.7 + f.phase * 2);
      f.g.scale.set(1 / k ** 0.3, k);
      f.glow.alpha = 0.7 + 0.3 * Math.sin(t * 5 + f.phase);
    }
    // Houses settle after their pop.
    for (const c of this.houses.children) {
      if (c.scale.x > 1) c.scale.set(Math.max(1, c.scale.x - dt * 0.6));
    }
    // Celebration: sparks rise from houses in a slow wave for a few seconds.
    if (solved && t - this.solvedAt < 4 && this.board && Math.random() < dt * 14) {
      const hs =
        this.board.puzzle.houses[Math.floor(Math.random() * this.board.puzzle.houses.length)];
      const c = this.centre(hs.id);
      this.spark(c.x, c.y - this.grid.cell * 0.3, 3);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      sp.g.x += sp.vx * dt;
      sp.g.y += sp.vy * dt;
      sp.vy += this.grid.cell * 0.4 * dt;
      sp.g.alpha = Math.max(0, Math.min(1, sp.life));
      if (sp.life <= 0) {
        sp.g.destroy();
        this.sparks.splice(i, 1);
      }
    }
  }
}
