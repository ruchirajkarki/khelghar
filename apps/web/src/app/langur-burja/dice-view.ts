/**
 * PixiJS drawing for the six Langur Burja dice on their mat, with the big
 * tumbling roll. It knows nothing about bets or rules: the React component
 * tells it what to show. Every color comes from the theme (via look.ts).
 */

import { DICE_COUNT, FACES, type Face } from "@khelghar/langur-burja";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, GraphicsContext, Sprite, type Texture } from "pixi.js";
import { darken, dhakaStrip, lightAndVignette, lighten, luma, softShadow } from "@/lib/art";
import { boardPictureFits, loadArtSet } from "@/lib/art/images";
import { faceSvg } from "./faces";
import { css, type LbLook, lbLook, mix } from "./look";

interface Die {
  root: Container;
  shadow: Graphics;
  glow: Graphics;
  body: Graphics;
  icon: Graphics;
  /** The die picture for the face shown, when the atlas has one. */
  pic: Sprite;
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
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

export class DiceView {
  private app = new Application();
  private mat = new Graphics();
  /** Optional mat picture (lib/art/images.ts) and the light drawn over it. */
  private matArt = new Container();
  private matTop = new Graphics();
  private matTexture: Texture | null = null;
  /** Die pictures by face (lib/art/images.ts); drawn dice when missing. */
  private faceArt = new Map<Face, Texture>();
  /** Little puffs where dice land. */
  private puffs = new Graphics();
  private puffList: { x: number; y: number; t0: number }[] = [];
  private diceLayer = new Container();
  private dice: Die[] = [];
  private look: LbLook;
  private icons = new Map<Face, GraphicsContext>();
  private width = 0;
  private height = 0;
  private dieSize = 60;
  private slots: { x: number; y: number }[] = [];
  /** Each die's resting tilt (kept from the last roll so nothing jumps). */
  private restAngles: number[] = Array.from(
    { length: DICE_COUNT },
    (
      (r) => () =>
        (r() - 0.5) * 0.2
    )(seeded(11)),
  );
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
    this.app.stage.addChild(this.mat, this.matArt, this.matTop, this.puffs, this.diceLayer);
    this.buildIcons();
    for (let i = 0; i < DICE_COUNT; i++) {
      const root = new Container();
      const die: Die = {
        root,
        shadow: new Graphics(),
        glow: new Graphics(),
        body: new Graphics(),
        icon: new Graphics(),
        pic: new Sprite(),
        face: null,
      };
      die.pic.anchor.set(0.5);
      die.pic.visible = false;
      root.addChild(die.shadow, die.glow, die.body, die.icon, die.pic);
      this.diceLayer.addChild(root);
      this.dice.push(die);
    }
    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add(this.tick);
    this.ready = true;
    this.layout();
    // The sheet's rug is drawn in perspective, so the mat stays drawn; a flat
    // top-down "mat-flat" picture would be used on the default theme.
    void loadArtSet("langur-burja", ["mat-flat", ...FACES] as const).then((set) => {
      if (this.destroyed) return;
      this.matTexture = set["mat-flat"];
      for (const f of FACES) if (set[f]) this.faceArt.set(f, set[f]);
      for (const d of this.dice) this.setFace(d, d.face, true);
      this.layout();
    });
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
      this.icons.set(
        face,
        new GraphicsContext().svg(faceSvg(face, css(this.look.faceColor[face]))),
      );
    }
    for (const d of this.dice) this.setFace(d, d.face, true);
  }

  private setFace(d: Die, face: Face | null, force = false) {
    if (d.face === face && !force) return;
    d.face = face;
    const ctx = face ? this.icons.get(face) : undefined;
    d.icon.visible = !!ctx;
    if (ctx) d.icon.context = ctx;
    // A die picture brings its own cube and symbol; blank dice stay drawn.
    const tex = face ? this.faceArt.get(face) : undefined;
    d.pic.visible = !!tex;
    d.body.visible = !tex;
    if (tex) {
      d.icon.visible = false;
      d.pic.texture = tex;
      d.pic.scale.set((this.dieSize * 1.12) / Math.max(tex.width, tex.height));
    }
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
    const r = Math.min(w, h) * 0.05;
    const m = Math.min(w, h);
    mat.clear();
    const top = this.matTop.clear();
    const box = { x: m * 0.02, y: m * 0.015, w: w - m * 0.04, h: h - m * 0.05 };
    softShadow(mat, box, r, { alpha: 0.45, spread: m * 0.035 });
    // Rim: a low wooden tray edge.
    mat.roundRect(box.x, box.y + m * 0.012, box.w, box.h, r).fill(look.rimShadow);
    mat.roundRect(box.x, box.y, box.w, box.h, r).fill(look.rim);
    mat
      .roundRect(box.x + 1, box.y + 1, box.w - 2, box.h - 2, r)
      .stroke({ width: Math.max(1, m * 0.006), color: 0xffffff, alpha: 0.18 });
    const inset = Math.max(6, m * 0.04);
    const cloth = {
      x: box.x + inset,
      y: box.y + inset,
      w: box.w - inset * 2,
      h: box.h - inset * 2,
    };
    const cr = r * 0.6;
    mat
      .roundRect(cloth.x - 1, cloth.y - 1, cloth.w + 2, cloth.h + 2, cr + 1)
      .fill(darken(look.rim, 0.4));
    mat.roundRect(cloth.x, cloth.y, cloth.w, cloth.h, cr).fill(look.mat);

    for (const c of this.matArt.removeChildren()) c.destroy();
    if (this.matTexture && boardPictureFits(this.theme.id)) {
      const sp = new Sprite(this.matTexture);
      sp.position.set(cloth.x, cloth.y);
      sp.width = cloth.w;
      sp.height = cloth.h;
      const mask = new Graphics().roundRect(cloth.x, cloth.y, cloth.w, cloth.h, cr).fill(0xffffff);
      sp.mask = mask;
      this.matArt.addChild(sp, mask);
    } else {
      // Woven cloth: fine threads both ways, then a soft speckle.
      const thread = luma(look.mat) > 0.5 ? darken(look.mat, 0.12) : lighten(look.mat, 0.08);
      const step = Math.max(3, m * 0.012);
      for (let x = cloth.x + step; x < cloth.x + cloth.w; x += step)
        mat.moveTo(x, cloth.y).lineTo(x, cloth.y + cloth.h);
      mat.stroke({ width: 1, color: thread, alpha: 0.35 });
      for (let y = cloth.y + step; y < cloth.y + cloth.h; y += step)
        mat.moveTo(cloth.x, y).lineTo(cloth.x + cloth.w, y);
      mat.stroke({ width: 1, color: thread, alpha: 0.22 });
      const rand = seeded(42);
      const n = Math.round((w * h) / 1400);
      for (let i = 0; i < n; i++) {
        const c = look.matTexture[i % Math.max(1, look.matTexture.length)] ?? look.mat;
        mat
          .circle(cloth.x + rand() * cloth.w, cloth.y + rand() * cloth.h, 0.6 + rand() * 1.4)
          .fill({ color: c, alpha: 0.35 });
      }
      // Dhaka border woven into the cloth, top and bottom.
      const band = Math.max(8, m * 0.05);
      const cells = Math.max(6, Math.round(cloth.w / (band * 1.1)));
      const dk: [number, number, number, number] = [
        darken(look.mat, 0.35),
        look.faceColor.heart,
        look.die,
        look.faceColor.crown,
      ];
      const bx = cloth.x + cr * 0.6;
      const bw = cloth.w - cr * 1.2;
      dhakaStrip(mat, { x: bx, y: cloth.y + band * 0.35, w: bw, h: band }, dk, cells);
      dhakaStrip(mat, { x: bx, y: cloth.y + cloth.h - band * 1.35, w: bw, h: band }, dk, cells);
      mat
        .rect(bx, cloth.y + band * 0.35, bw, band)
        .stroke({ width: 1, color: darken(look.mat, 0.5), alpha: 0.5 });
      mat
        .rect(bx, cloth.y + cloth.h - band * 1.35, bw, band)
        .stroke({ width: 1, color: darken(look.mat, 0.5), alpha: 0.5 });
    }
    lightAndVignette(top, cloth, cr, { light: 0.1, shade: luma(look.mat) > 0.7 ? 0.12 : 0.3 });
  }

  private drawDie(d: Die) {
    const s = this.dieSize;
    const { look } = this;
    const r = s * 0.2;
    const depth = s * 0.09;
    // Soft two-layer shadow, offset down-right.
    d.shadow.clear();
    d.shadow
      .roundRect(-s / 2 + s * 0.02, -s / 2 + s * 0.1, s * 1.04, s * 1.02, r * 1.1)
      .fill({ color: 0x000000, alpha: 0.18 });
    d.shadow
      .roundRect(-s / 2 + s * 0.05, -s / 2 + s * 0.08, s, s, r)
      .fill({ color: 0x000000, alpha: 0.28 });
    d.body.clear();
    // The cube's lower side shows below its top face (seen a little from above).
    d.body
      .roundRect(-s / 2, -s / 2 + depth, s, s - depth * 0.2, r)
      .fill(darken(look.dieEdge, 0.25));
    d.body.roundRect(-s / 2, -s / 2, s, s - depth, r).fill(look.dieEdge);
    // Top face with a bevel: light top-left edge, then the face.
    d.body
      .roundRect(-s / 2 + s * 0.035, -s / 2 + s * 0.03, s * 0.93, s * 0.86 - depth, r * 0.85)
      .fill(lighten(look.die, 0.12));
    d.body
      .roundRect(-s / 2 + s * 0.06, -s / 2 + s * 0.06, s * 0.88, s * 0.8 - depth, r * 0.75)
      .fill(look.die);
    d.body
      .roundRect(-s / 2 + s * 0.12, -s / 2 + s * 0.08, s * 0.62, s * 0.12, r * 0.4)
      .fill({ color: 0xffffff, alpha: 0.16 });
    d.glow.clear();
    // Paid out: a warm halo and a firm outline.
    for (let k = 3; k >= 1; k--) {
      const e = k * s * 0.035;
      d.glow
        .roundRect(-s / 2 - e, -s / 2 - e, s + 2 * e, s + 2 * e, r + e)
        .fill({ color: look.hit, alpha: 0.1 });
    }
    d.glow
      .roundRect(-s / 2 - s * 0.05, -s / 2 - s * 0.05, s * 1.1, s * 1.1, r * 1.15)
      .stroke({ color: look.hit, width: Math.max(2, s * 0.05) });
    const iconSize = s * 0.56;
    d.icon.scale.set(iconSize / 100);
    d.icon.position.set(-iconSize / 2, -iconSize / 2 - depth * 0.55);
    if (d.pic.texture && d.pic.visible)
      d.pic.scale.set((s * 1.12) / Math.max(d.pic.texture.width, d.pic.texture.height));
  }

  private drawPuffs(now: number) {
    const g = this.puffs.clear();
    const s = this.dieSize;
    this.puffList = this.puffList.filter((p) => now - p.t0 < 420);
    for (const p of this.puffList) {
      const t = (now - p.t0) / 420;
      const e = 1 - (1 - t) ** 3;
      g.ellipse(p.x, p.y + s * 0.45, s * (0.5 + 0.5 * e), s * (0.14 + 0.12 * e)).stroke({
        width: Math.max(1, s * 0.04 * (1 - t)),
        color: this.look.die,
        alpha: 0.5 * (1 - t),
      });
    }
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
    const now = performance.now();
    if (this.puffList.length) this.drawPuffs(now);
    const a = this.anim;
    if (!a) return;
    const elapsed = now - a.start;
    let allDone = true;
    this.dice.forEach((d, i) => {
      const slot = this.slots[i];
      const t = Math.min(1, elapsed / a.land[i]);
      if (t < 1) {
        allDone = false;
        // Tumble: fall in from above, spin, and flicker through faces.
        const e = easeOutBack(t);
        d.root.position.set(
          slot.x + a.fromX[i] * (1 - e),
          slot.y + a.fromY[i] * (1 - e) - Math.sin(t * Math.PI) * this.dieSize * 0.5 * (1 - t),
        );
        d.root.rotation = a.spin[i] * (1 - t) ** 2 + a.settle[i] * t;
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
        this.puffList.push({ x: slot.x, y: slot.y, t0: now });
        a.onLand(i);
      }
    });
    if (allDone) {
      this.anim = null;
      a.onDone();
    }
  };
}
