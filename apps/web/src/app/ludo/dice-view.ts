/**
 * Ludo's die: a real 3D cube in a transparent Three.js canvas laid over the
 * PixiJS board. On your turn it waits over your yard: grab it, shake it and
 * let go, and it flies the way you flung it, bounces, tumbles and settles
 * with the rolled number up, turned so you see its top and two sides. Other
 * players' dice are thrown in from their corner.
 *
 * The number comes from the table (the server online), usually a moment
 * after the die leaves your hand. From then on the spin is worked backwards
 * from the resting pose, starting from the die's pose at that moment, so it
 * keeps moving smoothly and always lands on the rolled face.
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

/** How long a throw takes, from leaving the hand (or the corner) to resting. */
export const ROLL_MS = 1150;
/** A thrown die waits this long for the table's number before it gives up. */
const WAIT_MS = 2500;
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

function height(t: number, drop: number, hop: number) {
  if (t < HOPS[0][0]) {
    const u = t / HOPS[0][0];
    return drop * (1 - u * u);
  }
  for (const [a, b, h] of HOPS) {
    if (t < b) {
      const u = (t - a) / (b - a);
      return hop * h * 0.5 * 4 * u * (1 - u);
    }
  }
  return 0;
}

const prefersLessMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const randomAxis = (r: () => number) => new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();

/** A point on the board in screen pixels: where the die's footprint is. */
interface Spot {
  x: number;
  y: number;
}

interface Throw {
  start: number;
  value: number;
  from: Spot;
  to: Spot;
  drop: number;
  hop: number;
  /** Pose = target * wobble(w2 (1-t)^3) * spin(a1 (1-t)^2). */
  target: Quaternion;
  axis1: Vector3;
  turn1: number;
  axis2: Vector3;
  turn2: number;
  yaw: number;
  hit: number;
  onHit: (strength: number) => void;
  onDone: () => void;
}

/** What the die is doing. */
type Mode = "hidden" | "rest" | "idle" | "held" | "flying" | "throw";

export interface GrabHandlers {
  /** The die left the player's hand: roll now. */
  onThrow: () => void;
  /** A shake while holding it (for the rattle). */
  onShake: () => void;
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
  private last = 0;

  private look: LudoLook;
  private width = 0;
  private height = 0;
  private size = 40;
  private cell = 20;
  private corner: Corner = 0;
  private mode: Mode = "hidden";
  private wantShown = false;
  private grab: GrabHandlers | null = null;
  /** The player's own corner: where the die waits to be grabbed. */
  private yard: Corner = 0;
  /** 0 hidden .. 1 shown. */
  private alpha = 0;

  /** The die now: footprint, height above the board, turn. */
  private at: Spot = { x: 0, y: 0 };
  private lift = 0;
  private q = new Quaternion();
  private value = 6;
  private yaw = 0.6;
  /** Where it last came to rest, in cells from the board's middle. */
  private restOff = { u: 0, v: 0 };
  private landedAt = -1e9;

  /** Holding and flinging. */
  private pointerId: number | null = null;
  private pointer: Spot = { x: 0, y: 0 };
  private trail: { t: number; x: number; y: number }[] = [];
  private lastShake = 0;
  private prevVel = { x: 0, y: 0 };
  private vel = { x: 0, y: 0 };
  private spinAxis = new Vector3(1, 0, 0);
  private spin = 0;
  private flyStart = 0;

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
    this.q.copy(this.restTurn(this.value, this.yaw));
    el.addEventListener("pointerdown", this.onDown);
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("pointerup", this.onUp);
    el.addEventListener("pointercancel", this.onUp);
    this.observer = new ResizeObserver(() => this.layout());
    this.observer.observe(el);
    this.layout();
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    const el = this.el;
    if (el) {
      el.removeEventListener("pointerdown", this.onDown);
      el.removeEventListener("pointermove", this.onMove);
      el.removeEventListener("pointerup", this.onUp);
      el.removeEventListener("pointercancel", this.onUp);
    }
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

  /** Whether the die shows (resting where it landed) when it isn't yours to throw. */
  show(value: number | null, corner: Corner, visible: boolean) {
    if (!this.busy) {
      if (value) this.value = value;
      this.corner = corner;
      this.tintRing();
    }
    this.wantShown = visible && value !== null;
    this.settle();
  }

  /**
   * Your turn: the die waits over your yard to be grabbed and thrown (null
   * when it isn't your turn to roll).
   */
  setGrab(corner: Corner | null, handlers: GrabHandlers | null) {
    if (corner === null || !handlers) {
      this.grab = null;
      if (this.mode === "held") this.release(false);
    } else {
      this.grab = handlers;
      // Always kept, even mid-throw: a throw that finishes later (say the tab
      // was hidden and the frames paused) must still come to rest over here.
      this.yard = corner;
    }
    this.settle();
  }

  /**
   * The table rolled `value` for `corner`. A die in the player's hand (or
   * already flying from it) carries on from where it is; anyone else's is
   * thrown in from their corner.
   */
  roll(value: number, corner: Corner, onHit: (strength: number) => void, onDone: () => void) {
    if (!this.renderer || !this.width) {
      onDone();
      return;
    }
    if (this.mode === "held") this.release(false);
    this.corner = corner;
    this.tintRing();
    const r = Math.random;
    const s = this.size;
    const mid = this.middle();
    // Nobody is watching (a hidden tab pauses frames) or motion is unwanted:
    // put the die straight down, so no stale throws pile up for later.
    const hidden = typeof document !== "undefined" && document.hidden;
    if (hidden || prefersLessMotion()) {
      this.anim = null;
      this.value = value;
      this.yaw = restYaw(r);
      this.land(mid, performance.now());
      this.settle();
      if (!hidden) onHit(0.6);
      onDone();
      return;
    }
    let from: Spot;
    let to: Spot;
    let drop: number;
    let start: Quaternion;
    let spinRate: number;
    if (this.mode === "flying" || this.mode === "idle") {
      // From the hand (or straight off the yard, with the Roll button).
      from = { ...this.at };
      drop = Math.max(this.lift, s * 0.6);
      start = this.q.clone();
      let v = this.vel;
      let speed = Math.hypot(v.x, v.y);
      if (this.mode === "idle" || speed < 0.2) {
        const dx = mid.x - from.x;
        const dy = mid.y - from.y;
        const d = Math.hypot(dx, dy) || 1;
        v = { x: (dx / d) * 0.9, y: (dy / d) * 0.9 };
        speed = 0.9;
      }
      const reach = Math.min(4.5 * this.cell, Math.max(1.5 * this.cell, speed * 300));
      to = this.clampToMiddle({
        x: from.x + (v.x / speed) * reach,
        y: from.y + (v.y / speed) * reach,
      });
      spinRate = Math.max(this.spin, 0.012);
    } else {
      // Out of the roller's corner, just off the board's edge.
      const dx = corner === 1 || corner === 2 ? 1 : -1;
      const dy = corner === 2 || corner === 3 ? 1 : -1;
      const reach = Math.min(this.width, this.height) * (0.5 + r() * 0.06);
      from = {
        x: this.width / 2 + dx * reach + (r() - 0.5) * this.cell * 2,
        y: this.height / 2 + dy * reach + (r() - 0.5) * this.cell * 2,
      };
      to = { x: mid.x + (r() - 0.5) * this.cell, y: mid.y + (r() - 0.5) * this.cell };
      drop = s * (2.6 + r() * 1.2);
      start = new Quaternion().setFromAxisAngle(randomAxis(r), r() * Math.PI * 2);
      spinRate = 0.03;
    }
    const yaw = restYaw(r);
    const target = this.restTurn(value, yaw);
    // A second, smaller wobble on another axis, then solve the main spin so
    // the pose at the start is exactly where the die is now.
    const axis2 = randomAxis(r);
    const turn2 = Math.PI * (0.5 + r());
    const base = target.clone().multiply(new Quaternion().setFromAxisAngle(axis2, turn2));
    const d = base.invert().multiply(start).normalize();
    if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const angle = 2 * Math.acos(Math.min(1, d.w));
    const sinHalf = Math.sqrt(Math.max(0, 1 - d.w * d.w));
    const axis1 =
      sinHalf > 1e-4 ? new Vector3(d.x, d.y, d.z).divideScalar(sinHalf) : Y_AXIS.clone();
    // Whole extra turns keep the start pose and set how fast it tumbles.
    const want = (spinRate * ROLL_MS) / 2;
    const extra = Math.max(2, Math.min(5, Math.round((want - angle) / (Math.PI * 2))));
    this.anim = {
      start: performance.now(),
      value,
      from,
      to,
      drop,
      hop: Math.max(drop, s * 2),
      target,
      axis1,
      turn1: angle + extra * Math.PI * 2,
      axis2,
      turn2,
      yaw,
      hit: 0,
      onHit,
      onDone,
    };
    this.mode = "throw";
    this.alpha = 1;
  }

  /** The die is in the player's hand or on its way from it. */
  get thrownByHand() {
    return this.mode === "held" || this.mode === "flying";
  }

  get rolling() {
    return this.mode === "throw";
  }

  private get busy() {
    return this.mode === "held" || this.mode === "flying" || this.mode === "throw";
  }

  /** Pick what the die does when nothing is moving it. */
  private settle() {
    if (this.busy) return;
    const next: Mode = this.grab ? "idle" : this.wantShown ? "rest" : "hidden";
    if (next === "idle" && this.mode !== "idle") {
      if (this.alpha < 0.05) {
        // Appear over the yard rather than glide from where it last was.
        this.at = this.yardSpot();
        this.lift = this.size * 0.4;
      }
      this.vel = { x: 0, y: 0 };
    }
    this.mode = next;
    this.updateCursor(false);
  }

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
  }

  private tintRing() {
    if (!this.ring) return;
    // Waiting for (or in) the player's hand: their colour; otherwise the roller's.
    const mine = this.mode === "idle" || this.mode === "held" || this.mode === "flying";
    const corner = mine ? this.yard : this.corner;
    this.ring.material.color.setHex(this.look.sides[corner] ?? this.look.turnRing);
  }

  // ---- layout and places ------------------------------------------------

  private layout() {
    const el = this.el;
    if (!el || !this.renderer) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    if (!width || !height) return;
    const first = this.width === 0;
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
    if (first || this.mode === "rest" || this.mode === "hidden") this.at = this.restSpot();
    if (this.mode === "idle") this.at = this.yardSpot();
  }

  /** Screen footprint to a point on the 3D floor. */
  private floorAt(p: Spot) {
    return { x: p.x - this.width / 2, z: (p.y - this.height / 2) / COS };
  }

  /** The board's middle, footprint a little low so the cube looks centred. */
  private middle(): Spot {
    return { x: this.width / 2, y: this.height / 2 + this.size * SIN * 0.3 };
  }

  private restSpot(): Spot {
    const m = this.middle();
    return { x: m.x + this.restOff.u * this.cell, y: m.y + this.restOff.v * this.cell };
  }

  /** Over the middle of the current player's yard. */
  private yardSpot(): Spot {
    const S = Math.min(this.width, this.height);
    const margin = Math.max(6, S * 0.03);
    const ox = (this.width - S) / 2 + margin;
    const oy = (this.height - S) / 2 + margin;
    const gx = this.yard === 1 || this.yard === 2 ? 12 : 3;
    const gy = this.yard === 2 || this.yard === 3 ? 12 : 3;
    return { x: ox + gx * this.cell, y: oy + gy * this.cell + this.size * SIN * 0.3 };
  }

  /** Keep a landing inside the board's middle, so it never hides the yards. */
  private clampToMiddle(p: Spot): Spot {
    const m = this.middle();
    const max = this.cell * 1.7;
    const dx = p.x - m.x;
    const dy = p.y - m.y;
    const d = Math.hypot(dx, dy);
    if (d <= max) return p;
    return { x: m.x + (dx / d) * max, y: m.y + (dy / d) * max };
  }

  /** Where the die's middle shows on screen. */
  private screenCentre(): Spot {
    return { x: this.at.x, y: this.at.y - (this.lift + this.size / 2) * SIN };
  }

  private restTurn(value: number, yaw: number) {
    return new Quaternion().setFromAxisAngle(Y_AXIS, yaw).multiply(FACE_UP[value]);
  }

  private land(spot: Spot, now: number) {
    const m = this.middle();
    this.restOff = { u: (spot.x - m.x) / this.cell, v: (spot.y - m.y) / this.cell };
    this.at = { ...spot };
    this.lift = 0;
    this.q.copy(this.restTurn(this.value, this.yaw));
    this.landedAt = now;
    this.mode = this.grab ? "idle" : "rest";
    this.wantShown = true;
  }

  // ---- holding and throwing ------------------------------------------------

  private local(e: PointerEvent): Spot {
    const r = (this.el as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private nearDie(p: Spot) {
    const c = this.screenCentre();
    return Math.hypot(p.x - c.x, p.y - c.y) < Math.max(this.size * 0.95, 26);
  }

  private updateCursor(holding: boolean, over = false) {
    const el = this.el;
    if (!el) return;
    const can = this.mode === "idle" || this.mode === "held";
    el.style.pointerEvents = can ? "auto" : "none";
    el.style.touchAction = can ? "none" : "";
    el.style.cursor = holding ? "grabbing" : can && over ? "grab" : "";
  }

  private onDown = (e: PointerEvent) => {
    if (this.mode !== "idle" || !this.grab) return;
    const p = this.local(e);
    if (!this.nearDie(p)) return;
    e.preventDefault();
    this.el?.setPointerCapture(e.pointerId);
    this.pointerId = e.pointerId;
    this.pointer = p;
    this.trail = [{ t: performance.now(), ...p }];
    this.vel = { x: 0, y: 0 };
    this.prevVel = { x: 0, y: 0 };
    this.spin = 0;
    this.mode = "held";
    this.updateCursor(true);
  };

  private onMove = (e: PointerEvent) => {
    const p = this.local(e);
    if (this.mode !== "held" || e.pointerId !== this.pointerId) {
      if (this.mode === "idle") this.updateCursor(false, this.nearDie(p));
      return;
    }
    const now = performance.now();
    this.pointer = p;
    const prev = this.trail[this.trail.length - 1];
    this.trail.push({ t: now, ...p });
    this.trail = this.trail.filter((s) => now - s.t < 90);
    if (prev && now > prev.t) {
      const v = { x: (p.x - prev.x) / (now - prev.t), y: (p.y - prev.y) / (now - prev.t) };
      // A shake: the hand turns back sharply.
      const speed = Math.hypot(v.x, v.y);
      if (
        speed > 0.35 &&
        v.x * this.prevVel.x + v.y * this.prevVel.y < 0 &&
        now - this.lastShake > 90
      ) {
        this.lastShake = now;
        this.grab?.onShake();
      }
      if (speed > 0.05) this.prevVel = v;
    }
  };

  private onUp = (e: PointerEvent) => {
    if (this.mode !== "held" || e.pointerId !== this.pointerId) return;
    this.release(true);
  };

  /** Let go of the die; `thrown` false drops it back without rolling. */
  private release(thrown: boolean) {
    if (this.pointerId !== null && this.el?.hasPointerCapture(this.pointerId))
      this.el.releasePointerCapture(this.pointerId);
    this.pointerId = null;
    const t = this.trail;
    const a = t[0];
    const b = t[t.length - 1];
    const dt = a && b ? b.t - a.t : 0;
    this.vel = dt > 8 ? { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt } : { x: 0, y: 0 };
    const speed = Math.hypot(this.vel.x, this.vel.y);
    if (speed > 3) this.vel = { x: (this.vel.x / speed) * 3, y: (this.vel.y / speed) * 3 };
    this.updateCursor(false);
    if (!thrown) {
      this.mode = "idle";
      this.settle();
      return;
    }
    this.mode = "flying";
    this.flyStart = performance.now();
    this.grab?.onThrow();
  }

  // ---- drawing ---------------------------------------------------------

  private pose() {
    const { die, shadow, ring } = this;
    if (!die || !shadow || !ring) return;
    this.tintRing();
    const s = this.size;
    const { x, z } = this.floorAt(this.at);
    die.quaternion.copy(this.q);
    die.scale.setScalar(s);
    // Stand on the lowest corner, so a tilted die never sinks into the board.
    const m = new Matrix4().makeRotationFromQuaternion(this.q).elements;
    const half = (s / 2) * (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9]));
    die.position.set(x, this.lift + half, z);
    const lift = this.lift;
    const k = Math.max(0, 1 - lift / (s * 3.5));
    shadow.position.set(x + lift * 0.3, 0.5, z + lift * 0.18);
    shadow.scale.setScalar(s * (1.6 + (1 - k) * 0.9));
    shadow.material.opacity = (0.4 * k + 0.08) * this.alpha;
    for (const mat of die.material) mat.opacity = this.alpha;
    die.visible = shadow.visible = this.alpha > 0.01;

    // The roller's colour glows under the die: a pulse on landing, a slow
    // breath while it waits to be thrown.
    const now = performance.now();
    const since = now - this.landedAt;
    const pulse = since < 600 ? 1 - since / 600 : 0;
    let glow = 0;
    if (this.mode === "rest") glow = 0.5 + pulse * 0.4;
    else if (this.mode === "idle") glow = 0.45 + 0.25 * Math.sin(now / 260);
    ring.position.set(x, 0.2, z);
    ring.scale.setScalar(s * (2.1 + (1 - pulse) * 0.15 + pulse * 0.9));
    ring.material.opacity = this.alpha * glow;
  }

  private tick = () => {
    if (this.destroyed) return;
    this.frame = requestAnimationFrame(this.tick);
    const now = performance.now();
    const dt = Math.min(50, now - this.last);
    this.last = now;
    const s = this.size;
    const ease = (k: number) => 1 - (1 - k) ** (dt / 16.7);

    const shown = this.mode !== "hidden";
    this.alpha += ((shown ? 1 : 0) - this.alpha) * ease(0.2);
    if (Math.abs(this.alpha - (shown ? 1 : 0)) < 0.01) this.alpha = shown ? 1 : 0;

    switch (this.mode) {
      case "idle": {
        // Floating over the yard, turning slowly: pick me up.
        const goal = this.yardSpot();
        this.at.x += (goal.x - this.at.x) * ease(0.15);
        this.at.y += (goal.y - this.at.y) * ease(0.15);
        const bob = s * (0.4 + 0.08 * Math.sin(now / 320));
        this.lift += (bob - this.lift) * ease(0.15);
        this.q.premultiply(new Quaternion().setFromAxisAngle(Y_AXIS, dt * 0.0009));
        break;
      }
      case "held": {
        // The die hangs under the finger, lifted, and tumbles as it's swung.
        const lift = s * 1.2;
        const goal = { x: this.pointer.x, y: this.pointer.y + (lift + s / 2) * SIN };
        const px = this.at.x;
        const py = this.at.y;
        this.at.x += (goal.x - this.at.x) * ease(0.45);
        this.at.y += (goal.y - this.at.y) * ease(0.45);
        this.lift += (lift - this.lift) * ease(0.25);
        const mx = (this.at.x - px) / Math.max(1, dt);
        const mz = (this.at.y - py) / Math.max(1, dt) / COS;
        const speed = Math.hypot(mx, mz);
        if (speed > 0.01) {
          // Rolling axis: across the direction of travel.
          this.spinAxis.set(mz, 0, -mx).normalize();
          this.spin = Math.min(0.05, speed / (s * 0.5));
        } else this.spin *= 0.9;
        this.q.premultiply(new Quaternion().setFromAxisAngle(this.spinAxis, this.spin * dt));
        break;
      }
      case "flying": {
        // Out of the hand, waiting for the table's number (a moment online).
        this.at.x += this.vel.x * dt * 0.6;
        this.at.y += this.vel.y * dt * 0.6;
        const k = 0.993 ** dt;
        this.vel.x *= k;
        this.vel.y *= k;
        this.lift += (s * 1.8 - this.lift) * ease(0.08);
        const speed = Math.hypot(this.vel.x, this.vel.y);
        if (speed > 0.02) {
          this.spinAxis.set(this.vel.y / COS, 0, -this.vel.x).normalize();
          this.spin = Math.max(this.spin, Math.min(0.05, speed / (s * 0.4)));
        }
        this.q.premultiply(new Quaternion().setFromAxisAngle(this.spinAxis, this.spin * dt));
        if (now - this.flyStart > WAIT_MS) {
          // No number came (the roll was refused): back to the yard.
          this.mode = "idle";
          this.settle();
        }
        break;
      }
      case "throw":
        if (this.anim) this.step(this.anim, now);
        break;
      default: {
        const spot = this.restSpot();
        this.at = spot;
        this.lift = 0;
        this.q.copy(this.restTurn(this.value, this.yaw));
      }
    }

    // Keep drawing while the die shows, and once more as it fades out.
    if (this.renderer && (this.alpha > 0 || this.die?.visible)) {
      this.pose();
      this.renderer.render(this.scene, this.camera);
    }
  };

  private step(a: Throw, now: number) {
    const t = Math.min(1, (now - a.start) / ROLL_MS);
    while (a.hit < HITS.length && t >= HITS[a.hit][0]) {
      a.onHit(HITS[a.hit][1]);
      a.hit++;
    }
    if (t < 1) {
      // Fast off the hand, slowing as the bounces die down.
      const p = 1 - (1 - t) ** 2.2;
      this.at = {
        x: a.from.x + (a.to.x - a.from.x) * p,
        y: a.from.y + (a.to.y - a.from.y) * p,
      };
      this.lift = height(t, a.drop, a.hop);
      this.q
        .copy(a.target)
        .multiply(new Quaternion().setFromAxisAngle(a.axis2, a.turn2 * (1 - t) ** 3))
        .multiply(new Quaternion().setFromAxisAngle(a.axis1, a.turn1 * (1 - t) ** 2));
      return;
    }
    this.anim = null;
    this.value = a.value;
    this.yaw = a.yaw;
    this.land(a.to, now);
    this.settle();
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
