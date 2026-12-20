/**
 * PixiJS drawing of the Ludo board: a carved frame, four yards with their
 * sockets, the loop of squares, home columns, star squares, a stone rosette
 * at home in the middle, and the tokens hopping square by square. It knows
 * the board's shape but no rules: the React component tells it where the
 * tokens are, which move to play out and which tokens the player may tap.
 * Every colour comes from the theme (via look.ts).
 */

import {
  BASE,
  type Cell,
  COLUMN_CELLS,
  type Corner,
  cellOf,
  GRID,
  HOME,
  isStarSquare,
  type Move,
  startSquare,
  type Timing,
  TRACK_CELLS,
  YARD_SPOTS,
} from "@khelghar/ludo";
import type { Theme } from "@khelghar/themes";
import { Application, Container, type FederatedPointerEvent, Graphics, Text } from "pixi.js";
import { carvedBand, gloss, lightAndVignette, luma, mix, softShadow, woodGrain } from "@/lib/art";
import { type LudoLook, ludoLook } from "./look";

interface Pt {
  x: number;
  y: number;
}

export interface SideInfo {
  corner: Corner;
  name: string;
  tokens: number[];
}

interface Anim {
  owner: number;
  token: number;
  from: number;
  path: number[];
  captures: { player: number; token: number }[];
  start: number;
  stepMs: number;
  captureMs: number;
  stepped: number;
  captured: boolean;
}

export interface ViewCallbacks {
  onStep?: () => void;
  onCapture?: () => void;
  onHome?: () => void;
  onDone?: () => void;
  onPick?: (token: number) => void;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Rotate an offset a quarter turn clockwise (y down) k times. */
function turnVec(x: number, y: number, k: number): Pt {
  let p = { x, y };
  for (let i = 0; i < k; i++) p = { x: -p.y, y: p.x };
  return p;
}

export class BoardView {
  private app = new Application();
  private frame = new Graphics();
  private cells = new Graphics();
  private turnLayer = new Graphics();
  private hints = new Graphics();
  private names = new Container();
  private tokenLayer = new Container();
  private tokens: Container[][] = [];
  private look: LudoLook;
  private sides: SideInfo[] = [];
  private turn: number | null = null;
  private choices: Move[] = [];
  private choiceOwner: number | null = null;
  private anim: Anim | null = null;
  private moveKey = -1;
  private callbacks: ViewCallbacks = {};
  private ready = false;
  private destroyed = false;
  private ox = 0;
  private oy = 0;
  private cell = 30;

  constructor(private theme: Theme) {
    this.look = ludoLook(theme);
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
    this.app.stage.addChild(
      this.frame,
      this.cells,
      this.turnLayer,
      this.names,
      this.hints,
      this.tokenLayer,
    );
    this.app.stage.eventMode = "static";
    this.app.stage.on("pointertap", this.onTap);
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add(this.tick);
    this.ready = true;
    this.layout();
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) {
      this.app.ticker.remove(this.tick);
      this.app.destroy(true, { children: true });
    }
  }

  setCallbacks(cb: ViewCallbacks) {
    this.callbacks = cb;
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = ludoLook(theme);
    this.layout();
  }

  /**
   * Where every token is now. When the move key is new and `animate` is
   * set, the move's token walks its path and any captured tokens fly home.
   */
  sync(
    sides: SideInfo[],
    turn: number | null,
    moveKey: number,
    move: Move | null,
    timing: Timing,
    animate: boolean,
  ) {
    const rebuild =
      sides.length !== this.sides.length ||
      sides.some(
        (s, i) =>
          s.tokens.length !== this.sides[i]?.tokens.length || s.name !== this.sides[i]?.name,
      );
    this.sides = sides;
    this.turn = turn;
    if (moveKey !== this.moveKey) {
      this.moveKey = moveKey;
      this.anim =
        move && animate
          ? {
              owner: move.owner,
              token: move.token,
              from: move.from,
              path: move.path,
              captures: move.captures,
              start: performance.now(),
              stepMs: timing.step,
              captureMs: timing.capture,
              stepped: 0,
              captured: false,
            }
          : null;
    }
    if (rebuild) this.layout();
    else {
      this.drawTurn();
      this.placeTokens();
    }
  }

  /** Tokens the player may move now (or none). */
  setChoices(owner: number | null, moves: Move[]) {
    this.choiceOwner = owner;
    this.choices = moves;
    this.drawHints();
  }

  // ---- layout -----------------------------------------------------------

  private layout() {
    if (!this.ready) return;
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    const S = Math.min(W, H);
    const margin = Math.max(6, S * 0.03);
    this.cell = (S - margin * 2) / GRID;
    this.ox = (W - S) / 2 + margin;
    this.oy = (H - S) / 2 + margin;
    this.drawFrame(S, margin);
    this.drawCells();
    this.drawNames();
    this.drawTurn();
    this.buildTokens();
    this.drawHints();
    this.placeTokens();
  }

  /** Centre of a grid point (cell units, cell centres at +0.5) in pixels. */
  private px([x, y]: Cell): Pt {
    return { x: this.ox + x * this.cell, y: this.oy + y * this.cell };
  }
  private cellCentre([x, y]: Cell): Pt {
    return this.px([x + 0.5, y + 0.5]);
  }

  private drawFrame(S: number, margin: number) {
    const L = this.look;
    const g = this.frame.clear();
    const x = this.ox - margin;
    const y = this.oy - margin;
    const r = Math.max(4, margin * 0.7);
    softShadow(g, { x, y, w: S, h: S }, r, { color: L.shadow, alpha: 0.45, spread: S * 0.03 });
    g.roundRect(x, y + Math.max(2, margin * 0.15), S, S, r).fill(L.frameShadow);
    g.roundRect(x, y, S, S, r).fill(L.frame);
    woodGrain(g, { x, y, w: S, h: S }, L.frame, { seed: 31, lines: 20, alpha: 0.14 });
    if (margin > 9) {
      carvedBand(
        g,
        { x: x + margin * 0.14, y: y + margin * 0.14, w: S - margin * 0.28, h: S - margin * 0.28 },
        margin * 0.62,
        mix(L.frame, L.frameShadow, 0.55),
        "dots",
        { alpha: 0.45 },
      );
    }
    g.roundRect(x + 1, y + 1, S - 2, S - 2, r).stroke({
      width: Math.max(1, margin * 0.1),
      color: 0xffffff,
      alpha: 0.14,
    });
  }

  private drawCells() {
    const L = this.look;
    const g = this.cells.clear();
    const c = this.cell;
    const N = GRID * c;
    g.rect(this.ox, this.oy, N, N).fill(L.cell);

    // Yards: a wash of the side's colour, a sunken courtyard, four sockets.
    for (const k of [0, 1, 2, 3] as Corner[]) {
      const yx = k === 0 || k === 3 ? 0 : 9;
      const yy = k === 0 || k === 1 ? 0 : 9;
      const o = this.px([yx, yy]);
      g.rect(o.x, o.y, 6 * c, 6 * c).fill(L.sideWash[k]);
      const inset = c * 0.85;
      const court = { x: o.x + inset, y: o.y + inset, w: 6 * c - inset * 2, h: 6 * c - inset * 2 };
      g.roundRect(court.x, court.y + c * 0.06, court.w, court.h, c * 0.25).fill(
        mix(L.sideWash[k], L.ink, 0.35),
      );
      g.roundRect(court.x, court.y, court.w, court.h, c * 0.25).fill(L.court[k]);
      for (const spot of YARD_SPOTS[k]) {
        const p = this.px(spot);
        g.circle(p.x, p.y + c * 0.04, c * 0.52).fill({ color: L.ink, alpha: 0.18 });
        g.circle(p.x, p.y, c * 0.5).fill(mix(L.court[k], L.sideWash[k], 0.55));
        g.circle(p.x, p.y, c * 0.5).stroke({
          width: Math.max(1, c * 0.05),
          color: mix(L.sideWash[k], L.ink, 0.3),
        });
      }
    }

    // Home columns and start squares in the side's colour.
    for (const k of [0, 1, 2, 3] as Corner[]) {
      for (const cl of COLUMN_CELLS[k]) {
        const p = this.px(cl);
        g.rect(p.x, p.y, c, c).fill(L.sideWash[k]);
      }
      const s = this.px(TRACK_CELLS[startSquare(k)]);
      g.rect(s.x, s.y, c, c).fill(L.sideWash[k]);
    }

    // Grid lines on the loop and columns.
    const lineW = Math.max(1, c * 0.04);
    const cellsToLine = [...TRACK_CELLS, ...COLUMN_CELLS.flat()];
    for (const cl of cellsToLine) {
      const p = this.px(cl);
      g.rect(p.x, p.y, c, c);
    }
    g.stroke({ width: lineW, color: L.cellLine, alpha: 0.75 });

    // Star squares: an eight-point rosette. Start squares: an arrow along the way.
    TRACK_CELLS.forEach((cl, sq) => {
      const p = this.cellCentre(cl);
      if (isStarSquare(sq)) this.rosette(g, p, c * 0.3, L.mark);
    });
    for (const k of [0, 1, 2, 3] as Corner[]) {
      const a = this.cellCentre(TRACK_CELLS[startSquare(k)]);
      const b = this.cellCentre(TRACK_CELLS[startSquare(k) + 1]);
      const dx = Math.sign(b.x - a.x);
      const dy = Math.sign(b.y - a.y);
      const s = c * 0.22;
      g.poly([
        a.x + dx * s,
        a.y + dy * s,
        a.x - dx * s * 0.6 - dy * s,
        a.y - dy * s * 0.6 + dx * s,
        a.x - dx * s * 0.6 + dy * s,
        a.y - dy * s * 0.6 - dx * s,
      ]).fill({ color: mix(L.sideWash[k], L.ink, 0.45), alpha: 0.8 });
    }

    // Home: four triangles, one per side, under a carved stone rosette.
    const h0 = this.px([6, 6]);
    const h1 = this.px([9, 9]);
    const mid = this.px([7.5, 7.5]);
    const tri = [
      [h0.x, h0.y, h0.x, h1.y],
      [h0.x, h0.y, h1.x, h0.y],
      [h1.x, h0.y, h1.x, h1.y],
      [h0.x, h1.y, h1.x, h1.y],
    ];
    tri.forEach(([ax, ay, bx, by], k) => {
      g.poly([ax, ay, bx, by, mid.x, mid.y]).fill(L.sideWash[k]);
      g.poly([ax, ay, bx, by, mid.x, mid.y]).stroke({
        width: lineW,
        color: L.cellLine,
        alpha: 0.6,
      });
    });
    g.circle(mid.x, mid.y + c * 0.06, c * 0.82).fill({ color: L.ink, alpha: 0.25 });
    g.circle(mid.x, mid.y, c * 0.8).fill(L.stone);
    g.circle(mid.x, mid.y, c * 0.8).stroke({
      width: Math.max(1, c * 0.06),
      color: mix(L.stone, L.ink, 0.35),
    });
    this.rosette(g, mid, c * 0.55, mix(L.stone, L.ink, 0.3));
    g.circle(mid.x, mid.y, c * 0.14).fill(mix(L.stone, 0xffffff, 0.25));

    lightAndVignette(g, { x: this.ox, y: this.oy, w: N, h: N }, 0, {
      light: 0.07,
      shade: luma(L.cell) > 0.7 ? 0.1 : 0.2,
    });
  }

  /** A carved eight-point flower (star squares, the centre stone). */
  private rosette(g: Graphics, p: Pt, r: number, color: number) {
    const pts: number[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 === 0 ? r : r * 0.45;
      pts.push(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
    }
    g.poly(pts).fill({ color, alpha: 0.85 });
    g.circle(p.x, p.y, r * 0.22).fill({ color: this.look.cell, alpha: 0.9 });
  }

  private drawNames() {
    for (const child of this.names.removeChildren()) child.destroy();
    const c = this.cell;
    if (c < 14) return;
    for (const side of this.sides) {
      const k = side.corner;
      const yx = k === 0 || k === 3 ? 3 : 12;
      const yy = k === 0 || k === 1 ? 0.43 : 14.57;
      const p = this.px([yx, yy]);
      const t = new Text({
        text: side.name,
        style: {
          fontFamily: this.theme.fonts.body,
          fontSize: Math.max(9, c * 0.42),
          fontWeight: "600",
          fill: luma(this.look.sideWash[k]) > 0.55 ? this.look.ink : 0xfaf4ea,
        },
      });
      t.anchor.set(0.5);
      t.position.set(p.x, p.y);
      const maxW = c * 5.4;
      if (t.width > maxW) t.scale.set(maxW / t.width);
      this.names.addChild(t);
    }
  }

  private drawTurn() {
    const g = this.turnLayer.clear();
    if (!this.ready || this.turn === null) return;
    const side = this.sides[this.turn];
    if (!side) return;
    const k = side.corner;
    const c = this.cell;
    const yx = k === 0 || k === 3 ? 0 : 9;
    const yy = k === 0 || k === 1 ? 0 : 9;
    const o = this.px([yx, yy]);
    const w = Math.max(2, c * 0.14);
    g.rect(o.x + w / 2, o.y + w / 2, 6 * c - w, 6 * c - w).stroke({
      width: w,
      color: this.look.turnRing,
      alpha: 0.95,
    });
  }

  // ---- tokens ------------------------------------------------------------

  private buildTokens() {
    for (const t of this.tokenLayer.removeChildren()) t.destroy({ children: true });
    const L = this.look;
    const c = this.cell;
    const r = c * 0.36;
    this.tokens = this.sides.map((side) =>
      side.tokens.map(() => {
        const box = new Container();
        const g = new Graphics();
        const col = L.sides[side.corner];
        g.ellipse(0, r * 0.62, r * 0.95, r * 0.42).fill({ color: L.shadow, alpha: 0.35 });
        // A carved, turned wooden piece seen from above: base ring, body, cap.
        g.circle(0, r * 0.12, r).fill(mix(col, 0x000000, 0.35));
        g.circle(0, 0, r).fill(col);
        g.circle(0, 0, r).stroke({ width: Math.max(1, r * 0.13), color: L.tokenRim, alpha: 0.85 });
        g.circle(0, -r * 0.08, r * 0.58).fill(mix(col, 0xffffff, 0.18));
        g.circle(0, -r * 0.08, r * 0.58).stroke({
          width: Math.max(1, r * 0.08),
          color: mix(col, 0x000000, 0.3),
        });
        g.circle(0, -r * 0.14, r * 0.24).fill(mix(col, 0xffffff, 0.4));
        gloss(g, r * 0.9, 0.22);
        box.addChild(g);
        this.tokenLayer.addChild(box);
        return box;
      }),
    );
  }

  /** Where a token rests, before spreading out tokens that share a square. */
  private restPoint(side: SideInfo, token: number, pos: number): Pt {
    const k = side.corner;
    if (pos === BASE) return this.px(YARD_SPOTS[k][token % 4]);
    if (pos === HOME) {
      // In the side's own triangle, fanned out.
      const v = turnVec(-0.85, (token - (side.tokens.length - 1) / 2) * 0.42, k);
      return this.px([7.5 + v.x, 7.5 + v.y]);
    }
    const cl = cellOf(k, pos);
    return cl ? this.cellCentre(cl) : this.px([7.5, 7.5]);
  }

  private animPoint(pi: number, ti: number, now: number): Pt | null {
    const a = this.anim;
    if (!a) return null;
    const side = this.sides[pi];
    if (!side) return null;
    const t = now - a.start;
    const walkMs = a.path.length * a.stepMs;
    if (pi === a.owner && ti === a.token) {
      if (t >= walkMs) return null;
      const i = Math.floor(t / a.stepMs);
      const f = (t - i * a.stepMs) / a.stepMs;
      const fromPos = i === 0 ? a.from : a.path[i - 1];
      const p0 = this.restPoint(side, ti, fromPos);
      const p1 = this.restPoint(side, ti, a.path[i]);
      const e = easeOut(Math.min(1, f));
      return {
        x: p0.x + (p1.x - p0.x) * e,
        y: p0.y + (p1.y - p0.y) * e - Math.sin(f * Math.PI) * this.cell * 0.35,
      };
    }
    const cap = a.captures.find((cp) => cp.player === pi && cp.token === ti);
    if (cap) {
      const mover = this.sides[a.owner];
      const landing = this.restPoint(mover, a.token, a.path[a.path.length - 1]);
      if (t < walkMs) return landing;
      const f = Math.min(1, (t - walkMs) / a.captureMs);
      if (f >= 1) return null;
      const yard = this.restPoint(side, ti, BASE);
      const e = easeOut(f);
      return {
        x: landing.x + (yard.x - landing.x) * e,
        y: landing.y + (yard.y - landing.y) * e - Math.sin(f * Math.PI) * this.cell * 1.2,
      };
    }
    return null;
  }

  private placeTokens() {
    if (!this.ready) return;
    const now = performance.now();
    // Group tokens resting on the same spot so they can spread out.
    const groups = new Map<string, { pi: number; ti: number }[]>();
    const placed: { pi: number; ti: number; p: Pt; moving: boolean }[] = [];
    this.sides.forEach((side, pi) => {
      side.tokens.forEach((pos, ti) => {
        const ap = this.animPoint(pi, ti, now);
        if (ap) {
          placed.push({ pi, ti, p: ap, moving: true });
          return;
        }
        const p = this.restPoint(side, ti, pos);
        placed.push({ pi, ti, p, moving: false });
        if (pos !== BASE && pos !== HOME) {
          const key = `${Math.round(p.x)},${Math.round(p.y)}`;
          const list = groups.get(key) ?? [];
          list.push({ pi, ti });
          groups.set(key, list);
        }
      });
    });
    const c = this.cell;
    const offsets: Record<number, [number, number][]> = {
      2: [
        [-0.17, -0.17],
        [0.17, 0.17],
      ],
      3: [
        [-0.18, -0.15],
        [0.18, -0.15],
        [0, 0.18],
      ],
    };
    for (const item of placed) {
      const box = this.tokens[item.pi]?.[item.ti];
      if (!box) continue;
      let { x, y } = item.p;
      let scale = 1;
      if (!item.moving) {
        const key = `${Math.round(x)},${Math.round(y)}`;
        const list = groups.get(key);
        if (list && list.length > 1) {
          const n = list.length;
          const idx = list.findIndex((g) => g.pi === item.pi && g.ti === item.ti);
          const offs = offsets[n] ?? [
            [-0.2, -0.2],
            [0.2, -0.2],
            [-0.2, 0.2],
            [0.2, 0.2],
          ];
          const o = offs[idx % offs.length];
          x += o[0] * c;
          y += o[1] * c;
          scale = n === 2 ? 0.78 : 0.66;
        }
      }
      const pickable =
        this.choiceOwner === item.pi &&
        this.choices.some((m) => m.from === this.sides[item.pi].tokens[item.ti]);
      if (pickable) {
        const pulse = 1 + Math.sin(now / 180) * 0.06;
        scale *= pulse * 1.08;
      }
      box.position.set(x, y);
      box.scale.set(item.moving ? 1.12 : scale);
      box.zIndex = item.moving ? 1000 : pickable ? 500 + y : y;
    }
    this.tokenLayer.sortableChildren = true;
  }

  /** Rings round tokens that can move, and a dot where each would land. */
  private drawHints() {
    const g = this.hints.clear();
    if (!this.ready || this.choiceOwner === null) return;
    const side = this.sides[this.choiceOwner];
    if (!side) return;
    const c = this.cell;
    const L = this.look;
    for (const m of this.choices) {
      const from = this.restPoint(side, m.token, m.from);
      g.circle(from.x, from.y, c * 0.5).stroke({
        width: Math.max(2, c * 0.1),
        color: L.turnRing,
        alpha: 0.95,
      });
      const to = this.restPoint(side, m.token, m.to);
      g.circle(to.x, to.y, c * 0.2).fill({ color: L.hint, alpha: 0.75 });
      g.circle(to.x, to.y, c * 0.2).stroke({
        width: Math.max(1, c * 0.05),
        color: L.ink,
        alpha: 0.4,
      });
    }
  }

  private onTap = (e: FederatedPointerEvent) => {
    if (this.choiceOwner === null || !this.choices.length) return;
    const side = this.sides[this.choiceOwner];
    if (!side) return;
    const { x, y } = e.global;
    const c = this.cell;
    let best: { token: number; d: number } | null = null;
    for (const m of this.choices) {
      // Tap a token that can move, or the spot it would land on.
      for (const p of [
        this.restPoint(side, m.token, m.from),
        this.restPoint(side, m.token, m.to),
      ]) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < c * 0.75 && (!best || d < best.d)) best = { token: m.token, d };
      }
    }
    // Any token of the yard counts when coming out.
    if (!best) {
      const out = this.choices.find((m) => m.from === BASE);
      if (out) {
        for (const spot of YARD_SPOTS[side.corner]) {
          const p = this.px(spot);
          if (Math.hypot(p.x - x, p.y - y) < c * 0.8) best = { token: out.token, d: 0 };
        }
      }
    }
    if (best) this.callbacks.onPick?.(best.token);
  };

  private tick = () => {
    const a = this.anim;
    if (a) {
      const t = performance.now() - a.start;
      const steps = Math.min(a.path.length, Math.floor(t / a.stepMs) + 1);
      while (a.stepped < steps) {
        a.stepped++;
        if (a.stepped === a.path.length && a.path[a.path.length - 1] === HOME)
          this.callbacks.onHome?.();
        else this.callbacks.onStep?.();
      }
      const walkMs = a.path.length * a.stepMs;
      if (!a.captured && a.captures.length && t >= walkMs) {
        a.captured = true;
        this.callbacks.onCapture?.();
      }
      if (t >= walkMs + (a.captures.length ? a.captureMs : 0)) {
        this.anim = null;
        this.callbacks.onDone?.();
      }
    }
    this.placeTokens();
  };
}
