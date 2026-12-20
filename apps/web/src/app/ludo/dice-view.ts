/**
 * Ludo's die: a real 3D cube in a transparent Three.js canvas laid over the
 * PixiJS board. A roll is a proper throw: the die flies in from the roller's
 * corner, bounces across the board, tumbles and settles in the middle with
 * the rolled number up, turned so you see its top and two sides. The number
 * is decided before the throw (by the server online), and the spin is worked
 * backwards from the resting pose, so it always lands on the rolled face.
 *
 * It knows nothing about rules: the React side says what to show. Colours
 * come from the theme via look.ts.
 */

import type { Corner } from "@khelghar/ludo";
import type { Theme } from "@khelghar/themes";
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
import { darken, lighten, mix } from "@/lib/art";
import { css, type LudoLook, ludoLook } from "./look";

/** How long a throw takes, from leaving the hand to resting. */
export const ROLL_MS = 1150;
/** Camera tilt from straight down: enough to see the die is a cube. */
const TILT = 0.52;
const COS = Math.cos(TILT);
const SIN = Math.sin(TILT);
/** Grid size and margin, the same as board-view.ts. */
const GRID = 15;

/**
 * Cube faces in BoxGeometry's material order (+x, -x, +y, -y, +z, -z), the
 * outward normal, which way is "up" on that face, and its number. Opposite
 * faces add up to 7, like a real die.
 */
const SIDES: { normal: Vector3; up: Vector3; value: number }[] = [
  { normal: new Vector3(1, 0, 0), up: new Vector3(0, 1, 0), value: 3 },
  { normal: new Vector3(-1, 0, 0), up: new Vector3(0, 1, 0), value: 4 },
  { normal: new Vector3(0, 1, 0), up: new Vector3(0, 0, -1), value: 1 },
  { normal: new Vector3(0, -1, 0), up: new Vector3(0, 0, 1), value: 6 },
  { normal: new Vector3(0, 0, 1), up: new Vector3(0, 1, 0), value: 2 },
  { normal: new Vector3(0, 0, -1), up: new Vector3(0, 1, 0), value: 5 },
];

/** The turn that puts `value` on top. */
const FACE_UP: Record<number, Quaternion> = Object.fromEntries(
  SIDES.map(({ normal, up, value }) => {
    const side = new Vector3().crossVectors(normal, up);
    const local = new Matrix4().makeBasis(normal, up, side);
    const wUp = new Vector3(0, 1, 0);
    const wAway = new Vector3(0, 0, -1);
    const world = new Matrix4().makeBasis(wUp, wAway, new Vector3().crossVectors(wUp, wAway));
    return [value, new Quaternion().setFromRotationMatrix(world.multiply(local.transpose()))];
  }),
);

const Y_AXIS = new Vector3(0, 1, 0);

/** Pip spots on a 3 x 3 grid (column, row), per number. */
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [
    [2, 0],
    [0, 2],
  ],
  3: [
    [2, 0],
    [1, 1],
    [0, 2],
  ],
  4: [
    [0, 0],
    [2, 0],
    [0, 2],
    [2, 2],
  ],
  5: [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ],
  6: [
    [0, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [0, 2],
    [2, 2],
  ],
};

/** Resting turn: 25 to 45 degrees either way, so top, front and a side show. */
const restYaw = (r: () => number) => (r() < 0.5 ? -1 : 1) * (0.44 + r() * 0.34);

/** Bounce heights as a share of the drop, and when each hop starts and ends. */
const HOPS: [number, number, number][] = [
  [0.34, 0.64, 0.9],
  [0.64, 0.82, 0.36],
  [0.82, 0.93, 0.12],
];
/** When the die strikes the board, and how hard (for sound). */
export const HITS: [number, number][] = [
  [0.34, 1],
  [0.64, 0.6],
  [0.82, 0.32],
  [0.93, 0.16],
];

function height(t: number, drop: number) {
  if (t < HOPS[0][0]) {
    const u = t / HOPS[0][0];
    return drop * (1 - u * u);
  }
  for (const [a, b, h] of HOPS) {
    if (t < b) {
      const u = (t - a) / (b - a);
      return drop * h * 0.5 * 4 * u * (1 - u);
    }
  }
  return 0;
}

const prefersLessMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Throw {
  start: number;
  value: number;
  from: { x: number; z: number; y: number };
  axis: [Vector3, Vector3];
  turns: [number, number];
  yaw: number;
  hit: number;
  onHit: (strength: number) => void;
  onDone: () => void;
}

export class DiceView {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 1, 6000);
  private sun = new DirectionalLight(0xffffff, 2.1);
  private faceTextures: CanvasTexture[] = [];
  private shadowTexture: CanvasTexture | null = null;
  private ringTexture: CanvasTexture | null = null;
  private geometry: RoundedBoxGeometry | null = null;
  private die: Mesh<RoundedBoxGeometry, MeshStandardMaterial[]> | null = null;
  private shadow: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null;
  private ring: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null;
  private observer: ResizeObserver | null = null;
  private el: HTMLElement | null = null;
  private frame = 0;
  private dirty = true;

  private look: LudoLook;
  private width = 0;
  private height = 0;
  private size = 40;
  private cell = 20;
  private value = 6;
  private yaw = 0.6;
  private corner: Corner = 0;
  /** 0 hidden .. 1 shown; eases toward `wantShown`. */
  private alpha = 0;
  private wantShown = false;
  private landedAt = 0;
  private anim: Throw | null = null;
  private destroyed = false;

  constructor(private theme: Theme) {
    this.look = ludoLook(theme);
  }

  mount(el: HTMLElement) {
    if (this.destroyed) return;
    this.el = el;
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

    this.scene.add(new AmbientLight(0xffffff, 1.05));
    this.scene.add(this.sun);
    this.build();
    this.observer = new ResizeObserver(() => this.layout());
    this.observer.observe(el);
    this.layout();
    this.frame = requestAnimationFrame(this.tick);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    if (this.die) for (const m of this.die.material) m.dispose();
    this.shadow?.material.dispose();
    this.ring?.material.dispose();
    for (const t of this.faceTextures) t.dispose();
    this.shadowTexture?.dispose();
    this.ringTexture?.dispose();
    this.geometry?.dispose();
    this.renderer?.domElement.remove();
    this.renderer?.dispose();
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = ludoLook(theme);
    this.paint();
    this.tintRing();
  }

  /** The die at rest in the middle (no throw), or hidden. */
  show(value: number | null, corner: Corner, visible: boolean) {
    this.corner = corner;
    this.tintRing();
    if (this.anim) {
      // A throw is running: only hiding (a token starts to walk) waits for it.
      this.wantShown = visible || this.wantShown;
      return;
    }
    if (value) this.value = value;
    this.wantShown = visible && value !== null;
    this.placeAtRest();
  }

  /** Throw the die from `corner`'s side of the board; it lands on `value`. */
  roll(value: number, corner: Corner, onHit: (strength: number) => void, onDone: () => void) {
    if (!this.renderer) {
      onDone();
      return;
    }
    this.corner = corner;
    this.tintRing();
    this.wantShown = true;
    this.alpha = 1;
    if (prefersLessMotion()) {
      this.value = value;
      this.placeAtRest();
      onHit(0.6);
      onDone();
      return;
    }
    const r = Math.random;
    const s = this.size;
    // Out of the roller's corner, just off the board's edge.
    const dx = corner === 1 || corner === 2 ? 1 : -1;
    const dy = corner === 2 || corner === 3 ? 1 : -1;
    const reach = Math.min(this.width, this.height) * (0.5 + r() * 0.06);
    const sx = this.width / 2 + dx * reach + (r() - 0.5) * this.cell * 2;
    const sy = this.height / 2 + dy * reach + (r() - 0.5) * this.cell * 2;
    const from = this.floorAt(sx, sy);
    const randomAxis = () => new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    this.anim = {
      start: performance.now(),
      value,
      from: { ...from, y: s * (2.6 + r() * 1.2) },
      axis: [randomAxis(), randomAxis()],
      turns: [Math.PI * 2 * (2.2 + r() * 1.3), Math.PI * (1 + r() * 2)],
      yaw: restYaw(r),
      hit: 0,
      onHit,
      onDone,
    };
  }

  get rolling() {
    return this.anim !== null;
  }

  // ---- build and paint ------------------------------------------------

  private build() {
    this.faceTextures = SIDES.map(() => {
      const c = document.createElement("canvas");
      c.width = c.height = 256;
      const t = new CanvasTexture(c);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
    this.geometry = new RoundedBoxGeometry(1, 1, 1, 5, 0.16);
    const mats = this.faceTextures.map(
      (map) => new MeshStandardMaterial({ map, roughness: 0.42, metalness: 0, transparent: true }),
    );
    this.die = new Mesh(this.geometry, mats);
    this.die.renderOrder = 2;

    this.shadowTexture = new CanvasTexture(radial([1, 0.55, 0]));
    this.shadow = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({
        map: this.shadowTexture,
        color: 0x000000,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.shadow.rotation.x = -Math.PI / 2;

    this.ringTexture = new CanvasTexture(ringCanvas());
    this.ring = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ map: this.ringTexture, transparent: true, depthWrite: false }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 1;

    this.scene.add(this.ring, this.shadow, this.die);
    this.yaw = restYaw(Math.random);
    this.paint();
    this.tintRing();
  }

  /** Ivory faces with carved pips; the single pip is sindoor red, as on old dice. */
  private paint() {
    const L = this.look;
    const ivory = mix(0xf3ead6, this.theme.ui.surface, 0.08);
    const pip = mix(L.ink, 0x000000, 0.2);
    SIDES.forEach(({ value }, k) => {
      const tex = this.faceTextures[k];
      if (!tex) return;
      const c = tex.image as HTMLCanvasElement;
      const g = c.getContext("2d");
      if (!g) return;
      const n = c.width;
      g.setTransform(1, 0, 0, 1, 0, 0);
      // Bone-like body: a soft wash, lighter in the middle.
      const body = g.createRadialGradient(n * 0.42, n * 0.38, n * 0.05, n / 2, n / 2, n * 0.75);
      body.addColorStop(0, css(lighten(ivory, 0.06)));
      body.addColorStop(1, css(darken(ivory, 0.07)));
      g.fillStyle = body;
      g.fillRect(0, 0, n, n);
      const one = value === 1;
      const r = one ? n * 0.13 : n * 0.085;
      const colour = one ? mix(L.sides[0], 0x000000, 0.1) : pip;
      for (const [cx, cy] of PIPS[value]) {
        const x = n * (0.24 + cx * 0.26);
        const y = n * (0.24 + cy * 0.26);
        // A carved pip: a light lip below, the dark hollow, a shine inside.
        g.beginPath();
        g.arc(x + r * 0.08, y + r * 0.12, r * 1.06, 0, Math.PI * 2);
        g.fillStyle = css(lighten(ivory, 0.1));
        g.fill();
        const hole = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
        hole.addColorStop(0, css(mix(colour, 0x000000, 0.35)));
        hole.addColorStop(1, css(colour));
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fillStyle = hole;
        g.fill();
        g.beginPath();
        g.arc(x + r * 0.3, y + r * 0.35, r * 0.28, 0, Math.PI * 2);
        g.fillStyle = "rgba(255,255,255,0.18)";
        g.fill();
      }
      tex.needsUpdate = true;
    });
    this.dirty = true;
  }

  private tintRing() {
    if (!this.ring) return;
    this.ring.material.color.setHex(this.look.sides[this.corner] ?? this.look.turnRing);
    this.dirty = true;
  }

  // ---- layout and posing ----------------------------------------------

  private layout() {
    const el = this.el;
    if (!el || !this.renderer) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    const S = Math.min(width, height);
    const margin = Math.max(6, S * 0.03);
    this.cell = (S - margin * 2) / GRID;
    // About as wide as the centre square's third, seen at a tilt.
    this.size = (this.cell * 1.6) / (COS + SIN * 0.5);

    const cam = this.camera;
    cam.left = -width / 2;
    cam.right = width / 2;
    cam.top = height / 2;
    cam.bottom = -height / 2;
    cam.position.set(0, 3000 * COS, 3000 * SIN);
    cam.up.set(0, 1, 0);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    this.sun.position.set(-width * 0.5, 1800, height * 0.4);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = `${width}px`;
    this.renderer.domElement.style.height = `${height}px`;
    if (!this.anim) this.placeAtRest();
    this.dirty = true;
  }

  /** Screen pixels to a point on the floor. */
  private floorAt(x: number, y: number) {
    return { x: x - this.width / 2, z: (y - this.height / 2) / COS };
  }

  /** Where the die rests: the middle, footprint a little low so the cube looks centred. */
  private restSpot() {
    return this.floorAt(this.width / 2, this.height / 2 + this.size * SIN * 0.3);
  }

  private restTurn(value: number, yaw: number) {
    return new Quaternion().setFromAxisAngle(Y_AXIS, yaw).multiply(FACE_UP[value]);
  }

  private pose(x: number, z: number, lift: number, q: Quaternion) {
    const { die, shadow } = this;
    if (!die || !shadow) return;
    const s = this.size;
    die.quaternion.copy(q);
    die.scale.setScalar(s);
    // Stand on the lowest corner, so a tilted die never sinks into the board.
    const m = new Matrix4().makeRotationFromQuaternion(q).elements;
    const half = (s / 2) * (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9]));
    die.position.set(x, lift + half, z);
    const k = Math.max(0, 1 - lift / (s * 3.5));
    shadow.position.set(x + lift * 0.3, 0.5, z + lift * 0.18);
    shadow.scale.setScalar(s * (1.6 + (1 - k) * 0.9));
    shadow.material.opacity = (0.4 * k + 0.08) * this.alpha;
  }

  private placeAtRest() {
    const { x, z } = this.restSpot();
    this.pose(x, z, 0, this.restTurn(this.value, this.yaw));
    this.dirty = true;
  }

  private applyAlpha(now: number) {
    const { die, ring } = this;
    if (!die || !ring) return;
    for (const m of die.material) m.opacity = this.alpha;
    die.visible = this.alpha > 0.01;
    // The roller's colour glows under the die at rest, with a pulse on landing.
    const since = now - this.landedAt;
    const pulse = since < 600 ? 1 - since / 600 : 0;
    const resting = this.anim ? 0 : 1;
    const { x, z } = this.restSpot();
    ring.position.set(x, 0.2, z);
    ring.scale.setScalar(this.size * (2.1 + (1 - pulse) * 0.15 + pulse * 0.9));
    ring.material.opacity = this.alpha * resting * (0.5 + pulse * 0.4);
    if (this.shadow) this.shadow.visible = die.visible;
  }

  private tick = () => {
    if (this.destroyed) return;
    this.frame = requestAnimationFrame(this.tick);
    const now = performance.now();
    const a = this.anim;
    if (a) this.step(a, now);
    const goal = this.wantShown ? 1 : 0;
    if (this.alpha !== goal) {
      this.alpha += (goal - this.alpha) * 0.2;
      if (Math.abs(goal - this.alpha) < 0.01) this.alpha = goal;
      if (!a) this.placeAtRest();
      this.dirty = true;
    }
    if (now - this.landedAt < 650) this.dirty = true;
    if (this.dirty && this.renderer) {
      this.applyAlpha(now);
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
  };

  private step(a: Throw, now: number) {
    const t = Math.min(1, (now - a.start) / ROLL_MS);
    while (a.hit < HITS.length && t >= HITS[a.hit][0]) {
      a.onHit(HITS[a.hit][1]);
      a.hit++;
    }
    const to = this.restSpot();
    const target = this.restTurn(a.value, a.yaw);
    if (t < 1) {
      // Fast off the hand, slowing as the bounces die down.
      const p = 1 - (1 - t) ** 2.2;
      const x = a.from.x + (to.x - a.from.x) * p;
      const z = a.from.z + (to.z - a.from.z) * p;
      const [ax1, ax2] = a.axis;
      const [t1, t2] = a.turns;
      const q = target
        .clone()
        .multiply(new Quaternion().setFromAxisAngle(ax1, t1 * (1 - t) ** 2))
        .multiply(new Quaternion().setFromAxisAngle(ax2, t2 * (1 - t) ** 3));
      this.pose(x, z, height(t, a.from.y), q);
      this.dirty = true;
      return;
    }
    this.anim = null;
    this.value = a.value;
    this.yaw = a.yaw;
    this.landedAt = now;
    this.placeAtRest();
    a.onDone();
  }
}

/** A soft round blob (white; the material tints it). */
function radial(stops: [number, number, number]) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    grad.addColorStop(0, `rgba(255,255,255,${stops[0]})`);
    grad.addColorStop(0.55, `rgba(255,255,255,${stops[1]})`);
    grad.addColorStop(1, `rgba(255,255,255,${stops[2]})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  return c;
}

/** A soft glowing ring (white; tinted with the roller's colour). */
function ringCanvas() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(64, 64, 20, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.62, "rgba(255,255,255,0.08)");
    grad.addColorStop(0.8, "rgba(255,255,255,0.85)");
    grad.addColorStop(0.88, "rgba(255,255,255,0.5)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  return c;
}
