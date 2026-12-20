/**
 * PixiJS drawing for the Baghchal board. It knows nothing about the rules
 * and has no colors of its own: every color, texture and piece look comes
 * from the current Theme. The React component tells it what to show, and it
 * reports which board point was tapped.
 */

import { colOf, LINES, type Piece, POINTS, rowOf } from "@khelghar/baghchal";
import type { PieceStyle, Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, type Texture } from "pixi.js";
import {
  type BandMotif,
  bevelFrame,
  carvedBand,
  darken,
  gloss,
  lightAndVignette,
  lighten,
  luma,
  metalStud,
  softShadow,
} from "@/lib/art";
import { ArtActor } from "@/lib/art/actor";
import { boardPictureFits, loadArtAnims, loadArtSet } from "@/lib/art/images";
import { drawEmblem, drawToken } from "./pieces";

export interface BoardHighlights {
  /** Pieces the current player can pick up. */
  selectable: number[];
  /** The piece that is picked up. */
  selected: number | null;
  /** Where the selected piece can step. */
  targets: number[];
  /** Where the selected tiger can jump to capture. */
  captureTargets: number[];
  /** Faint markers for every legal goat placement. */
  placeHints: number[];
  /** The last move, for a soft trail and the move animation. */
  lastMove: { from?: number; over?: number; to: number } | null;
  /** Tigers that can't move (shown when goats win). */
  trapped: number[];
}

const EMPTY: BoardHighlights = {
  selectable: [],
  selected: null,
  targets: [],
  captureTargets: [],
  placeHints: [],
  lastMove: null,
  trapped: [],
};

import { rng } from "@/lib/art";

/** The carved motif on each surface's rim. */
const RIM_MOTIF: Record<Theme["board"]["surface"], BandMotif> = {
  stone: "petals",
  flat: "dots",
  fabric: "triangles",
  snow: "dots",
  night: "studs",
};

export class BoardView {
  private app = new Application();
  private boardLayer = new Graphics();
  /** Optional board picture (see lib/art/images.ts), between surface and lines. */
  private boardArt = new Container();
  private linesLayer = new Graphics();
  /** Pictures from the Baghchal atlas, once loaded (null keeps the drawn art). */
  private art: { board: Texture | null; tiger: Texture[] | null; goat: Texture[] | null } = {
    board: null,
    tiger: null,
    goat: null,
  };
  private overlay = new Graphics();
  private pieces = new Container();
  private effects = new Container();
  private size = 0;
  private pieceList: readonly Piece[] = Array(POINTS).fill(null);
  private highlights = EMPTY;
  private moveCount = -1;
  private destroyed = false;
  private ready = false;

  constructor(
    private theme: Theme,
    private onPointTap: (point: number) => void,
  ) {}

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
      this.boardLayer,
      this.boardArt,
      this.linesLayer,
      this.overlay,
      this.pieces,
      this.effects,
    );
    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = this.app.screen;
    this.app.stage.on("pointertap", (e) => {
      const p = this.pointNear(e.global.x, e.global.y);
      if (p !== null) this.onPointTap(p);
    });
    this.app.stage.on("pointermove", (e) => {
      const p = this.pointNear(e.global.x, e.global.y);
      this.app.canvas.style.cursor = p !== null && this.isClickable(p) ? "pointer" : "default";
    });
    this.app.renderer.on("resize", () => this.redrawAll());
    this.ready = true;
    this.redrawAll();
    // Pictures, when the atlas has them, replace the drawn art once loaded.
    void Promise.all([
      loadArtSet("baghchal", ["board"] as const),
      loadArtAnims("baghchal", ["tiger", "goat"] as const),
    ]).then(([set, anims]) => {
      if (this.destroyed || (!set.board && !anims.tiger && !anims.goat)) return;
      this.art = { board: set.board, tiger: anims.tiger, goat: anims.goat };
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

  update(pieces: readonly Piece[], highlights: BoardHighlights, moveCount: number) {
    const isNewMove = moveCount === this.moveCount + 1 && this.moveCount >= 0;
    this.moveCount = moveCount;
    this.pieceList = pieces;
    this.highlights = highlights;
    if (!this.ready) return;
    this.drawOverlay();
    this.drawPieces(isNewMove ? highlights.lastMove : null);
  }

  // --- geometry -----------------------------------------------------------

  private get margin() {
    return this.size * 0.14;
  }
  /** The board picture is used on the default theme only (its look is stone). */
  private get pictureBoard() {
    return !!this.art.board && boardPictureFits(this.theme.id);
  }
  /** Where the grid sits, as shares of the board: the picture has its own. */
  private get grid() {
    return this.pictureBoard
      ? { x0: 0.165, y0: 0.165, span: 0.656 }
      : { x0: 0.14, y0: 0.14, span: 0.72 };
  }
  private get cell() {
    return (this.size * this.grid.span) / 4;
  }
  private get pieceRadius() {
    return this.cell * this.theme.pieces.size;
  }
  private get originX() {
    return (this.app.screen.width - this.size) / 2;
  }
  private get originY() {
    return (this.app.screen.height - this.size) / 2;
  }
  private xy(p: number) {
    return {
      x: this.originX + this.size * this.grid.x0 + colOf(p) * this.cell,
      y: this.originY + this.size * this.grid.y0 + rowOf(p) * this.cell,
    };
  }
  private pointNear(x: number, y: number): number | null {
    let best: number | null = null;
    let bestD = this.cell * 0.45;
    for (let p = 0; p < POINTS; p++) {
      const c = this.xy(p);
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }
  private isClickable(p: number) {
    const h = this.highlights;
    return (
      h.selectable.includes(p) ||
      h.targets.includes(p) ||
      h.captureTargets.includes(p) ||
      h.placeHints.includes(p)
    );
  }

  // --- board --------------------------------------------------------------

  private redrawAll() {
    this.size = Math.min(this.app.screen.width, this.app.screen.height);
    this.drawBoard();
    this.drawOverlay();
    this.drawPieces(null);
  }

  private drawBoard() {
    const b = this.theme.board;
    const g = this.boardLayer.clear();
    const lg = this.linesLayer.clear();
    const S = this.size;
    const pad = S * 0.025;
    const outer = { x: this.originX + pad, y: this.originY + pad, w: S - 2 * pad, h: S - 2 * pad };
    const r = S * b.cornerRadius;
    const rimW = S * 0.045;

    for (const c of this.boardArt.removeChildren()) c.destroy();
    if (this.pictureBoard && this.art.board) {
      // The carved stone board picture: it brings its own rim, lines and sockets.
      const sq = {
        x: this.originX + S * 0.01,
        y: this.originY + S * 0.01,
        w: S * 0.98,
        h: S * 0.98,
      };
      softShadow(g, sq, S * 0.02, { alpha: 0.5, spread: S * 0.03 });
      const sp = new Sprite(this.art.board);
      sp.position.set(this.originX, this.originY);
      sp.width = S;
      sp.height = S;
      this.boardArt.addChild(sp);
      lightAndVignette(lg, sq, S * 0.02, { light: 0.06, shade: 0.12 });
      return;
    }

    // Shadow on the table, then a raised, bevelled rim with a carved band.
    softShadow(g, outer, r, { alpha: 0.5, spread: S * 0.03 });
    const inner = bevelFrame(g, outer, r, rimW, b.rim, { edge: b.rimShadow, depth: S * 0.012 });
    const bandColor = luma(b.rim) > 0.55 ? darken(b.rim, 0.28) : lighten(b.rim, 0.22);
    carvedBand(
      g,
      {
        x: outer.x + rimW * 0.12,
        y: outer.y + rimW * 0.12,
        w: outer.w - rimW * 0.24,
        h: outer.h - rimW * 0.24,
      },
      rimW * 0.76,
      bandColor,
      RIM_MOTIF[b.surface],
      {
        alpha: 0.55,
        accent: b.rimShadow,
      },
    );

    g.roundRect(inner.x, inner.y, inner.w, inner.h, inner.r).fill(b.base);
    const area = { x: inner.x, y: inner.y, w: inner.w, r: inner.r };
    switch (b.surface) {
      case "stone":
        this.paintStone(g, area);
        break;
      case "flat":
        this.paintFlat(g, area);
        break;
      case "fabric":
        this.paintFabric(g, area);
        break;
      case "snow":
        this.paintSnow(g, area);
        break;
      case "night":
        this.paintNight(g, area);
        break;
    }

    // Lamp light from the top left and darker corners.
    const night = b.surface === "night";
    lightAndVignette(lg, { x: inner.x, y: inner.y, w: inner.w, h: inner.h }, inner.r, {
      light: night ? 0.05 : 0.12,
      shade: night ? 0.35 : luma(b.base) > 0.7 ? 0.1 : 0.26,
    });
    lg.roundRect(inner.x, inner.y, inner.w, inner.h, inner.r).stroke({
      width: S * 0.004,
      color: b.rimShadow,
      alpha: 0.7,
    });

    this.drawLines(lg);
  }

  private paintStone(g: Graphics, a: { x: number; y: number; w: number }) {
    const b = this.theme.board;
    const rand = rng(7);
    // Mottled patches.
    for (let i = 0; i < 26; i++) {
      const c = b.texture[i % b.texture.length];
      const rad = a.w * (0.06 + rand() * 0.12);
      const cx = a.x + rad + rand() * (a.w - 2 * rad);
      const cy = a.y + rad + rand() * (a.w - 2 * rad);
      g.circle(cx, cy, rad).fill({ color: c, alpha: 0.18 });
    }
    // Grain speckles.
    for (let i = 0; i < 900; i++) {
      const c = b.texture[i % b.texture.length];
      g.circle(a.x + rand() * a.w, a.y + rand() * a.w, a.w * (0.0015 + rand() * 0.003)).fill({
        color: c,
        alpha: 0.6,
      });
    }
    // A few hairline cracks.
    for (let i = 0; i < 5; i++) {
      let x = a.x + rand() * a.w;
      let y = a.y + rand() * a.w;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x = Math.min(a.x + a.w, Math.max(a.x, x + (rand() - 0.5) * a.w * 0.08));
        y = Math.min(a.y + a.w, Math.max(a.y, y + (rand() - 0.3) * a.w * 0.06));
        g.lineTo(x, y);
      }
      g.stroke({ width: 1, color: b.line, alpha: 0.25 });
    }
    // Carved frame inside the board.
    const inset = this.margin * 0.45;
    const fx = this.originX + inset;
    const fy = this.originY + inset;
    const fw = this.size - 2 * inset;
    g.rect(fx + 1.5, fy + 1.5, fw, fw).stroke({
      width: this.size * 0.004,
      color: b.lineAccent,
      alpha: 0.6,
    });
    g.rect(fx, fy, fw, fw).stroke({ width: this.size * 0.004, color: b.line, alpha: 0.8 });
  }

  private paintFlat(g: Graphics, a: { x: number; y: number; w: number; r: number }) {
    const b = this.theme.board;
    const inset = this.margin * 0.5;
    g.roundRect(
      this.originX + inset,
      this.originY + inset,
      this.size - 2 * inset,
      this.size - 2 * inset,
      a.r * 0.7,
    ).fill({ color: b.texture[0] });
  }

  private paintFabric(g: Graphics, a: { x: number; y: number; w: number }) {
    const [black, cream, gold, dark] = this.theme.board.texture;
    const bands = 14;
    const h = a.w / bands;
    for (let band = 0; band < bands; band++) {
      const y = a.y + band * h;
      const n = 14;
      const cw = a.w / n;
      if (band % 2 === 0) {
        // Row of black triangles with cream tips.
        for (let i = 0; i < n; i++) {
          const x = a.x + i * cw;
          g.poly([x, y + h, x + cw / 2, y + h * 0.15, x + cw, y + h]).fill({
            color: black,
            alpha: 0.85,
          });
          g.poly([
            x + cw * 0.35,
            y + h * 0.75,
            x + cw / 2,
            y + h * 0.45,
            x + cw * 0.65,
            y + h * 0.75,
          ]).fill({ color: cream, alpha: 0.9 });
        }
      } else {
        // Row of diamonds: cream with a gold heart.
        g.rect(a.x, y, a.w, h).fill({ color: dark, alpha: 0.55 });
        for (let i = 0; i < n; i++) {
          const cx = a.x + i * cw + cw / 2;
          const cy = y + h / 2;
          g.poly([
            cx,
            cy - h * 0.42,
            cx + cw * 0.38,
            cy,
            cx,
            cy + h * 0.42,
            cx - cw * 0.38,
            cy,
          ]).fill({ color: cream, alpha: 0.85 });
          g.poly([
            cx,
            cy - h * 0.18,
            cx + cw * 0.16,
            cy,
            cx,
            cy + h * 0.18,
            cx - cw * 0.16,
            cy,
          ]).fill({ color: gold });
        }
      }
    }
    // Calm the pattern under the play area so pieces stay easy to see.
    const inset = this.margin * 0.55;
    g.rect(
      this.originX + inset,
      this.originY + inset,
      this.size - 2 * inset,
      this.size - 2 * inset,
    ).fill({ color: dark, alpha: 0.45 });
  }

  private paintSnow(g: Graphics, a: { x: number; y: number; w: number }) {
    const [mist, ridge, white, deep] = this.theme.board.texture;
    // Sky fading towards the top.
    for (let i = 0; i < 10; i++) {
      g.rect(a.x, a.y + (a.w * i) / 20, a.w, a.w / 20 + 1).fill({
        color: mist,
        alpha: 0.5 - i * 0.05,
      });
    }
    // Two mountain ranges along the bottom.
    const base = a.y + a.w;
    const far = [
      0, 0.62, 0.12, 0.5, 0.25, 0.58, 0.38, 0.44, 0.52, 0.6, 0.66, 0.47, 0.8, 0.57, 0.92, 0.5, 1,
      0.6,
    ];
    const near = [
      0, 0.75, 0.15, 0.66, 0.3, 0.78, 0.45, 0.62, 0.6, 0.8, 0.78, 0.68, 0.9, 0.76, 1, 0.7,
    ];
    const poly = (pts: number[]) => {
      const out: number[] = [a.x, base];
      for (let i = 0; i < pts.length; i += 2) out.push(a.x + pts[i] * a.w, a.y + pts[i + 1] * a.w);
      out.push(a.x + a.w, base);
      return out;
    };
    g.poly(poly(far)).fill({ color: ridge, alpha: 0.45 });
    // Snow caps on the far range.
    for (let i = 2; i < far.length - 2; i += 2) {
      if (far[i + 1] < far[i - 1] && far[i + 1] < far[i + 3]) {
        const px = a.x + far[i] * a.w;
        const py = a.y + far[i + 1] * a.w;
        g.poly([
          px,
          py,
          px - a.w * 0.035,
          py + a.w * 0.035,
          px + a.w * 0.035,
          py + a.w * 0.035,
        ]).fill({ color: white, alpha: 0.9 });
      }
    }
    g.poly(poly(near)).fill({ color: deep, alpha: 0.28 });
    // Falling snow.
    const rand = rng(11);
    for (let i = 0; i < 120; i++) {
      g.circle(a.x + rand() * a.w, a.y + rand() * a.w, a.w * (0.002 + rand() * 0.004)).fill({
        color: white,
        alpha: 0.85,
      });
    }
  }

  private paintNight(g: Graphics, a: { x: number; y: number; w: number }) {
    const [haze, star, teal] = this.theme.board.texture;
    const rand = rng(3);
    for (let i = 0; i < 6; i++) {
      const rad = a.w * (0.1 + rand() * 0.12);
      g.circle(
        a.x + rad + rand() * (a.w - 2 * rad),
        a.y + rad + rand() * (a.w - 2 * rad),
        rad,
      ).fill({ color: haze, alpha: 0.25 });
    }
    for (let i = 0; i < 160; i++) {
      const c = i % 9 === 0 ? teal : star;
      g.circle(a.x + rand() * a.w, a.y + rand() * a.w, a.w * (0.0012 + rand() * 0.0025)).fill({
        color: c,
        alpha: 0.25 + rand() * 0.6,
      });
    }
  }

  private drawLines(g: Graphics) {
    const b = this.theme.board;
    const w = Math.max(1.5, this.size * b.lineWidth);
    const path = (dx = 0, dy = 0) => {
      for (const [p, q] of LINES) {
        const a = this.xy(p);
        const c = this.xy(q);
        g.moveTo(a.x + dx, a.y + dy).lineTo(c.x + dx, c.y + dy);
      }
    };
    const pointRadius = this.size * 0.011;

    switch (b.lineStyle) {
      case "groove":
        path(w * 0.45, w * 0.45);
        g.stroke({ width: w, color: b.lineAccent, alpha: 0.7, cap: "round" });
        path();
        g.stroke({ width: w, color: b.line, cap: "round" });
        for (let p = 0; p < POINTS; p++) {
          const { x, y } = this.xy(p);
          // Cut socket with a small brass stud in it.
          g.circle(x, y, pointRadius * 1.9).fill({ color: b.lineAccent, alpha: 0.35 });
          g.circle(x - w * 0.15, y - w * 0.15, pointRadius * 1.7).fill({
            color: b.point,
            alpha: 0.9,
          });
          metalStud(g, x, y, pointRadius * 0.95, this.theme.ui.accent);
        }
        break;
      case "double":
        path();
        g.stroke({ width: w * 2, color: b.lineAccent, cap: "round" });
        path();
        g.stroke({ width: w * 0.9, color: b.line, cap: "round" });
        for (let p = 0; p < POINTS; p++) {
          const { x, y } = this.xy(p);
          g.circle(x, y, pointRadius * 1.6).fill(b.lineAccent);
          g.circle(x, y, pointRadius * 1.05).fill(b.point);
        }
        break;
      case "glow":
        for (const [k, alpha] of [
          [6, 0.06],
          [3.5, 0.12],
          [2, 0.25],
        ] as const) {
          path();
          g.stroke({ width: w * k, color: b.lineAccent, alpha, cap: "round" });
        }
        path();
        g.stroke({ width: w, color: b.line, cap: "round" });
        for (let p = 0; p < POINTS; p++) {
          const { x, y } = this.xy(p);
          g.circle(x, y, pointRadius * 2.4).fill({ color: b.point, alpha: 0.15 });
          g.circle(x, y, pointRadius).fill(b.point);
        }
        break;
      default:
        path();
        g.stroke({ width: w, color: b.line, cap: "round" });
        for (let p = 0; p < POINTS; p++) {
          const { x, y } = this.xy(p);
          g.circle(x, y, pointRadius).fill(b.point);
        }
    }
  }

  // --- highlights ---------------------------------------------------------

  private drawOverlay() {
    const g = this.overlay.clear();
    const h = this.highlights;
    const c = this.theme.highlights;
    const pr = this.pieceRadius;
    const thin = Math.max(2, pr * 0.09);

    if (h.lastMove) {
      if (h.lastMove.from !== undefined) {
        const a = this.xy(h.lastMove.from);
        g.circle(a.x, a.y, pr * 0.3).fill({ color: c.lastMove, alpha: 0.45 });
      }
      const t = this.xy(h.lastMove.to);
      g.circle(t.x, t.y, pr * 1.25).fill({ color: c.lastMove, alpha: 0.18 });
    }
    for (const p of h.placeHints) {
      const { x, y } = this.xy(p);
      g.circle(x, y, pr * 0.3).fill({ color: c.placeHint, alpha: 0.35 });
    }
    for (const p of h.selectable) {
      if (p === h.selected) continue;
      const { x, y } = this.xy(p);
      g.circle(x, y, pr * 1.13).stroke({ width: thin, color: c.selectable, alpha: 0.8 });
    }
    if (h.selected !== null) {
      const { x, y } = this.xy(h.selected);
      g.circle(x, y, pr * 1.25).fill({ color: c.selected, alpha: 0.3 });
      g.circle(x, y, pr * 1.2).stroke({ width: thin * 1.5, color: c.selected });
    }
    for (const p of h.targets) {
      const { x, y } = this.xy(p);
      g.circle(x, y, pr * 0.55).fill({ color: c.move, alpha: 0.25 });
      g.circle(x, y, pr * 0.32).fill({ color: c.move, alpha: 0.9 });
    }
    for (const p of h.captureTargets) {
      const { x, y } = this.xy(p);
      g.circle(x, y, pr * 0.78).stroke({ width: thin, color: c.capture, alpha: 0.8 });
      g.circle(x, y, pr * 0.4).fill({ color: c.capture, alpha: 0.9 });
    }
    for (const p of h.trapped) {
      const { x, y } = this.xy(p);
      g.circle(x, y, pr * 1.18).stroke({ width: thin, color: c.capture, alpha: 0.7 });
    }
  }

  // --- pieces -------------------------------------------------------------

  private makePiece(kind: "T" | "G"): Container {
    const style: PieceStyle =
      kind === "T" ? this.theme.games.baghchal.tiger : this.theme.games.baghchal.goat;
    const piece = new Container();
    const g = new Graphics();
    const r = this.pieceRadius;
    const frames = kind === "T" ? this.art.tiger : this.art.goat;
    if (frames) {
      // A picture piece on its round base: shadow, then the figure standing on
      // the point. It holds its resting pose; moves play the walk frames.
      g.ellipse(0, r * 0.55, r * 0.95, r * 0.36).fill({ color: 0x000000, alpha: 0.32 });
      piece.addChild(g);
      const actor = new ArtActor(frames, {
        height: r * 2.3,
        fps: 8,
        bob: 0.03,
        rest: 0,
        cycle: kind === "T" ? [1, 2] : [1, 2, 3],
      });
      actor.moving = false;
      actor.y = r * 0.75;
      actor.label = "actor";
      piece.addChild(actor);
      return piece;
    }
    drawToken(g, r, style, this.theme.pieces);
    drawEmblem(g, kind === "T" ? "tiger" : "goat", r, style, this.theme.pieces);
    if (this.theme.pieces.finish === "carved") gloss(g, r, 0.22);
    piece.addChild(g);
    return piece;
  }

  private drawPieces(animate: BoardHighlights["lastMove"]) {
    for (const child of this.pieces.removeChildren()) child.destroy({ children: true });
    this.pieceList.forEach((kind, p) => {
      if (!kind) return;
      const piece = this.makePiece(kind);
      const { x, y } = this.xy(p);
      piece.position.set(x, y);
      this.pieces.addChild(piece);

      if (animate && animate.to === p) {
        if (animate.from === undefined) this.animatePlace(piece);
        else {
          // A capture is a leap: the tiger holds its leaping pose over the goat.
          if (animate.over !== undefined)
            (piece.getChildByLabel("actor") as ArtActor | null)?.hold(3);
          this.animateSlide(piece, this.xy(animate.from), { x, y });
        }
      }
    });
    if (animate?.over !== undefined) this.animateCapture(animate.over);
  }

  /** Run step(t) for t from 0 to 1. Stops early if the target is destroyed. */
  private tween(target: Container, duration: number, step: (t: number) => void) {
    const start = performance.now();
    const tick = () => {
      if (target.destroyed) {
        this.app.ticker.remove(tick);
        return;
      }
      const t = Math.min(1, (performance.now() - start) / duration);
      step(t);
      if (t >= 1) this.app.ticker.remove(tick);
    };
    this.app.ticker.add(tick);
    step(0);
  }

  private animatePlace(piece: Container) {
    this.tween(piece, 220, (t) => {
      const e = 1 - (1 - t) ** 3;
      piece.scale.set(1.35 - 0.35 * e);
      piece.alpha = e;
    });
  }

  private animateSlide(
    piece: Container,
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) {
    const actor = piece.getChildByLabel("actor") as ArtActor | null;
    if (actor) {
      // A picture piece walks: frames play over a slower slide, facing the way it goes.
      actor.moving = true;
      actor.restart();
      if (to.x < from.x) actor.scale.x = -1;
      this.tween(piece, 420, (t) => {
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        piece.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
        if (t >= 1) {
          actor.moving = false;
          actor.release();
          actor.scale.x = 1;
        }
      });
      return;
    }
    this.tween(piece, 200, (t) => {
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      piece.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
      piece.scale.set(1 + Math.sin(Math.PI * t) * 0.12);
    });
  }

  private animateCapture(point: number) {
    const ghost = this.makePiece("G");
    const { x, y } = this.xy(point);
    ghost.position.set(x, y);
    this.effects.addChild(ghost);
    this.tween(ghost, 380, (t) => {
      ghost.alpha = 1 - t;
      ghost.scale.set(1 - 0.5 * t);
      ghost.rotation = t * 0.6;
      if (t >= 1) {
        this.effects.removeChild(ghost);
        ghost.destroy({ children: true });
      }
    });
  }
}
