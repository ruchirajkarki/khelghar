/**
 * PixiJS drawing for the six Langur Burja dice on their mat, with the big
 * tumbling roll. It knows nothing about bets or rules: the React component
 * tells it what to show. Every color comes from the theme (via look.ts).
 */
import { Application, Container, Graphics, GraphicsContext } from "pixi.js";
import { DICE_COUNT, FACES, type Face } from "@khelghar/langur-burja";
import type { Theme } from "@khelghar/themes";
import { faceSvg } from "./faces";
import { css, lbLook, mix, type LbLook } from "./look";

interface Die {
  root: Container;
  shadow: Graphics;
  glow: Graphics;
  body: Graphics;
  icon: Graphics;
  face: Face | null;
}

interface RollAnim {
  start: number;
  faces: Face[];
  /** Per die: when it lands (ms after start), where it starts, how it spins. */
  land: number[];
  fromX: number[];
  fromY: number[];
  spin: number[];
  settle: number[];
  landed: boolean[];
  lastSwap: number[];
  onLand: (i: number) => void;
  onDone: () => void;
}

const ROLL_MS = 1500;

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const easeOutBack = (t: number) => {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export class DiceView {
  private app = new Application();
  private mat = new Graphics();
  private diceLayer = new Container();
  private dice: Die[] = [];
  private look: LbLook;
  private icons = new Map<Face, GraphicsContext>();
  private width = 0;
  private height = 0;
  private dieSize = 60;
  private slots: { x: number; y: number }[] = [];
  /** Each die's resting tilt (kept from the last roll so nothing jumps). */
  private restAngles: number[] = Array.from({ length: DICE_COUNT }, ((r) => () => (r() - 0.5) * 0.2)(seeded(11)));
  private anim: RollAnim | null = null;
  private hits = new Set<Face>();
  private dim = false;
  private ready = false;
  private destroyed = false;

  constructor(private theme: Theme) {
    this.look = lbLook(theme);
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
    this.app.stage.addChild(this.mat, this.diceLayer);
    this.buildIcons();
    for (let i = 0; i < DICE_COUNT; i++) {
      const root = new Container();
      const die: Die = {
        root,
        shadow: new Graphics(),
        glow: new Graphics(),
        body: new Graphics(),
        icon: new Graphics(),
        face: null,
      };
      root.addChild(die.shadow, die.glow, die.body, die.icon);
      this.diceLayer.addChild(root);
      this.dice.push(die);
    }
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
    for (const ctx of this.icons.values()) ctx.destroy();
    this.icons.clear();
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = lbLook(theme);
    if (!this.ready) return;
    this.buildIcons();
    this.layout();
  }

  /** Show dice at rest. `faces` null shows blank dice (no roll yet). */
  show(faces: (Face | null)[] | null, opts: { hits?: Iterable<Face>; dim?: boolean } = {}) {
    if (!this.ready || this.anim) return;
    this.hits = new Set(opts.hits ?? []);
    this.dim = !!opts.dim;
    this.dice.forEach((d, i) => this.setFace(d, faces?.[i] ?? null));
    this.placeAtRest();
  }

  /** The big roll: dice tumble in and land on `faces`. */
  roll(faces: Face[], onLand: (i: number) => void, onDone: () => void) {
    if (!this.ready) {
      onDone();
      return;
    }
    const r = Math.random;
    this.hits = new Set();
    this.dim = false;
    this.anim = {
      start: performance.now(),
      faces,
      land: faces.map((_, i) => ROLL_MS * (0.62 + 0.38 * (i / (DICE_COUNT - 1))) + r() * 120),
      fromX: faces.map(() => (r() - 0.5) * this.width * 0.9),
      fromY: faces.map(() => -this.height * (0.55 + r() * 0.4)),
      spin: faces.map(() => (r() < 0.5 ? -1 : 1) * (6 + r() * 8)),
      settle: faces.map(() => (r() - 0.5) * 0.22),
      landed: faces.map(() => false),
      lastSwap: faces.map(() => 0),
      onLand,
      onDone,
    };
  }

  get rolling() {
    return this.anim !== null;
  }

  // ---- drawing --------------------------------------------------------

  private buildIcons() {
    for (const ctx of this.icons.values()) ctx.destroy();
    this.icons.clear();
    for (const face of FACES) {
      this.icons.set(face, new GraphicsContext().svg(faceSvg(face, css(this.look.faceColor[face]))));
    }
    for (const d of this.dice) this.setFace(d, d.face, true);
  }

  private setFace(d: Die, face: Face | null, force = false) {
    if (d.face === face && !force) return;
    d.face = face;
    const ctx = face ? this.icons.get(face) : undefined;
    d.icon.visible = !!ctx;
    if (ctx) d.icon.context = ctx;
  }

  private layout() {
    if (!this.ready) return;
    const { width, height } = this.app.screen;
    this.width = width;
    this.height = height;
    this.drawMat();

    // Six in a row when wide, two rows of three otherwise.
    const pad = Math.min(width, height) * 0.1;
    const innerW = width - pad * 2;
    const innerH = height - pad * 2;
    const wide = innerW / innerH > 3.2;
    const cols = wide ? 6 : 3;
    const rows = wide ? 1 : 2;
    const cell = Math.min(innerW / cols, innerH / rows);
    this.dieSize = cell * 0.72;
    const gridW = cell * cols;
    const gridH = cell * rows;
    const x0 = (width - gridW) / 2 + cell / 2;
    const y0 = (height - gridH) / 2 + cell / 2;
    const jitter = seeded(7);
    this.slots = Array.from({ length: DICE_COUNT }, (_, i) => ({
      x: x0 + (i % cols) * cell + (jitter() - 0.5) * cell * 0.12,
      y: y0 + Math.floor(i / cols) * cell + (jitter() - 0.5) * cell * 0.12,
    }));
    for (const d of this.dice) this.drawDie(d);
    if (!this.anim) this.placeAtRest();
  }

  private drawMat() {
    const { mat, look } = this;
    const w = this.width;
    const h = this.height;
    const r = Math.min(w, h) * 0.06;
    mat.clear();
    mat.roundRect(0, 4, w, h - 4, r).fill(look.rimShadow);
    mat.roundRect(0, 0, w, h - 4, r).fill(look.rim);
    const inset = Math.max(6, Math.min(w, h) * 0.035);
    mat.roundRect(inset, inset, w - inset * 2, h - 4 - inset * 2, r * 0.7).fill(look.mat);
    // A soft speckle, the same on every redraw.
    const rand = seeded(42);
    const n = Math.round((w * h) / 900);
    for (let i = 0; i < n; i++) {
      const c = look.matTexture[i % Math.max(1, look.matTexture.length)] ?? look.mat;
      mat
        .circle(inset * 1.5 + rand() * (w - inset * 3), inset * 1.5 + rand() * (h - inset * 3), 0.6 + rand() * 1.6)
        .fill({ color: c, alpha: 0.5 });
    }
    // A thin double border, like the edge of a cloth mat.
    mat
      .roundRect(inset * 1.8, inset * 1.8, w - inset * 3.6, h - 4 - inset * 3.6, r * 0.5)
      .stroke({ color: mix(look.mat, look.rimShadow, 0.5), width: 1.5, alpha: 0.7 });
  }

  private drawDie(d: Die) {
    const s = this.dieSize;
    const { look } = this;
    const r = s * 0.2;
    d.shadow.clear();
    d.shadow.roundRect(-s / 2 + s * 0.06, -s / 2 + s * 0.12, s, s, r).fill({ color: 0x000000, alpha: 0.35 });
    d.body.clear();
    d.body.roundRect(-s / 2, -s / 2, s, s, r).fill(look.dieEdge);
    d.body.roundRect(-s / 2 + s * 0.04, -s / 2 + s * 0.03, s * 0.92, s * 0.88, r * 0.85).fill(look.die);
    d.body
      .roundRect(-s / 2 + s * 0.1, -s / 2 + s * 0.07, s * 0.8, s * 0.2, r * 0.5)
      .fill({ color: 0xffffff, alpha: 0.12 });
    d.glow.clear();
    d.glow.roundRect(-s / 2 - 5, -s / 2 - 5, s + 10, s + 10, r + 4).stroke({ color: look.hit, width: 4 });
    const iconSize = s * 0.6;
    d.icon.scale.set(iconSize / 100);
    d.icon.position.set(-iconSize / 2, -iconSize / 2 - s * 0.02);
  }

  private placeAtRest() {
    this.dice.forEach((d, i) => {
      const slot = this.slots[i];
      if (!slot) return;
      d.root.position.set(slot.x, slot.y);
      d.root.rotation = this.restAngles[i];
      d.root.scale.set(1);
      const hit = !!d.face && this.hits.has(d.face);
      d.glow.visible = hit;
      d.root.alpha = this.dim ? 0.45 : this.hits.size > 0 && !hit ? 0.7 : 1;
    });
  }

  private tick = () => {
    const a = this.anim;
    if (!a) return;
    const now = performance.now();
    const elapsed = now - a.start;
    let allDone = true;
    this.dice.forEach((d, i) => {
      const slot = this.slots[i];
      const t = Math.min(1, elapsed / a.land[i]);
      if (t < 1) {
        allDone = false;
        // Tumble: fall in from above, spin, and flicker through faces.
        const e = easeOutBack(t);
        d.root.position.set(slot.x + a.fromX[i] * (1 - e), slot.y + a.fromY[i] * (1 - e) - Math.sin(t * Math.PI) * this.dieSize * 0.5 * (1 - t));
        d.root.rotation = a.spin[i] * Math.pow(1 - t, 2) + a.settle[i] * t;
        d.root.scale.set(1 + 0.35 * Math.sin(t * Math.PI) * (1 - t));
        d.root.alpha = 1;
        d.glow.visible = false;
        const swapEvery = 60 + 140 * t;
        if (now - a.lastSwap[i] > swapEvery) {
          a.lastSwap[i] = now;
          this.setFace(d, FACES[Math.floor(Math.random() * FACES.length)]);
        }
      } else if (!a.landed[i]) {
        a.landed[i] = true;
        d.root.position.set(slot.x, slot.y);
        d.root.rotation = a.settle[i];
        this.restAngles[i] = a.settle[i];
        d.root.scale.set(1);
        this.setFace(d, a.faces[i]);
        a.onLand(i);
      }
    });
    if (allDone) {
      this.anim = null;
      a.onDone();
    }
  };
}
