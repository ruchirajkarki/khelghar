/**
 * PixiJS drawing and touch handling for the carrom board. It knows the
 * board geometry but not the rules, and has no colours of its own: they
 * come from the theme through look.ts.
 *
 * The board is turned so your own base line is always at the bottom.
 * Controls (phone and mouse alike):
 * - drag the striker sideways to place it on your base line;
 * - press anywhere else and pull back, like a catapult: the arrow shows
 *   where it goes, the pull length is the power; let go to shoot.
 */

import {
  BASELINE_HALF,
  BOARD,
  CENTER,
  COIN_RADIUS,
  type Disc,
  OUTER_CIRCLE,
  POCKET_RADIUS,
  POCKETS,
  rotateDir,
  type ShotRecord,
  type Side,
  Sim,
  type SimEvent,
  STEP_HZ,
  STRIKER_RADIUS,
  strikerSpot,
  toLocalPoint,
  type Vec,
} from "@khelghar/carrom";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, type Texture } from "pixi.js";
import {
  carvedBand,
  darken,
  gloss,
  lightAndVignette,
  lighten,
  luma,
  softShadow,
  woodGrain,
} from "@/lib/art";
import { artIcon } from "@/lib/art/actor";
import { loadArtSet } from "@/lib/art/images";
import { type CarromLook, type CoinLook, carromLook, mix } from "./look";

/** Pull this far (board mm) for full power. */
const FULL_PULL = 190;
const MIN_POWER = 0.04;

export interface ViewState {
  coins: readonly Disc[];
  /** The side shown at the bottom (yours, or the first seat when watching). */
  viewSide: Side;
  /** You may place and shoot now. */
  canPlay: boolean;
  forwardOnly: boolean;
  /** Your striker spot along the base line. */
  t: number;
  /** Is a striker spot free of coins? */
  isFree: (t: number) => boolean;
  /** Someone else's turn: their striker and live aim. */
  other: { side: Side; t: number; dx: number; dy: number; pull: number } | null;
}

export interface ViewCallbacks {
  onPlace(t: number): void;
  onAim(aim: { t: number; dx: number; dy: number; pull: number }): void;
  onShoot(shot: { t: number; dx: number; dy: number; power: number }): void;
  onEvent(e: SimEvent): void;
}

export class CarromView {
  private app = new Application();
  private boardLayer = new Graphics();
  private guide = new Graphics();
  private discLayer = new Container();
  private discs = new Map<number, Container>();
  /** Coin pictures from the Carrom atlas (lib/art/images.ts); drawn coins when missing. */
  private coinArt: Partial<Record<Disc["kind"], Texture>> = {};
  private look: CarromLook;
  private state: ViewState | null = null;
  private ready = false;
  private destroyed = false;
  private size = 0;
  private ox = 0;
  private oy = 0;
  private scale = 1;
  private drag:
    | { mode: "place" }
    | { mode: "pull"; anchor: Vec; dir: Vec | null; power: number }
    | null = null;
  private replay: { sim: Sim; started: number; stepsDone: number; done: () => void } | null = null;

  constructor(
    theme: Theme,
    private cb: ViewCallbacks,
  ) {
    this.look = carromLook(theme);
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
    this.app.stage.addChild(this.boardLayer, this.discLayer, this.guide);
    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = this.app.screen;
    this.app.stage.on("pointerdown", (e) => this.down(e.global));
    this.app.stage.on("globalpointermove", (e) => this.move(e.global));
    this.app.stage.on("pointerup", () => this.up());
    this.app.stage.on("pointerupoutside", () => this.up());
    this.app.renderer.on("resize", () => this.redrawAll());
    this.app.ticker.add(() => this.tick());
    this.ready = true;
    this.redrawAll();
    void loadArtSet("carrom", ["white", "black", "queen", "striker"] as const).then((set) => {
      if (this.destroyed) return;
      for (const k of ["white", "black", "queen", "striker"] as const)
        if (set[k]) this.coinArt[k] = set[k];
      this.redrawAll();
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setTheme(theme: Theme) {
    this.look = carromLook(theme);
    if (this.ready) this.redrawAll();
  }

  update(state: ViewState) {
    const sideChanged = this.state?.viewSide !== state.viewSide;
    this.state = state;
    if (!state.canPlay) this.drag = null;
    if (!this.ready) return;
    if (sideChanged) this.drawBoard();
    if (!this.replay) this.placeDiscs(state.coins, null);
    this.drawGuide();
  }

  /** Animate a shot from its starting discs. `done` runs when it settles. */
  playShot(record: ShotRecord, done: () => void) {
    this.finishReplay();
    this.drag = null;
    this.replay = { sim: new Sim(record.start), started: performance.now(), stepsDone: 0, done };
    if (this.ready) this.drawGuide();
  }

  get rolling() {
    return this.replay !== null;
  }

  /** Jump to the end of a running replay. */
  finishReplay() {
    const r = this.replay;
    if (!r) return;
    while (!r.sim.done) r.sim.step();
    this.replay = null;
    r.done();
  }

  // ---- geometry ----------------------------------------------------------

  private get side(): Side {
    return this.state?.viewSide ?? 0;
  }

  /** Board point -> screen. */
  private px(p: Vec) {
    const l = toLocalPoint(p, this.side);
    return { x: this.ox + l.x * this.scale, y: this.oy + l.y * this.scale };
  }

  /** Screen -> local board point (as seen from the bottom). */
  private local(s: Vec) {
    return { x: (s.x - this.ox) / this.scale, y: (s.y - this.oy) / this.scale };
  }

  // ---- input -------------------------------------------------------------

  private down(g: Vec) {
    const st = this.state;
    if (!st?.canPlay || this.replay) return;
    const p = this.local(g);
    const spot = toLocalPoint(strikerSpot(this.side, st.t), this.side);
    const near = Math.hypot(p.x - spot.x, p.y - spot.y) < STRIKER_RADIUS * 2.2;
    this.drag = near ? { mode: "place" } : { mode: "pull", anchor: p, dir: null, power: 0 };
    if (near) this.move(g);
  }

  private move(g: Vec) {
    const st = this.state;
    const d = this.drag;
    if (!st || !d) return;
    const p = this.local(g);
    if (d.mode === "place") {
      const t = Math.min(1, Math.max(0, (p.x - (CENTER - BASELINE_HALF)) / (2 * BASELINE_HALF)));
      this.cb.onPlace(t);
      this.cb.onAim({ t, dx: 0, dy: 0, pull: 0 });
      return;
    }
    const vx = d.anchor.x - p.x;
    const vy = d.anchor.y - p.y;
    const len = Math.hypot(vx, vy);
    d.power = Math.min(1, len / FULL_PULL);
    d.dir = len > 4 ? { x: vx / len, y: vy / len } : null;
    if (d.dir) {
      const b = rotateDir(d.dir, this.side);
      this.cb.onAim({ t: st.t, dx: b.x, dy: b.y, pull: d.power });
    }
    this.drawGuide();
  }

  private up() {
    const st = this.state;
    const d = this.drag;
    this.drag = null;
    if (!st || !d) return;
    if (
      d.mode === "pull" &&
      d.dir &&
      d.power >= MIN_POWER &&
      this.aimOk(d.dir) &&
      st.isFree(st.t)
    ) {
      const b = rotateDir(d.dir, this.side);
      this.cb.onShoot({ t: st.t, dx: b.x, dy: b.y, power: d.power });
    } else {
      this.cb.onAim({ t: st.t, dx: 0, dy: 0, pull: 0 });
    }
    this.drawGuide();
  }

  private aimOk(localDir: Vec) {
    return !this.state?.forwardOnly || localDir.y < 0;
  }

  // ---- drawing -----------------------------------------------------------

  /** The wooden frame: thinner on small screens so the playing surface gets the room. */
  private frameWidth() {
    return this.size * (this.size < 440 ? 0.035 : 0.06);
  }

  private redrawAll() {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    this.size = Math.min(w, h);
    const frame = this.frameWidth();
    this.scale = (this.size - 2 * frame) / BOARD;
    this.ox = (w - this.size) / 2 + frame;
    this.oy = (h - this.size) / 2 + frame;
    this.app.stage.hitArea = this.app.screen;
    this.drawBoard();
    for (const g of this.discs.values()) g.destroy();
    this.discs.clear();
    this.discLayer.removeChildren();
    if (this.state) this.placeDiscs(this.state.coins, null);
    this.drawGuide();
  }

  private drawBoard() {
    const L = this.look;
    const g = this.boardLayer.clear();
    const s = this.scale;
    const frame = this.frameWidth();
    const x0 = this.ox - frame;
    const y0 = this.oy - frame;
    const full = BOARD * s + 2 * frame;
    const outer = { x: x0, y: y0, w: full, h: full };
    const rad = full * L.corner;
    // Shadow on the table, then the polished frame with its grain.
    softShadow(g, outer, rad, { alpha: 0.5, spread: full * 0.03 });
    g.roundRect(x0, y0 + Math.max(2, frame * 0.12), full, full, rad).fill(darken(L.frame, 0.4));
    g.roundRect(x0, y0, full, full, rad).fill(L.frame);
    if (!L.glow) {
      woodGrain(g, outer, L.frame, { seed: 3, lines: 26, alpha: 0.2 });
      // Thin inlaid band round the frame (dots on wood, like brass pins).
      if (frame > 14) {
        const band = frame * 0.5;
        const bandColor = luma(L.frame) > 0.5 ? darken(L.frame, 0.35) : lighten(L.frame, 0.3);
        carvedBand(
          g,
          {
            x: x0 + frame * 0.25,
            y: y0 + frame * 0.25,
            w: full - frame * 0.5,
            h: full - frame * 0.5,
          },
          band,
          bandColor,
          "dots",
          {
            alpha: 0.6,
            spacing: band * 1.6,
          },
        );
      }
    }
    // Varnish: a light edge at the top left of the frame.
    g.roundRect(x0 + 1, y0 + 1, full - 2, full - 2, rad).stroke({
      width: Math.max(1, frame * 0.1),
      color: 0xffffff,
      alpha: L.glow ? 0.08 : 0.18,
    });
    // The surface sits below the frame: a dark lip all round.
    g.rect(this.ox - 3, this.oy - 3, BOARD * s + 6, BOARD * s + 6).fill(L.frameEdge);
    g.rect(this.ox - 1, this.oy - 1, BOARD * s + 2, BOARD * s + 2).fill(darken(L.surface, 0.3));
    // Playing surface: light plywood with grain and a polished sheen.
    const surf = { x: this.ox, y: this.oy, w: BOARD * s, h: BOARD * s };
    g.rect(surf.x, surf.y, surf.w, surf.h).fill(L.surface);
    if (!L.glow) woodGrain(g, surf, L.surface, { seed: 9, lines: 34, vertical: true, alpha: 0.12 });
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 40; i++) {
      const y = this.oy + rnd() * BOARD * s;
      const c = L.surfaceGrain[i % L.surfaceGrain.length];
      g.moveTo(this.ox, y)
        .bezierCurveTo(
          this.ox + BOARD * s * 0.3,
          y + (rnd() - 0.5) * 8,
          this.ox + BOARD * s * 0.7,
          y + (rnd() - 0.5) * 8,
          this.ox + BOARD * s,
          y + (rnd() - 0.5) * 6,
        )
        .stroke({
          width: Math.max(0.5, s * (0.6 + rnd() * 1.2)),
          color: c,
          alpha: L.glow ? 0.06 : 0.08,
        });
    }
    lightAndVignette(g, surf, 0, { light: L.glow ? 0.03 : 0.1, shade: L.glow ? 0.3 : 0.16 });

    const line = { width: Math.max(1, s * 1.6), color: L.line, alpha: 0.9 };
    const accent = L.glow ? { width: Math.max(2, s * 4), color: L.lineAccent, alpha: 0.18 } : null;
    const P = (x: number, y: number) => ({ x: this.ox + x * s, y: this.oy + y * s });

    // Base lines on all four sides: two lines with a red-dot circle at each end.
    for (const side of [0, 1, 2, 3] as Side[]) {
      const a = strikerSpot(side, 0);
      const b = strikerSpot(side, 1);
      const la = toLocalPoint(a, this.side);
      const lb = toLocalPoint(b, this.side);
      const horiz = Math.abs(la.y - lb.y) < 1;
      const off = 15.9;
      for (const k of [-1, 1]) {
        const ax = horiz ? la.x : la.x + k * off;
        const ay = horiz ? la.y + k * off : la.y;
        const bx = horiz ? lb.x : lb.x + k * off;
        const by = horiz ? lb.y + k * off : lb.y;
        if (accent)
          g.moveTo(P(ax, ay).x, P(ax, ay).y).lineTo(P(bx, by).x, P(bx, by).y).stroke(accent);
        g.moveTo(P(ax, ay).x, P(ax, ay).y).lineTo(P(bx, by).x, P(bx, by).y).stroke(line);
      }
      for (const e of [la, lb]) {
        g.circle(P(e.x, e.y).x, P(e.x, e.y).y, off * s).stroke(line);
        g.circle(P(e.x, e.y).x, P(e.x, e.y).y, off * 0.62 * s).fill({
          color: L.queen.face,
          alpha: 0.85,
        });
      }
    }
    // Corner arrows towards the centre, ending in a small arc.
    for (const pk of POCKETS) {
      const l = toLocalPoint(pk, this.side);
      const dx = Math.sign(CENTER - l.x);
      const dy = Math.sign(CENTER - l.y);
      const start = { x: l.x + dx * 60, y: l.y + dy * 60 };
      const end = { x: l.x + dx * 230, y: l.y + dy * 230 };
      g.moveTo(P(start.x, start.y).x, P(start.x, start.y).y)
        .lineTo(P(end.x, end.y).x, P(end.x, end.y).y)
        .stroke(line);
      g.circle(
        P(end.x + dx * 10, end.y + dy * 10).x,
        P(end.x + dx * 10, end.y + dy * 10).y,
        12 * s,
      ).stroke(line);
      g.moveTo(P(start.x + dx * 14, start.y).x, P(start.x + dx * 14, start.y).y)
        .lineTo(P(start.x, start.y).x, P(start.x, start.y).y)
        .lineTo(P(start.x, start.y + dy * 14).x, P(start.x, start.y + dy * 14).y)
        .stroke(line);
    }
    // Centre circles and a simple star.
    const c = P(CENTER, CENTER);
    if (accent) g.circle(c.x, c.y, OUTER_CIRCLE * s).stroke(accent);
    g.circle(c.x, c.y, OUTER_CIRCLE * s).stroke(line);
    g.circle(c.x, c.y, (OUTER_CIRCLE - 6) * s).stroke({ ...line, width: line.width * 0.6 });
    for (let i = 0; i < 8; i++) {
      // Eight points of a star, from fixed unit vectors (no trig needed for a fixed shape).
      const v = STAR[i];
      const tip = {
        x: c.x + v.x * (OUTER_CIRCLE - 14) * s,
        y: c.y + v.y * (OUTER_CIRCLE - 14) * s,
      };
      const w = STAR[(i + 2) % 8];
      const side1 = { x: c.x + w.x * 9 * s, y: c.y + w.y * 9 * s };
      const side2 = { x: c.x - w.x * 9 * s, y: c.y - w.y * 9 * s };
      g.poly([side1.x, side1.y, tip.x, tip.y, side2.x, side2.y]).fill({
        color: L.line,
        alpha: i % 2 ? 0.18 : 0.32,
      });
    }
    g.circle(c.x, c.y, (COIN_RADIUS + 2) * s).stroke(line);
    // Pockets.
    for (const pk of POCKETS) {
      const q = this.px(pk);
      // Rim, then a hole that gets darker towards the middle (the net below).
      g.circle(q.x, q.y, (POCKET_RADIUS + 4) * s).fill(L.pocketRim);
      g.circle(q.x, q.y, (POCKET_RADIUS + 1.5) * s).fill(darken(L.pocketRim, 0.35));
      g.circle(q.x, q.y, POCKET_RADIUS * s).fill(mix(L.pocket, L.pocketRim, 0.35));
      g.circle(q.x + 1.5 * s, q.y + 2 * s, POCKET_RADIUS * 0.82 * s).fill(L.pocket);
      g.circle(q.x + 2 * s, q.y + 3 * s, POCKET_RADIUS * 0.5 * s).fill(darken(L.pocket, 0.5));
      if (L.glow)
        g.circle(q.x, q.y, (POCKET_RADIUS + 2) * s).stroke({
          width: 2,
          color: L.lineAccent,
          alpha: 0.6,
        });
    }
  }

  private coinLook(kind: Disc["kind"]): CoinLook {
    const L = this.look;
    return kind === "white"
      ? L.white
      : kind === "black"
        ? L.black
        : kind === "queen"
          ? L.queen
          : L.striker;
  }

  private discGraphic(d: Disc) {
    const have = this.discs.get(d.id);
    if (have) return have;
    let g: Graphics;
    const L = this.look;
    const c = this.coinLook(d.kind);
    const r = (d.kind === "striker" ? STRIKER_RADIUS : COIN_RADIUS) * this.scale;
    const tex = L.glow ? undefined : this.coinArt[d.kind];
    if (tex) {
      // A coin picture: drop shadow, then the turned coin itself.
      const box = new Container();
      box.addChild(
        new Graphics()
          .circle(r * 0.12, r * 0.18, r)
          .fill({ color: L.shadow.color, alpha: L.shadow.alpha }),
      );
      box.addChild(artIcon(tex, r * 2.08));
      this.discs.set(d.id, box);
      this.discLayer.addChild(box);
      return box;
    }
    g = new Graphics();
    if (!L.glow)
      g.circle(r * 0.12, r * 0.18, r).fill({ color: L.shadow.color, alpha: L.shadow.alpha });
    if (L.glow) {
      g.circle(0, 0, r * 1.25).fill({ color: c.face, alpha: 0.18 });
      g.circle(0, 0, r).fill(mix(c.face, L.surface, 0.75));
      g.circle(0, 0, r * 0.92).stroke({ width: Math.max(1.5, r * 0.16), color: c.face });
      g.circle(0, 0, r * 0.45).stroke({ width: Math.max(1, r * 0.08), color: c.face, alpha: 0.8 });
    } else {
      // Turned wooden coin: side, face, two cut rings, and a varnish shine.
      g.circle(0, r * 0.06, r).fill(darken(c.rim, 0.25));
      g.circle(0, 0, r).fill(c.rim);
      g.circle(-r * 0.03, -r * 0.04, r * 0.88).fill(c.face);
      g.circle(0, 0, r * 0.64).stroke({ width: Math.max(1, r * 0.09), color: c.inner });
      g.circle(r * 0.02, r * 0.03, r * 0.64).stroke({
        width: Math.max(0.6, r * 0.03),
        color: 0xffffff,
        alpha: 0.2,
      });
      g.circle(0, 0, r * 0.3).stroke({ width: Math.max(1, r * 0.07), color: c.inner });
      gloss(g, r, luma(c.face) > 0.6 ? 0.25 : 0.18);
      if (d.kind === "striker") {
        // A carved star on the striker so it reads apart from the coins.
        for (let i = 0; i < 8; i += 2) {
          const v = STAR[i];
          g.moveTo(-v.x * r * 0.55, -v.y * r * 0.55)
            .lineTo(v.x * r * 0.55, v.y * r * 0.55)
            .stroke({ width: Math.max(1, r * 0.07), color: c.inner });
        }
      }
    }
    this.discs.set(d.id, g);
    this.discLayer.addChild(g);
    return g;
  }

  /** Put the discs where they are. The striker shows at your spot when you're aiming. */
  private placeDiscs(coins: readonly Disc[], striker: Disc | null) {
    const seen = new Set<number>();
    for (const d of coins) {
      if (!d.on || d.kind === "striker") continue;
      const g = this.discGraphic(d);
      const p = this.px(d);
      g.position.set(p.x, p.y);
      g.visible = true;
      g.alpha = 1;
      seen.add(d.id);
    }
    let s = striker;
    const st = this.state;
    if (!s && st && !this.replay) {
      if (st.canPlay) {
        const at = strikerSpot(st.viewSide, st.t);
        s = { id: 0, kind: "striker", x: at.x, y: at.y, vx: 0, vy: 0, on: true };
      } else if (st.other) {
        const at = strikerSpot(st.other.side, st.other.t);
        s = { id: 0, kind: "striker", x: at.x, y: at.y, vx: 0, vy: 0, on: true };
      }
    }
    if (s?.on) {
      const g = this.discGraphic(s);
      const p = this.px(s);
      g.position.set(p.x, p.y);
      g.visible = true;
      g.alpha = st?.canPlay && !st.isFree(st.t) && !this.replay ? 0.5 : 1;
      seen.add(0);
    }
    for (const [id, g] of this.discs) if (!seen.has(id)) g.visible = false;
  }

  private drawGuide() {
    const g = this.guide.clear();
    const st = this.state;
    if (!st || this.replay || !this.ready) return;
    const L = this.look;
    const s = this.scale;
    if (st.canPlay) {
      const spot = strikerSpot(st.viewSide, st.t);
      const p = this.px(spot);
      const free = st.isFree(st.t);
      g.circle(p.x, p.y, (STRIKER_RADIUS + 5) * s).stroke({
        width: 2,
        color: free ? L.aim : L.aimBad,
        alpha: 0.8,
      });
      const d = this.drag;
      if (d?.mode === "pull" && d.dir) {
        const ok = this.aimOk(d.dir) && free && d.power >= MIN_POWER;
        const col = ok ? L.aim : L.aimBad;
        const bdir = rotateDir(d.dir, st.viewSide);
        this.drawAimLine(g, spot, bdir, d.power, col, st.coins);
        // The pull itself: a band from the striker back towards your finger.
        const back = { x: p.x - d.dir.x * d.power * 70 * s, y: p.y - d.dir.y * d.power * 70 * s };
        g.moveTo(p.x, p.y)
          .lineTo(back.x, back.y)
          .stroke({ width: Math.max(2, 4 * s), color: col, alpha: 0.35 });
        // Power bar under the board edge.
        const w = BOARD * s * 0.5;
        const x = this.ox + (BOARD * s - w) / 2;
        const y = this.oy + BOARD * s + this.size * 0.06 * 0.35;
        g.roundRect(x, y, w, Math.max(4, s * 8), 4).fill({ color: L.frameEdge, alpha: 0.7 });
        g.roundRect(x, y, w * d.power, Math.max(4, s * 8), 4).fill(col);
      }
    } else if (st.other && st.other.pull > 0) {
      const spot = strikerSpot(st.other.side, st.other.t);
      this.drawAimLine(
        g,
        spot,
        { x: st.other.dx, y: st.other.dy },
        st.other.pull,
        L.aim,
        st.coins,
        0.5,
      );
    }
  }

  /** Aim line from the striker to the first thing it would touch, with a ghost striker there. */
  private drawAimLine(
    g: Graphics,
    from: Vec,
    dir: Vec,
    power: number,
    color: number,
    coins: readonly Disc[],
    alpha = 0.9,
  ) {
    const s = this.scale;
    const len = Math.hypot(dir.x, dir.y) || 1;
    const u = { x: dir.x / len, y: dir.y / len };
    let hit = Infinity;
    for (const c of coins) {
      if (!c.on) continue;
      const ox = c.x - from.x;
      const oy = c.y - from.y;
      const along = ox * u.x + oy * u.y;
      if (along <= 0) continue;
      const off2 = ox * ox + oy * oy - along * along;
      const rr = (COIN_RADIUS + STRIKER_RADIUS) ** 2;
      if (off2 >= rr) continue;
      hit = Math.min(hit, along - Math.sqrt(rr - off2));
    }
    // Or the frame.
    const lim = (p: number, v: number) =>
      v > 0 ? (BOARD - STRIKER_RADIUS - p) / v : v < 0 ? (STRIKER_RADIUS - p) / v : Infinity;
    const wall = Math.min(lim(from.x, u.x), lim(from.y, u.y));
    const reach = Math.min(hit, wall, 120 + power * 600);
    const a = this.px(from);
    const b = this.px({ x: from.x + u.x * reach, y: from.y + u.y * reach });
    // Dashed line.
    const steps = Math.max(2, Math.floor(reach / 14));
    for (let i = 0; i < steps; i += 2) {
      const t0 = i / steps;
      const t1 = Math.min(1, (i + 1) / steps);
      g.moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0)
        .lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1)
        .stroke({ width: Math.max(1.5, 2.5 * s), color, alpha });
    }
    if (hit <= reach)
      g.circle(b.x, b.y, STRIKER_RADIUS * s).stroke({ width: 1.5, color, alpha: alpha * 0.8 });
  }

  // ---- replay ------------------------------------------------------------

  private tick() {
    const r = this.replay;
    if (!r) return;
    const want = Math.floor(((performance.now() - r.started) / 1000) * STEP_HZ);
    while (r.stepsDone < want && !r.sim.done) {
      for (const e of r.sim.step()) this.cb.onEvent(e);
      r.stepsDone++;
    }
    const striker = r.sim.discs.find((d) => d.id === 0) ?? null;
    this.placeDiscs(r.sim.discs, striker);
    if (r.sim.done) {
      this.replay = null;
      r.done();
      if (this.state) this.placeDiscs(this.state.coins, null);
      this.drawGuide();
    }
  }
}

/** Eight unit directions, every 45 degrees. */
const H = Math.SQRT1_2;
const STAR: Vec[] = [
  { x: 0, y: -1 },
  { x: H, y: -H },
  { x: 1, y: 0 },
  { x: H, y: H },
  { x: 0, y: 1 },
  { x: -H, y: H },
  { x: -1, y: 0 },
  { x: -H, y: -H },
];
