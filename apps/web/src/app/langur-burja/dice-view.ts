/**
 * The six Langur Burja dice on their mat. The mat is PixiJS (like the other
 * games); the dice are real 3D cubes in a transparent Three.js canvas on top,
 * so a roll is a proper throw: the dice fly in from one side, bounce, tumble
 * and settle with the rolled face up. The faces are decided before the throw
 * (by the server online), and every die's spin is worked backwards from its
 * resting pose, so it always lands exactly on the rolled face.
 *
 * It knows nothing about bets or rules: the React component tells it what to
 * show. Every colour comes from the theme (via look.ts).
 */

import { DICE_COUNT, FACES, type Face } from "@khelghar/langur-burja";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, type Texture } from "pixi.js";
import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { darken, dhakaStrip, lightAndVignette, lighten, luma, softShadow } from "@/lib/art";
import { boardPictureFits, loadArtSet } from "@/lib/art/images";
import { FACE_SHAPES } from "./faces";
import { css, type LbLook, lbLook } from "./look";

/** How long a throw takes (the last die lands at the end). */
const ROLL_MS = 1700;
/** Camera tilt from straight down, in radians: enough to see the dice are cubes. */
const TILT = 0.62;
const COS = Math.cos(TILT);
const SIN = Math.sin(TILT);

/**
 * Cube faces in BoxGeometry's material order (+x, -x, +y, -y, +z, -z): the
 * outward normal and which way is "up" in that face's picture. Die face k
 * carries FACES[k], so every die has all six symbols, like the real ones.
 */
const SIDES: { normal: Vector3; up: Vector3 }[] = [
  { normal: new Vector3(1, 0, 0), up: new Vector3(0, 1, 0) },
  { normal: new Vector3(-1, 0, 0), up: new Vector3(0, 1, 0) },
  { normal: new Vector3(0, 1, 0), up: new Vector3(0, 0, -1) },
  { normal: new Vector3(0, -1, 0), up: new Vector3(0, 0, 1) },
  { normal: new Vector3(0, 0, 1), up: new Vector3(0, 1, 0) },
  { normal: new Vector3(0, 0, -1), up: new Vector3(0, 1, 0) },
];

/** The turn that puts `face` on top, its picture upright for the viewer. */
const FACE_UP: Record<Face, Quaternion> = Object.fromEntries(
  FACES.map((face, k) => {
    const { normal, up } = SIDES[k];
    const side = new Vector3().crossVectors(normal, up);
    const local = new Matrix4().makeBasis(normal, up, side);
    // Normal goes to world up, picture-up goes away from the viewer (-z).
    const world = new Matrix4().makeBasis(
      new Vector3(0, 1, 0),
      new Vector3(0, 0, -1),
      new Vector3().crossVectors(new Vector3(0, 1, 0), new Vector3(0, 0, -1)),
    );
    const m = world.multiply(local.transpose());
    return [face, new Quaternion().setFromRotationMatrix(m)];
  }),
) as Record<Face, Quaternion>;

const Y_AXIS = new Vector3(0, 1, 0);

/**
 * How a die comes to rest: turned 25 to 45 degrees either way, like real dice
 * on a mat, so each one shows its top, its front and one side.
 */
const restYaw = (r: () => number) => (r() < 0.5 ? -1 : 1) * (0.44 + r() * 0.34);

interface Die {
  mesh: Mesh<RoundedBoxGeometry, MeshStandardMaterial[]>;
  shadow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  face: Face;
  /** Resting turn about the vertical, kept from the last roll so nothing jumps. */
  yaw: number;
}

interface Throw {
  start: number;
  faces: Face[];
  /** Per die: when it lands (ms after start), where it comes from, how it spins. */
  land: number[];
  from: { x: number; z: number; y: number }[];
  axis: [Vector3, Vector3][];
  turns: [number, number][];
  yaw: number[];
  landed: boolean[];
  onLand: (i: number) => void;
  onDone: () => void;
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Height above the mat during a throw: a drop and three smaller bounces. */
function bounce(t: number, drop: number, s: number) {
  const hops: [number, number, number][] = [
    [0.4, 0.7, s * 0.95],
    [0.7, 0.87, s * 0.38],
    [0.87, 0.96, s * 0.12],
  ];
  if (t < 0.4) {
    const u = t / 0.4;
    return drop * (1 - u * u);
  }
  for (const [a, b, h] of hops) {
    if (t < b) {
      const u = (t - a) / (b - a);
      return h * 4 * u * (1 - u);
    }
  }
  return 0;
}

const prefersLessMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export class DiceView {
  private app = new Application();
  private mat = new Graphics();
  /** Optional mat picture (lib/art/images.ts) and the light drawn over it. */
  private matArt = new Container();
  private matTop = new Graphics();
  private matTexture: Texture | null = null;
  /** Rings on the mat under dice that paid out, and little puffs where dice land. */
  private rings = new Graphics();
  private puffs = new Graphics();
  private puffList: { x: number; y: number; t0: number }[] = [];

  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 1, 6000);
  private sun = new DirectionalLight(0xffffff, 2.2);
  private faceTextures: CanvasTexture[] = [];
  private shadowTexture: CanvasTexture | null = null;
  private geometry: RoundedBoxGeometry | null = null;
  private dice: Die[] = [];
  private dirty = true;

  private look: LbLook;
  private width = 0;
  private height = 0;
  private dieSize = 60;
  /** Where each die rests, in screen pixels (the centre of its footprint). */
  private slots: { x: number; y: number }[] = [];
  private anim: Throw | null = null;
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
    this.app.stage.addChild(this.mat, this.matArt, this.matTop, this.rings, this.puffs);

    const renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = SRGBColorSpace;
    const cv = renderer.domElement;
    cv.style.position = "absolute";
    cv.style.inset = "0";
    cv.style.pointerEvents = "none";
    el.appendChild(cv);
    this.renderer = renderer;

    this.scene.add(new AmbientLight(0xffffff, 1.1));
    this.scene.add(this.sun);
    this.buildDice();

    this.app.renderer.on("resize", () => this.layout());
    this.app.ticker.add(this.tick);
    this.ready = true;
    this.layout();
    // The sheet's rug is drawn in perspective, so the mat stays drawn; a flat
    // top-down "mat-flat" picture would be used on the default theme.
    void loadArtSet("langur-burja", ["mat-flat"] as const).then((set) => {
      if (this.destroyed) return;
      this.matTexture = set["mat-flat"];
      this.layout();
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) {
      this.app.ticker.remove(this.tick);
      this.app.destroy(true, { children: true });
    }
    for (const d of this.dice) {
      for (const m of d.mesh.material) m.dispose();
      d.shadow.material.dispose();
    }
    for (const t of this.faceTextures) t.dispose();
    this.shadowTexture?.dispose();
    this.geometry?.dispose();
    this.renderer?.domElement.remove();
    this.renderer?.dispose();
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = lbLook(theme);
    if (!this.ready) return;
    this.paintFaces();
    this.layout();
  }

  /** Show dice at rest. `faces` null (no roll yet) shows one of each face. */
  show(faces: (Face | null)[] | null, opts: { hits?: Iterable<Face>; dim?: boolean } = {}) {
    if (!this.ready || this.anim) return;
    this.hits = new Set(opts.hits ?? []);
    this.dim = !!opts.dim;
    this.dice.forEach((d, i) => {
      d.face = faces?.[i] ?? FACES[i % FACES.length];
    });
    this.placeAtRest();
  }

  /** The big roll: dice are thrown onto the mat and land on `faces`. */
  roll(faces: Face[], onLand: (i: number) => void, onDone: () => void) {
    if (!this.ready) {
      onDone();
      return;
    }
    const r = Math.random;
    const s = this.dieSize;
    const fast = prefersLessMotion();
    // All six come out of the bowl together, from the left or the right.
    const side = r() < 0.5 ? -1 : 1;
    const randomAxis = () => new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    this.hits = new Set();
    this.dim = false;
    this.rings.clear();
    this.anim = {
      start: performance.now(),
      faces,
      land: faces.map((_, i) =>
        fast ? 1 : ROLL_MS * (0.72 + 0.28 * (i / (DICE_COUNT - 1))) + r() * 140,
      ),
      from: faces.map(() => ({
        x: side * (this.width / 2 + s * (1 + r())),
        z: (r() - 0.5) * (this.height / COS) * 0.8,
        y: s * (2.2 + r() * 1.6),
      })),
      axis: faces.map(() => [randomAxis(), randomAxis()]),
      turns: faces.map(() => [Math.PI * 2 * (2 + r() * 1.5), Math.PI * (1 + r() * 2)]),
      yaw: faces.map(() => restYaw(r)),
      landed: faces.map(() => false),
      onLand,
      onDone,
    };
  }

  get rolling() {
    return this.anim !== null;
  }

  // ---- dice -----------------------------------------------------------

  private buildDice() {
    this.faceTextures = FACES.map(() => {
      const c = document.createElement("canvas");
      c.width = c.height = 256;
      const t = new CanvasTexture(c);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
    this.shadowTexture = new CanvasTexture(shadowCanvas());
    this.geometry = new RoundedBoxGeometry(1, 1, 1, 4, 0.14);
    for (let i = 0; i < DICE_COUNT; i++) {
      const materials = this.faceTextures.map(
        (map) => new MeshStandardMaterial({ map, roughness: 0.55, metalness: 0 }),
      );
      const mesh = new Mesh(this.geometry, materials);
      const shadow = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({
          map: this.shadowTexture,
          color: 0x000000,
          transparent: true,
          depthWrite: false,
        }),
      );
      shadow.rotation.x = -Math.PI / 2;
      this.scene.add(shadow, mesh);
      this.dice.push({ mesh, shadow, face: FACES[i % FACES.length], yaw: 0 });
    }
    const jitter = seeded(11);
    for (const d of this.dice) d.yaw = restYaw(jitter);
    this.paintFaces();
  }

  /** Draw each symbol on a die face in the theme's dice colours. */
  private paintFaces() {
    const { look } = this;
    FACES.forEach((face, k) => {
      const tex = this.faceTextures[k];
      if (!tex) return;
      const c = tex.image as HTMLCanvasElement;
      const g = c.getContext("2d");
      if (!g) return;
      const n = c.width;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = css(look.die);
      g.fillRect(0, 0, n, n);
      // A faint inset line, like the painted edge on a real die.
      g.strokeStyle = css(darken(look.die, 0.12));
      g.lineWidth = n * 0.02;
      g.beginPath();
      g.roundRect(n * 0.1, n * 0.1, n * 0.8, n * 0.8, n * 0.08);
      g.stroke();
      g.translate(n * 0.2, n * 0.2);
      g.scale((n * 0.6) / 100, (n * 0.6) / 100);
      g.fillStyle = css(look.faceColor[face]);
      for (const shape of FACE_SHAPES[face]) {
        if (shape.kind === "path") g.fill(new Path2D(shape.d));
        else {
          g.beginPath();
          g.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
          g.fill();
        }
      }
      tex.needsUpdate = true;
    });
    this.dirty = true;
  }

  /** Screen pixels on the mat to a point on the 3D floor. */
  private floorAt(x: number, y: number) {
    return { x: x - this.width / 2, z: (y - this.height / 2) / COS };
  }

  /** Put a die at floor point (x, z), `lift` above the mat, turned by `q`. */
  private pose(d: Die, x: number, z: number, lift: number, q: Quaternion) {
    const s = this.dieSize;
    d.mesh.quaternion.copy(q);
    d.mesh.scale.setScalar(s);
    // Raise the cube by its lowest corner, so a tilted die stands on its edge
    // instead of sinking into the mat.
    const m = new Matrix4().makeRotationFromQuaternion(q).elements;
    const half = (s / 2) * (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9]));
    d.mesh.position.set(x, lift + half, z);
    const k = Math.max(0, 1 - lift / (s * 3));
    d.shadow.position.set(x + lift * 0.25, 0.5, z + lift * 0.15);
    d.shadow.scale.setScalar(s * (1.55 + (1 - k) * 0.8));
    d.shadow.material.opacity = 0.42 * k + 0.08;
  }

  private restTurn(face: Face, yaw: number) {
    return new Quaternion().setFromAxisAngle(Y_AXIS, yaw).multiply(FACE_UP[face]);
  }

  private setAlpha(d: Die, alpha: number) {
    for (const m of d.mesh.material) {
      m.transparent = alpha < 1;
      m.opacity = alpha;
    }
  }

  // ---- layout and the mat ----------------------------------------------

  private layout() {
    if (!this.ready || !this.renderer) return;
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
    // A cube seen from above at a tilt shows its top and its front side.
    this.dieSize = (cell * 0.56) / (COS + SIN * 0.6);
    const gridW = cell * cols;
    const gridH = cell * rows;
    const x0 = (width - gridW) / 2 + cell / 2;
    const y0 = (height - gridH) / 2 + cell / 2;
    const jitter = seeded(7);
    this.slots = Array.from({ length: DICE_COUNT }, (_, i) => ({
      x: x0 + (i % cols) * cell + (jitter() - 0.5) * cell * 0.12,
      // Footprint a little low in the cell, so the cube's height stays inside it.
      y:
        y0 + Math.floor(i / cols) * cell + (jitter() - 0.5) * cell * 0.1 + this.dieSize * SIN * 0.3,
    }));

    // Orthographic camera: one world unit is one screen pixel across.
    const cam = this.camera;
    cam.left = -width / 2;
    cam.right = width / 2;
    cam.top = height / 2;
    cam.bottom = -height / 2;
    cam.position.set(0, 3000 * COS, 3000 * SIN);
    cam.up.set(0, 1, 0);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    this.sun.position.set(-width * 0.4, 1600, height * 0.6);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = `${width}px`;
    this.renderer.domElement.style.height = `${height}px`;
    if (!this.anim) this.placeAtRest();
    this.dirty = true;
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

  private drawRings() {
    const g = this.rings.clear();
    const s = this.dieSize;
    this.dice.forEach((d, i) => {
      const slot = this.slots[i];
      if (!slot || !this.hits.has(d.face)) return;
      // Paid out: a warm ring on the mat around the die.
      for (let k = 3; k >= 1; k--) {
        g.ellipse(slot.x, slot.y, s * (0.78 + k * 0.05), s * (0.78 + k * 0.05) * COS).fill({
          color: this.look.hit,
          alpha: 0.12,
        });
      }
      g.ellipse(slot.x, slot.y, s * 0.82, s * 0.82 * COS).stroke({
        color: this.look.hit,
        width: Math.max(2, s * 0.05),
      });
    });
  }

  private drawPuffs(now: number) {
    const g = this.puffs.clear();
    const s = this.dieSize;
    this.puffList = this.puffList.filter((p) => now - p.t0 < 420);
    for (const p of this.puffList) {
      const t = (now - p.t0) / 420;
      const e = 1 - (1 - t) ** 3;
      g.ellipse(p.x, p.y, s * (0.6 + 0.5 * e), s * (0.6 + 0.5 * e) * COS * 0.6).stroke({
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
      const { x, z } = this.floorAt(slot.x, slot.y);
      this.pose(d, x, z, 0, this.restTurn(d.face, d.yaw));
      const hit = this.hits.has(d.face);
      this.setAlpha(d, this.dim ? 0.5 : this.hits.size > 0 && !hit ? 0.72 : 1);
      d.shadow.visible = true;
    });
    this.drawRings();
    this.dirty = true;
  }

  private tick = () => {
    const now = performance.now();
    if (this.puffList.length) this.drawPuffs(now);
    const a = this.anim;
    if (a) this.step(a, now);
    if (this.dirty && this.renderer) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
  };

  private step(a: Throw, now: number) {
    const s = this.dieSize;
    const elapsed = now - a.start;
    let allDone = true;
    this.dice.forEach((d, i) => {
      const slot = this.slots[i];
      if (!slot) return;
      const to = this.floorAt(slot.x, slot.y);
      const t = Math.min(1, elapsed / a.land[i]);
      const target = this.restTurn(a.faces[i], a.yaw[i]);
      if (t < 1) {
        allDone = false;
        // Across the mat fast, then slowing as the bounces die down.
        const p = 1 - (1 - t) ** 2.4;
        const from = a.from[i];
        const x = from.x + (to.x - from.x) * p;
        const z = from.z + (to.z - from.z) * p;
        // The spin unwinds into the resting pose: fast at first, still at the end.
        const [ax1, ax2] = a.axis[i];
        const [t1, t2] = a.turns[i];
        const q = target
          .clone()
          .multiply(new Quaternion().setFromAxisAngle(ax1, t1 * (1 - t) ** 2))
          .multiply(new Quaternion().setFromAxisAngle(ax2, t2 * (1 - t) ** 3));
        this.pose(d, x, z, bounce(t, from.y, s), q);
        this.setAlpha(d, 1);
        d.face = a.faces[i];
      } else if (!a.landed[i]) {
        a.landed[i] = true;
        d.face = a.faces[i];
        d.yaw = a.yaw[i];
        this.pose(d, to.x, to.z, 0, target);
        this.puffList.push({ x: slot.x, y: slot.y, t0: now });
        a.onLand(i);
      }
    });
    this.dirty = true;
    if (allDone) {
      this.anim = null;
      a.onDone();
    }
  }
}

/** A soft round shadow (white, tinted black by the material). */
function shadowCanvas() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  return c;
}
