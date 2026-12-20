/**
 * PixiJS drawing of the Mokshapat board: painted squares, wooden ladders,
 * banded snakes, a lotus on the last square, and the players' tokens hopping
 * square by square. It knows the board layout but no rules: the React
 * component tells it where tokens are and which move to play out. Every
 * colour comes from the theme (via look.ts).
 */

import {
  type Board,
  cellOf,
  type Jump,
  LAST,
  type Move,
  SIZE,
  type Timing,
} from "@khelghar/mokshapat";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Text, type Texture } from "pixi.js";
import { carvedBand, lightAndVignette, luma, softShadow, woodGrain } from "@/lib/art";
import { artSprite, stretchBetween } from "@/lib/art/actor";
import { loadArtSet } from "@/lib/art/images";
import { type MpLook, mix, mpLook } from "./look";

interface Pt {
  x: number;
  y: number;
}

interface Anim {
  player: number;
  start: number;
  stepMs: number;
  jumpMs: number;
  from: number;
  path: number[];
  jump: Jump | null;
  stepped: number;
  jumped: boolean;
}

export interface ViewCallbacks {
  onStep?: (square: number) => void;
  onJump?: (kind: Jump["kind"]) => void;
  onDone?: () => void;
}

const ART_NAMES = [
  "ladder-s",
  "ladder-m",
  "ladder-l",
  "snake-s",
  "snake-m",
  "snake-l",
  "pawn-red",
  "pawn-blue",
  "pawn-green",
  "pawn-yellow",
] as const;
/** Hues of the pawn pictures, to match each player's colour to the nearest. */
const PAWN_HUES: [(typeof ART_NAMES)[number], number][] = [
  ["pawn-red", 5],
  ["pawn-yellow", 48],
  ["pawn-green", 120],
  ["pawn-blue", 215],
];

function hueOf(c: number) {
  const r = ((c >> 16) & 255) / 255,
    g = ((c >> 8) & 255) / 255,
    b = (c & 255) / 255;
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn;
  if (d < 1e-6) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export class BoardView {
  private app = new Application();
  private frame = new Graphics();
  private cells = new Graphics();
  private ladders = new Graphics();
  private snakes = new Graphics();
  /** Ladder and snake pictures (lib/art/images.ts), when the atlas has them. */
  private ladderArt = new Container();
  private snakeArt = new Container();
  private art: Record<(typeof ART_NAMES)[number], Texture | null> | null = null;
  private labels = new Container();
  private tokenLayer = new Container();
  private tokens: Container[] = [];
  private ring = new Graphics();
  private look: MpLook;
  private board: Board | null = null;
  private positions: number[] = [];
  private turn: number | null = null;
  private anim: Anim | null = null;
  private moveKey = -1;
  private callbacks: ViewCallbacks = {};
  private ready = false;
  private destroyed = false;
  private ox = 0;
  private oy = 0;
  private cell = 40;

  constructor(private theme: Theme) {
    this.look = mpLook(theme);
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
      this.ladders,
      this.ladderArt,
      this.snakes,
      this.snakeArt,
      this.labels,
      this.ring,
      this.tokenLayer,
    );
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add(this.tick);
    this.ready = true;
    this.layout();
    void loadArtSet("mokshapat", ART_NAMES).then((set) => {
      if (this.destroyed || !Object.values(set).some(Boolean)) return;
      this.art = set;
      this.layout();
    });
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
    this.look = mpLook(theme);
    this.layout();
  }

  setBoard(board: Board) {
    if (this.board?.id === board.id) return;
    this.board = board;
    this.layout();
  }

  /**
   * Where every token is now. When `move` is new (a higher key), the moving
   * token plays it out from move.from, after `timing.die` for the die.
   */
  sync(
    positions: number[],
    turn: number | null,
    moveKey: number,
    move: Move | null,
    timing: Timing,
    animate: boolean,
  ) {
    const tokensChanged = positions.length !== this.tokens.length;
    this.positions = positions;
    this.turn = turn;
    if (tokensChanged) this.buildTokens();
    if (moveKey !== this.moveKey) {
      this.moveKey = moveKey;
      if (move && animate && (move.path.length > 0 || move.jump)) {
        this.anim = {
          player: move.player,
          start: performance.now() + timing.die,
          stepMs: timing.step,
          jumpMs: timing.jump,
          from: move.from,
          path: move.path,
          jump: move.jump,
          stepped: 0,
          jumped: false,
        };
      } else {
        this.anim = null;
      }
    }
    this.placeTokens();
  }

  // ---- layout -----------------------------------------------------------

  private layout() {
    if (!this.ready || !this.board) return;
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    const S = Math.min(W, H);
    const margin = Math.max(6, S * 0.025);
    this.cell = (S - margin * 2) / SIZE;
    this.ox = (W - S) / 2 + margin;
    this.oy = (H - S) / 2 + margin;
    this.drawFrame(S, margin);
    this.drawCells();
    this.drawLadders();
    this.drawSnakes();
    this.drawLabels();
    this.buildTokens();
    this.placeTokens();
  }

  /** Centre of a square, in pixels. Square 0 (not started) waits on square 1, a little higher. */
  private center(square: number): Pt {
    const c = this.cell;
    if (square <= 0) return { x: this.ox + 0.5 * c, y: this.oy + (SIZE - 0.62) * c };
    const { row, col } = cellOf(square);
    return { x: this.ox + (col + 0.5) * c, y: this.oy + (SIZE - 1 - row + 0.5) * c };
  }

  private drawFrame(S: number, margin: number) {
    const L = this.look;
    const g = this.frame.clear();
    const x = this.ox - margin;
    const y = this.oy - margin;
    softShadow(g, { x, y, w: S, h: S }, margin * 1.2, {
      color: L.shadow,
      alpha: 0.45,
      spread: S * 0.03,
    });
    g.roundRect(x, y + Math.max(2, margin * 0.15), S, S, margin * 1.2).fill(L.frameShadow);
    g.roundRect(x, y, S, S, margin * 1.2).fill(L.frame);
    woodGrain(g, { x, y, w: S, h: S }, L.frame, { seed: 12, lines: 22, alpha: 0.16 });
    if (margin > 10) {
      carvedBand(
        g,
        { x: x + margin * 0.12, y: y + margin * 0.12, w: S - margin * 0.24, h: S - margin * 0.24 },
        margin * 0.7,
        mix(L.frame, L.frameShadow, 0.55),
        "petals",
        { alpha: 0.5 },
      );
    }
    g.roundRect(x + 1, y + 1, S - 2, S - 2, margin * 1.2).stroke({
      width: Math.max(1, margin * 0.1),
      color: 0xffffff,
      alpha: 0.15,
    });
    g.roundRect(
      x + margin * 0.35,
      y + margin * 0.35,
      S - margin * 0.7,
      S - margin * 0.7,
      margin,
    ).stroke({
      width: Math.max(1, margin * 0.18),
      color: mix(L.frame, L.frameShadow, 0.6),
      alpha: 0.8,
    });
  }

  private drawCells() {
    const L = this.look;
    const g = this.cells.clear();
    const c = this.cell;
    const board = this.board!;
    const virtue = new Set(board.jumps.filter((j) => j.kind === "ladder").map((j) => j.from));
    const vice = new Set(board.jumps.filter((j) => j.kind === "snake").map((j) => j.from));
    const labelled = board.id === "mokshapat";
    for (let s = 1; s <= LAST; s++) {
      const { row, col } = cellOf(s);
      const x = this.ox + col * c;
      const y = this.oy + (SIZE - 1 - row) * c;
      let color = (row + col) % 2 === 0 ? L.cellA : L.cellB;
      if (s === LAST) color = L.goalCell;
      else if (labelled && virtue.has(s)) color = L.virtueCell;
      else if (labelled && vice.has(s)) color = L.viceCell;
      g.rect(x, y, c, c).fill(color);
      // A faint painted wash so the cells don't look flat.
      g.rect(x + c * 0.06, y + c * 0.06, c * 0.88, c * 0.88).stroke({
        width: 1,
        color: mix(color, 0xffffff, 0.25),
        alpha: 0.35,
      });
    }
    for (let i = 0; i <= SIZE; i++) {
      g.moveTo(this.ox + i * c, this.oy).lineTo(this.ox + i * c, this.oy + SIZE * c);
      g.moveTo(this.ox, this.oy + i * c).lineTo(this.ox + SIZE * c, this.oy + i * c);
    }
    g.stroke({ width: Math.max(1, c * 0.025), color: L.cellLine, alpha: 0.7 });
    // Lamp light on the painted cloth, darker towards the edges.
    lightAndVignette(g, { x: this.ox, y: this.oy, w: SIZE * c, h: SIZE * c }, 0, {
      light: 0.08,
      shade: luma(L.cellA) > 0.7 ? 0.1 : 0.22,
    });

    // The lotus on the last square.
    const p = this.center(LAST);
    const petals = 8;
    const r = c * 0.22;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      const pts: number[] = [];
      for (let k = 0; k <= 16; k++) {
        const u = (k / 16) * Math.PI * 2;
        // A petal: an ellipse pushed out from the centre, then turned by `a`.
        const ex = r * 0.55 + Math.cos(u) * r * 0.5;
        const ey = Math.sin(u) * r * 0.24;
        pts.push(
          p.x + ex * Math.cos(a) - ey * Math.sin(a),
          p.y - c * 0.06 + ex * Math.sin(a) + ey * Math.cos(a),
        );
      }
      g.poly(pts).fill({ color: i % 2 ? mix(L.lotus, 0xffffff, 0.25) : L.lotus, alpha: 0.9 });
    }
    g.circle(p.x, p.y - c * 0.06, r * 0.32).fill(L.lotusCenter);
  }

  /** The ladder or snake picture for a jump of this length, if there is one. */
  private jumpPicture(kind: Jump["kind"], len: number): Texture | null {
    if (!this.art) return null;
    const size = len < this.cell * 2.6 ? "s" : len < this.cell * 4.6 ? "m" : "l";
    return this.art[`${kind}-${size}`] ?? null;
  }

  private drawLadders() {
    const L = this.look;
    const g = this.ladders.clear();
    const c = this.cell;
    for (const k of this.ladderArt.removeChildren()) k.destroy({ children: true });
    for (const j of this.board!.jumps) {
      if (j.kind !== "ladder") continue;
      const pa = this.center(j.from);
      const pb = this.center(j.to);
      const pic = this.jumpPicture("ladder", Math.hypot(pb.x - pa.x, pb.y - pa.y));
      if (pic) {
        // Ladder picture from its foot to its top, with a soft shadow under it.
        const shadow = stretchBetween(
          pic,
          { x: pa.x + 3, y: pa.y + 4 },
          { x: pb.x + 3, y: pb.y + 4 },
          { maxWidth: c * 1.2, overhang: c * 0.18 },
        );
        shadow.tint = 0x000000;
        shadow.alpha = 0.25;
        this.ladderArt.addChild(
          shadow,
          stretchBetween(pic, pa, pb, { maxWidth: c * 1.2, overhang: c * 0.18 }),
        );
        continue;
      }
      const a = this.center(j.from);
      const b = this.center(j.to);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const nx = -dy / len;
      const ny = dx / len;
      const half = c * 0.16;
      const rail = Math.max(2, c * 0.07);
      // Shadow first.
      for (const side of [-1, 1]) {
        g.moveTo(a.x + nx * half * side + 2, a.y + ny * half * side + 3).lineTo(
          b.x + nx * half * side + 2,
          b.y + ny * half * side + 3,
        );
      }
      g.stroke({ width: rail, color: L.shadow, alpha: 0.3, cap: "round" });
      const rungs = Math.max(2, Math.floor(len / (c * 0.38)));
      for (let i = 1; i < rungs; i++) {
        const t = i / rungs;
        const x = a.x + dx * t;
        const y = a.y + dy * t;
        g.moveTo(x - nx * half, y - ny * half).lineTo(x + nx * half, y + ny * half);
      }
      g.stroke({ width: rail * 0.7, color: L.ladderDark, cap: "round" });
      for (const side of [-1, 1]) {
        g.moveTo(a.x + nx * half * side, a.y + ny * half * side).lineTo(
          b.x + nx * half * side,
          b.y + ny * half * side,
        );
      }
      g.stroke({ width: rail, color: L.ladderWood, cap: "round" });
      for (const side of [-1, 1]) {
        g.moveTo(
          a.x + nx * (half * side - rail * 0.2),
          a.y + ny * (half * side - rail * 0.2),
        ).lineTo(b.x + nx * (half * side - rail * 0.2), b.y + ny * (half * side - rail * 0.2));
      }
      g.stroke({
        width: rail * 0.3,
        color: mix(L.ladderWood, 0xffffff, 0.35),
        alpha: 0.6,
        cap: "round",
      });
    }
  }

  /** Points along a snake's body, head first. */
  private snakePath(j: Jump, n = 48): Pt[] {
    const a = this.center(j.from);
    const b = this.center(j.to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;
    const waves = Math.max(1.5, Math.round(len / (this.cell * 1.7)) + 0.5);
    const amp = this.cell * 0.32;
    const pts: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      // Fade the wave in and out so head and tail sit on their squares.
      const env = Math.sin(Math.PI * t);
      const w = Math.sin(t * Math.PI * waves) * amp * env;
      pts.push({ x: a.x + dx * t + nx * w, y: a.y + dy * t + ny * w });
    }
    return pts;
  }

  private drawSnakes() {
    const L = this.look;
    const g = this.snakes.clear();
    const c = this.cell;
    for (const k of this.snakeArt.removeChildren()) k.destroy({ children: true });
    for (const j of this.board!.jumps) {
      if (j.kind !== "snake") continue;
      const head = this.center(j.from);
      const tail = this.center(j.to);
      const pic = this.jumpPicture("snake", Math.hypot(head.x - tail.x, head.y - tail.y));
      if (pic) {
        // Snake picture: tail on its lower square, head on the square that bites.
        const shadow = stretchBetween(
          pic,
          { x: tail.x + 3, y: tail.y + 4 },
          { x: head.x + 3, y: head.y + 4 },
          { maxWidth: c * 2.2, overhang: c * 0.15 },
        );
        shadow.tint = 0x000000;
        shadow.alpha = 0.22;
        this.snakeArt.addChild(
          shadow,
          stretchBetween(pic, tail, head, { maxWidth: c * 2.2, overhang: c * 0.15 }),
        );
        continue;
      }
      const pts = this.snakePath(j);
      const radius = (t: number) => c * (0.15 - 0.11 * t);
      // Shadow, outline, body, then bands.
      pts.forEach((p, i) => g.circle(p.x + 2, p.y + 3, radius(i / (pts.length - 1)) + 1));
      g.fill({ color: L.shadow, alpha: 0.25 });
      pts.forEach((p, i) =>
        g.circle(p.x, p.y, radius(i / (pts.length - 1)) + Math.max(1, c * 0.025)),
      );
      g.fill(mix(L.snakeBody, 0x000000, 0.45));
      pts.forEach((p, i) => g.circle(p.x, p.y, radius(i / (pts.length - 1))));
      g.fill(L.snakeBody);
      pts.forEach((p, i) => {
        if (i % 6 === 3) g.circle(p.x, p.y, radius(i / (pts.length - 1)) * 0.75);
      });
      g.fill(L.snakeBand);
      pts.forEach((p, i) => {
        if (i % 6 === 3) g.circle(p.x, p.y, radius(i / (pts.length - 1)) * 0.3);
      });
      g.fill(L.snakeBody);
      // Head.
      const h = pts[0];
      const next = pts[2];
      const ang = Math.atan2(h.y - next.y, h.x - next.x);
      const hr = c * 0.2;
      const cx = h.x + Math.cos(ang) * hr * 0.2;
      const cy = h.y + Math.sin(ang) * hr * 0.2;
      g.circle(cx, cy, hr + Math.max(1, c * 0.025)).fill(mix(L.snakeBody, 0x000000, 0.45));
      g.circle(cx, cy, hr).fill(L.snakeBody);
      // Tongue.
      const tx = cx + Math.cos(ang) * hr * 1.05;
      const ty = cy + Math.sin(ang) * hr * 1.05;
      const fork = (s: number) => ({
        x: tx + Math.cos(ang + s * 0.5) * hr * 0.45,
        y: ty + Math.sin(ang + s * 0.5) * hr * 0.45,
      });
      const f1 = fork(1);
      const f2 = fork(-1);
      g.moveTo(cx + Math.cos(ang) * hr * 0.8, cy + Math.sin(ang) * hr * 0.8)
        .lineTo(tx, ty)
        .lineTo(f1.x, f1.y);
      g.moveTo(tx, ty).lineTo(f2.x, f2.y);
      g.stroke({
        width: Math.max(1, c * 0.025),
        color: mix(L.viceCell, 0xb0262a, 0.7),
        cap: "round",
      });
      // Eyes.
      for (const side of [-1, 1]) {
        const ex = cx + Math.cos(ang + side * 0.75) * hr * 0.55;
        const ey = cy + Math.sin(ang + side * 0.75) * hr * 0.55;
        g.circle(ex, ey, hr * 0.24).fill(L.snakeBelly);
        g.circle(ex + Math.cos(ang) * hr * 0.06, ey + Math.sin(ang) * hr * 0.06, hr * 0.12).fill(
          0x161616,
        );
      }
    }
  }

  private drawLabels() {
    for (const child of this.labels.removeChildren()) child.destroy();
    const L = this.look;
    const c = this.cell;
    const board = this.board!;
    const fontFamily = this.theme.fonts.body;
    const pill = new Graphics();
    this.labels.addChild(pill);
    for (let s = 1; s <= LAST; s++) {
      const { row, col } = cellOf(s);
      const x = this.ox + col * c;
      const y = this.oy + (SIZE - 1 - row) * c;
      const num = new Text({
        text: String(s),
        style: { fontFamily, fontSize: Math.max(8, c * 0.19), fill: L.number, fontWeight: "600" },
      });
      num.position.set(x + c * 0.07, y + c * 0.04);
      this.labels.addChild(num);
    }
    const words: { square: number; text: string; color: number }[] = [];
    if (board.id === "mokshapat") {
      for (const j of board.jumps) {
        if (!j.quality) continue;
        words.push({
          square: j.from,
          text: j.quality.en,
          color: j.kind === "ladder" ? L.virtueCell : L.viceCell,
        });
      }
    }
    words.push({ square: LAST, text: board.goal.en, color: L.goalCell });
    words.push({ square: 1, text: "Start", color: L.cellA });
    const fontSize = Math.max(7, c * 0.15);
    for (const w of words) {
      const p = this.center(w.square);
      const label = new Text({
        text: w.text,
        style: {
          fontFamily,
          fontSize,
          fill: L.text,
          fontWeight: "700",
          align: "center",
          wordWrap: true,
          wordWrapWidth: c * 0.94,
          breakWords: false,
          lineHeight: fontSize * 1.05,
        },
      });
      label.anchor.set(0.5, 1);
      // Long words on small boards: shrink to fit the square rather than split the word.
      if (label.width > c * 0.94) label.scale.set((c * 0.94) / label.width);
      label.position.set(p.x, p.y + c * 0.47);
      const bw = Math.min(c * 0.98, label.width + c * 0.08);
      pill
        .roundRect(
          p.x - bw / 2,
          p.y + c * 0.47 - label.height - c * 0.02,
          bw,
          label.height + c * 0.03,
          c * 0.06,
        )
        .fill({ color: w.color, alpha: 0.85 });
      this.labels.addChild(label);
    }
  }

  // ---- tokens -----------------------------------------------------------

  private buildTokens() {
    if (!this.ready) return;
    for (const t of this.tokenLayer.removeChildren()) t.destroy();
    this.tokens = [];
    const L = this.look;
    const r = this.cell * 0.2;
    const usedPawns = new Set<string>();
    this.positions.forEach((_, i) => {
      const color = L.tokens[i % L.tokens.length];
      // A pawn picture in the nearest colour, when the atlas has one free.
      if (this.art) {
        const h = hueOf(color);
        const pick = PAWN_HUES.filter(([n]) => !usedPawns.has(n) && this.art?.[n])
          .map(([n, ph]) => ({ n, d: Math.min(Math.abs(h - ph), 360 - Math.abs(h - ph)) }))
          .sort((a, b) => a.d - b.d)[0];
        const tex = pick ? this.art[pick.n] : null;
        if (pick && tex) {
          usedPawns.add(pick.n);
          const box = new Container();
          box.addChild(
            new Graphics()
              .ellipse(1.5, r * 0.85, r * 0.95, r * 0.4)
              .fill({ color: L.shadow, alpha: 0.4 }),
          );
          const sp = artSprite(tex, r * 3);
          sp.y = r * 0.95;
          box.addChild(sp);
          this.tokens.push(box);
          this.tokenLayer.addChild(box);
          return;
        }
      }
      const g = new Graphics();
      g.ellipse(1.5, r * 0.85, r * 0.95, r * 0.4).fill({ color: L.shadow, alpha: 0.4 });
      g.circle(0, 0, r + Math.max(1.5, r * 0.14)).fill(L.tokenRim);
      g.circle(0, 0, r).fill(color);
      g.circle(0, 0, r * 0.62).fill(mix(color, 0xffffff, 0.22));
      g.circle(-r * 0.3, -r * 0.32, r * 0.22).fill({ color: 0xffffff, alpha: 0.45 });
      this.tokens.push(g);
      this.tokenLayer.addChild(g);
    });
  }

  /** A token's resting spot: shared squares spread their tokens out. */
  private restSpot(i: number): Pt {
    const pos = this.anim?.player === i ? this.animPos(i) : null;
    if (pos) return pos;
    const square = this.positions[i];
    const together = this.positions
      .map((p, k) => ({ p, k }))
      .filter((o) => o.p === square && this.anim?.player !== o.k);
    const idx = together.findIndex((o) => o.k === i);
    const base = this.center(square);
    if (together.length <= 1) return base;
    const d = this.cell * 0.17;
    const offsets = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    const [ox, oy] = offsets[idx % 4];
    return { x: base.x + ox * d, y: base.y + oy * d };
  }

  private animPos(i: number): Pt | null {
    const a = this.anim;
    if (!a || a.player !== i) return null;
    const now = performance.now();
    const t = now - a.start;
    if (t < 0) return this.center(a.from);
    const walkMs = a.path.length * a.stepMs;
    if (t < walkMs) {
      const k = Math.floor(t / a.stepMs);
      const f = (t - k * a.stepMs) / a.stepMs;
      const from = this.center(k === 0 ? a.from : a.path[k - 1]);
      const to = this.center(a.path[k]);
      const hop = Math.sin(Math.PI * f) * this.cell * 0.22;
      return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f - hop };
    }
    const landed = a.path.length ? a.path[a.path.length - 1] : a.from;
    if (!a.jump) return this.center(landed);
    const jt = Math.min(1, (t - walkMs) / a.jumpMs);
    const e = easeInOut(jt);
    if (a.jump.kind === "ladder") {
      const p = this.center(a.jump.from);
      const q = this.center(a.jump.to);
      return { x: p.x + (q.x - p.x) * e, y: p.y + (q.y - p.y) * e };
    }
    const pts = this.snakePath(a.jump);
    const at = e * (pts.length - 1);
    const k = Math.min(pts.length - 2, Math.floor(at));
    const f = at - k;
    return {
      x: pts[k].x + (pts[k + 1].x - pts[k].x) * f,
      y: pts[k].y + (pts[k + 1].y - pts[k].y) * f,
    };
  }

  private placeTokens() {
    if (!this.ready || !this.board) return;
    this.tokens.forEach((g, i) => {
      const p = this.restSpot(i);
      g.position.set(p.x, p.y);
      const off = this.positions[i] === 0 && this.anim?.player !== i;
      g.alpha = off ? 0.75 : 1;
      g.scale.set(off ? 0.75 : 1);
    });
    // The moving or current token draws on top.
    const top = this.anim?.player ?? this.turn;
    if (top !== null && this.tokens[top]) this.tokenLayer.addChild(this.tokens[top]);
  }

  private tick = () => {
    const a = this.anim;
    if (a) {
      const t = performance.now() - a.start;
      const walkMs = a.path.length * a.stepMs;
      while (t >= 0 && a.stepped < a.path.length && t >= a.stepped * a.stepMs) {
        this.callbacks.onStep?.(a.path[a.stepped]);
        a.stepped++;
      }
      if (a.jump && !a.jumped && t >= walkMs) {
        a.jumped = true;
        this.callbacks.onJump?.(a.jump.kind);
      }
      if (t >= walkMs + (a.jump ? a.jumpMs : 0) + 30) {
        this.anim = null;
        this.callbacks.onDone?.();
      }
    }
    this.placeTokens();
    // Pulse a ring under whoever's turn it is.
    const r = this.ring.clear();
    if (this.turn !== null && !this.anim && this.tokens[this.turn]) {
      const p = this.tokens[this.turn].position;
      const pulse = (Math.sin(performance.now() / 260) + 1) / 2;
      r.circle(p.x, p.y, this.cell * (0.27 + pulse * 0.06)).stroke({
        width: Math.max(2, this.cell * 0.05),
        color: this.look.turnRing,
        alpha: 0.5 + pulse * 0.4,
      });
    }
  };
}
