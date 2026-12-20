/**
 * PixiJS drawing of the river, seen from above with downstream up the
 * screen, and the raft with its four paddlers. It draws whatever the
 * snapshots say: it never moves the raft itself. Snapshots come 20 times a
 * second; it plays them back a tenth of a second late and blends between
 * them, so the raft glides. Every colour comes from the theme (look.ts).
 */

import {
  banksAt,
  type Course,
  centerAt,
  type Dir,
  flowAt,
  isFront,
  type PaddlerSnap,
  PHYS,
  type RaftEvent,
  SEATS,
  type Snap,
  sectionAt,
  sideOf,
} from "@khelghar/rafting";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics } from "pixi.js";
import { type RaftLook, raftLook } from "./look";
import type { SnapStore } from "./snap-store";

/** Play snapshots back this late, in seconds, to smooth out the network. */
const DELAY = 0.1;
const STROKE_TIME = 0.45;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: number;
}

interface State {
  t: number;
  x: number;
  y: number;
  heading: number;
  vy: number;
  paddlers: PaddlerSnap[];
  guide: Snap["guide"] | null;
  reach: number[];
}

/** Cheap repeatable noise from integers. */
function hash(a: number, b = 0) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class RiverView {
  private app = new Application();
  private bg = new Graphics();
  private world = new Container();
  private land = new Graphics();
  private water = new Graphics();
  private details = new Graphics();
  private rocks = new Graphics();
  private overlay = new Graphics();
  private raftC = new Container();
  private raftG = new Graphics();
  private crew = new Graphics();
  private swimmers = new Graphics();
  private fx = new Graphics();
  private look: RaftLook;
  private course: Course | null = null;
  private mySeat: number | null = null;
  private store: SnapStore | null = null;
  private unsub: (() => void) | null = null;
  private particles: Particle[] = [];
  private lastDir: Dir[] = Array(SEATS).fill(1);
  private offset: number | null = null;
  private camX = 0;
  private camY = 8;
  private clockT = 0;
  private ready = false;
  private destroyed = false;

  constructor(private theme: Theme) {
    this.look = raftLook(theme);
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
    this.raftC.addChild(this.raftG, this.crew);
    this.world.addChild(
      this.land,
      this.water,
      this.details,
      this.rocks,
      this.overlay,
      this.swimmers,
      this.raftC,
      this.fx,
    );
    this.app.stage.addChild(this.bg, this.world);
    this.app.ticker.add(this.tick);
    this.ready = true;
  }

  destroy() {
    this.destroyed = true;
    this.unsub?.();
    if (this.ready) {
      this.app.ticker.remove(this.tick);
      this.app.destroy(true, { children: true });
    }
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.look = raftLook(theme);
  }

  setCourse(course: Course | null) {
    if (course === this.course) return;
    this.course = course;
    this.offset = null;
    this.particles = [];
    this.camX = 0;
    this.camY = 8;
  }

  setSeat(seat: number | null) {
    this.mySeat = seat;
  }

  setStore(store: SnapStore) {
    if (this.store === store) return;
    this.unsub?.();
    this.store = store;
    this.unsub = store.subscribe((s) => this.onSnap(s));
  }

  // ---- snapshots ------------------------------------------------------------

  private lastT = -Infinity;

  private onSnap(s: Snap) {
    const now = performance.now() / 1000;
    if (s.t < this.lastT - 0.001) this.offset = null;
    this.lastT = s.t;
    const o = now - s.t;
    this.offset = this.offset === null || o < this.offset ? o : this.offset + 0.0005;
    for (const e of s.events) this.onEvent(e, s);
  }

  private onEvent(e: RaftEvent, s: Snap) {
    const L = this.look;
    if (e.kind === "stroke") {
      this.lastDir[e.seat] = e.dir;
      const p = this.seatWorld(s.raft, e.seat, 1.6);
      this.burst(p.x, p.y, e.synced ? 6 : 3, 0.7, L.foam, 0.12);
    } else if (e.kind === "bump") {
      this.burst(e.x, e.y, 10, 2.2, L.foam, 0.2);
    } else if (e.kind === "wave") {
      for (let i = 0; i < 4; i++)
        this.burst(s.raft.x + (i - 1.5) * 1.1, e.y + 0.5, 6, 2.5 * e.power, L.foam, 0.22);
    } else if (e.kind === "overboard") {
      const p = s.paddlers[e.seat];
      this.burst(p.x, p.y, 16, 3, L.foam, 0.25);
    } else if (e.kind === "rescued") {
      this.burst(s.raft.x, s.raft.y, 8, 1.4, L.foam, 0.15);
    }
  }

  private seatWorld(raft: Snap["raft"], seat: number, out = 0) {
    const nx = Math.sin(raft.heading);
    const ny = Math.cos(raft.heading);
    const rx = Math.cos(raft.heading);
    const ry = -Math.sin(raft.heading);
    const along = isFront(seat) ? 0.75 : -0.75;
    const across = sideOf(seat) * (0.85 + out);
    return { x: raft.x + nx * along + rx * across, y: raft.y + ny * along + ry * across };
  }

  private burst(x: number, y: number, n: number, speed: number, color: number, size: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.6);
      const max = 0.35 + Math.random() * 0.4;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: max,
        max,
        size: size * (0.6 + Math.random()),
        color,
      });
    }
    if (this.particles.length > 300) this.particles.splice(0, this.particles.length - 300);
  }

  /** The raft and crew at the playback time, blended between snapshots. */
  private state(): State | null {
    const buf = this.store?.buffer ?? [];
    if (buf.length === 0 || this.offset === null) return null;
    const pt = performance.now() / 1000 - this.offset - DELAY;
    let a = buf[0].snap;
    let b = a;
    for (let i = buf.length - 1; i >= 0; i--) {
      if (buf[i].snap.t <= pt) {
        a = buf[i].snap;
        b = buf[i + 1]?.snap ?? a;
        break;
      }
    }
    const span = b.t - a.t;
    const k = span > 0 ? Math.max(0, Math.min(1, (pt - a.t) / span)) : 0;
    return {
      t: lerp(a.t, b.t, k),
      x: lerp(a.raft.x, b.raft.x, k),
      y: lerp(a.raft.y, b.raft.y, k),
      heading: lerpAngle(a.raft.heading, b.raft.heading, k),
      vy: b.raft.vy,
      paddlers: b.paddlers.map((p, i) => {
        const q = a.paddlers[i];
        const blend = q.inRaft === p.inRaft;
        return {
          ...p,
          x: blend ? lerp(q.x, p.x, k) : p.x,
          y: blend ? lerp(q.y, p.y, k) : p.y,
          since: p.since < q.since ? p.since : lerp(q.since, p.since, k),
        };
      }),
      guide: b.guide,
      reach: b.reach,
    };
  }

  // ---- drawing --------------------------------------------------------------

  private tick = () => {
    if (!this.ready || !this.course) return;
    const dt = Math.min(0.1, this.app.ticker.deltaMS / 1000);
    this.clockT += dt;
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    const s = this.state();
    const raft = s ?? { t: 0, x: 0, y: 8, heading: 0, vy: 0, paddlers: [], guide: null, reach: [] };
    const scale = Math.max(9, Math.min(24, Math.min(W / 30, H / 36)));

    // Camera: keep the raft low on the screen so you see what's coming.
    const follow = 1 - Math.exp(-dt * 4);
    const targetX = lerp(centerAt(this.course, raft.y + 12), raft.x, 0.6);
    this.camX += (targetX - this.camX) * follow;
    this.camY = raft.y;
    const anchorY = H * 0.7;
    this.world.scale.set(scale, -scale);
    this.world.position.set(W / 2 - this.camX * scale, anchorY + this.camY * scale);

    const yMin = this.camY - (H - anchorY) / scale - 4;
    const yMax = this.camY + anchorY / scale + 4;
    const xHalf = W / 2 / scale + 4;

    this.bg.clear().rect(0, 0, W, H).fill(this.look.land);
    this.drawLand(yMin, yMax, xHalf);
    this.drawWater(yMin, yMax);
    this.drawDetails(yMin, yMax, s?.t ?? this.clockT);
    this.drawRocks(yMin, yMax);
    this.drawOverlay(raft, s);
    this.drawRaft(raft);
    this.drawSwimmers(raft);
    this.drawFx(dt);
  };

  private drawLand(yMin: number, yMax: number, xHalf: number) {
    const g = this.land.clear();
    const L = this.look;
    const cell = 3;
    const tex = L.landTexture.length ? L.landTexture : [L.land];
    for (let j = Math.floor(yMin / cell); j <= Math.ceil(yMax / cell); j++) {
      for (
        let i = Math.floor((this.camX - xHalf) / cell);
        i <= Math.ceil((this.camX + xHalf) / cell);
        i++
      ) {
        const h = hash(i, j);
        if (h > 0.55) continue;
        const x = i * cell + hash(i, j + 7) * cell;
        const y = j * cell + hash(i + 3, j) * cell;
        g.circle(x, y, 0.25 + h * 0.6).fill({
          color: tex[Math.floor(hash(j, i) * tex.length)],
          alpha: 0.55,
        });
      }
    }
    // Sal forest and bushes, kept back from the water.
    const c = this.course;
    if (!c) return;
    const tcell = 2.6;
    const trees: { x: number; y: number; r: number }[] = [];
    for (let j = Math.floor(yMin / tcell) - 1; j <= Math.ceil(yMax / tcell) + 1; j++) {
      const y = j * tcell;
      const [l, r] = banksAt(c, Math.max(0, y));
      for (
        let i = Math.floor((this.camX - xHalf) / tcell);
        i <= Math.ceil((this.camX + xHalf) / tcell);
        i++
      ) {
        const h = hash(i * 3 + 11, j * 5 + 7);
        const x = i * tcell + hash(i, j + 31) * tcell;
        const gapToWater = x < l ? l - x : x > r ? x - r : -1;
        if (gapToWater < 2.2) continue;
        // Thicker forest further from the river.
        if (h > Math.min(0.6, 0.08 + gapToWater * 0.045)) continue;
        trees.push({ x, y: y + hash(j, i + 5) * tcell, r: 0.9 + hash(i + 9, j) * 0.9 });
      }
    }
    for (const t of trees)
      g.ellipse(t.x + 0.35, t.y - 0.45, t.r * 1.05, t.r * 0.95).fill({
        color: 0x000000,
        alpha: 0.22,
      });
    for (const t of trees) {
      g.circle(t.x, t.y, t.r).fill(L.treeDark);
      g.circle(t.x - t.r * 0.25, t.y + t.r * 0.2, t.r * 0.72).fill(L.tree);
      g.circle(t.x - t.r * 0.4, t.y + t.r * 0.38, t.r * 0.3).fill({
        color: L.waterLight,
        alpha: 0.18,
      });
    }
  }

  private riverPath(yMin: number, yMax: number, inset: number) {
    const c = this.course!;
    const left: number[] = [];
    const right: number[] = [];
    for (let y = Math.max(-30, yMin); ; y += 1.5) {
      const yy = Math.min(y, yMax);
      const [l, r] = banksAt(c, Math.max(0, yy));
      const mid = (l + r) / 2;
      left.push(lerp(l, mid, inset), yy);
      right.push(lerp(r, mid, inset), yy);
      if (yy >= yMax) break;
    }
    const pts = [...left];
    for (let i = right.length - 2; i >= 0; i -= 2) pts.push(right[i], right[i + 1]);
    return pts;
  }

  private drawWater(yMin: number, yMax: number) {
    const L = this.look;
    const g = this.water.clear();
    // Sand and gravel beach, a wet band, then the water getting deeper to the middle.
    g.poly(this.riverPath(yMin, yMax, -0.16)).fill({ color: L.sand, alpha: 0.85 });
    g.poly(this.riverPath(yMin, yMax, -0.06)).fill(L.shore);
    g.poly(this.riverPath(yMin, yMax, 0)).fill(L.water);
    g.poly(this.riverPath(yMin, yMax, 0.04)).fill({ color: L.waterLight, alpha: 0.25 });
    g.poly(this.riverPath(yMin, yMax, 0.08)).fill(L.water);
    g.poly(this.riverPath(yMin, yMax, 0.3)).fill({ color: L.waterDeep, alpha: 0.2 });
    g.poly(this.riverPath(yMin, yMax, 0.5)).fill({ color: L.waterDeep, alpha: 0.25 });
    g.poly(this.riverPath(yMin, yMax, 0.72)).fill({ color: L.waterDeep, alpha: 0.2 });
  }

  private drawDetails(yMin: number, yMax: number, t: number) {
    const c = this.course!;
    const L = this.look;
    const g = this.details.clear();

    // Current lines drifting downstream.
    const gap = 4;
    for (let j = Math.floor(yMin / gap) - 1; j <= Math.ceil(yMax / gap); j++) {
      const [l, r] = banksAt(c, Math.max(0, j * gap));
      for (let k = 0; k < 3; k++) {
        const fx = l + 1.5 + hash(j, k) * (r - l - 3);
        const speed = flowAt(c, fx, Math.max(0, j * gap)).vy;
        const y = j * gap + ((t * speed + hash(k, j) * gap) % gap);
        if (y < yMin || y > yMax) continue;
        g.moveTo(fx, y)
          .lineTo(fx, y + 1.2 + hash(j + 1, k) * 1.4)
          .stroke({ width: 0.12, color: L.waterLight, alpha: 0.45 });
      }
      // Foam along both banks, pushed by the current.
      for (const [bx, d] of [
        [l, 1],
        [r, -1],
      ] as const) {
        const y = j * gap + ((t * 1.2 + hash(j, 9) * gap) % gap);
        if (y < yMin || y > yMax) continue;
        g.moveTo(bx + d * 0.15, y)
          .quadraticCurveTo(bx + d * 0.55, y + 0.6, bx + d * 0.25, y + 1.3)
          .stroke({ width: 0.14, color: L.foam, alpha: 0.5 });
      }
      // Small riffles: a soft V pointing upstream.
      if (hash(j, 77) < 0.35) {
        const fx = l + 2 + hash(j, 78) * Math.max(0.1, r - l - 4);
        const speed = flowAt(c, fx, Math.max(0, j * gap)).vy;
        const y = j * gap + ((t * speed + hash(j, 79) * gap) % gap);
        if (y >= yMin && y <= yMax) {
          g.moveTo(fx - 0.6, y + 0.5)
            .lineTo(fx, y)
            .lineTo(fx + 0.6, y + 0.5)
            .stroke({ width: 0.1, color: L.foam, alpha: 0.35, join: "round" });
        }
      }
    }

    // Whirlpools: a dark eye with turning foam.
    for (const w of c.whirlpools) {
      if (w.y + w.r < yMin || w.y - w.r > yMax) continue;
      g.circle(w.x, w.y, w.r).fill({ color: L.waterDeep, alpha: 0.55 });
      g.circle(w.x, w.y, w.r * 0.3).fill({ color: L.waterDeep, alpha: 0.6 });
      for (let arm = 0; arm < 3; arm++) {
        const pts: number[] = [];
        for (let i = 0; i <= 14; i++) {
          const rr = w.r * (0.25 + (i / 14) * 0.75);
          const a = arm * ((Math.PI * 2) / 3) + w.spin * (t * 1.6 - i * 0.22);
          pts.push(w.x + rr * Math.sin(a), w.y + rr * Math.cos(a));
        }
        g.poly(pts, false).stroke({ width: 0.18, color: L.foam, alpha: 0.5 });
      }
    }

    // Holes: a dark trough, then a pile of foam that churns.
    for (const h of c.holes) {
      if (h.y < yMin - 2 || h.y > yMax + 2) continue;
      g.rect(h.x0, h.y - 1.4, h.x1 - h.x0, 1.4).fill({ color: L.waterDeep, alpha: 0.6 });
      for (let x = h.x0 + 0.3; x < h.x1; x += 0.7) {
        const wob = Math.sin(t * 6 + x * 2.3) * 0.25;
        g.circle(x, h.y + 0.3 + wob, 0.45 + hash(Math.round(x * 10), Math.round(h.y)) * 0.35).fill({
          color: L.foam,
          alpha: 0.85,
        });
      }
    }

    // Prayer flags across the river at the Kuringhat finish.
    const fy = c.length;
    if (fy > yMin && fy < yMax + 4) {
      const [l, r] = banksAt(c, fy);
      g.moveTo(l - 2, fy)
        .lineTo(r + 2, fy)
        .stroke({ width: 0.08, color: L.text, alpha: 0.8 });
      let i = 0;
      for (let x = l - 1.5; x < r + 1.5; x += 0.9, i++) {
        const sway = Math.sin(t * 3 + i) * 0.12;
        g.poly([x, fy, x + 0.7, fy, x + 0.35 + sway, fy - 0.75]).fill(L.flags[i % L.flags.length]);
      }
    }
  }

  private drawRocks(yMin: number, yMax: number) {
    const L = this.look;
    const g = this.rocks.clear();
    for (const r of this.course!.rocks) {
      if (r.y + r.r < yMin || r.y - r.r > yMax) continue;
      // Pillow of water piling up on the upstream side.
      g.circle(r.x, r.y - r.r * 0.35, r.r * 1.12).fill({ color: L.foam, alpha: 0.35 });
      // Calm eddy behind it, on the downstream side (higher y, up the screen).
      g.ellipse(r.x, r.y + r.r * 1.1, r.r * 0.7, r.r * 0.9).fill({
        color: L.waterDeep,
        alpha: 0.25,
      });
      g.circle(r.x + 0.18, r.y - 0.2, r.r).fill(L.rockShadow);
      g.circle(r.x, r.y, r.r).fill(L.rock);
      // Wet, darker skirt where the water touches.
      g.circle(r.x, r.y, r.r).stroke({
        width: Math.max(0.08, r.r * 0.12),
        color: L.rockShadow,
        alpha: 0.6,
      });
      g.circle(r.x - r.r * 0.25, r.y + r.r * 0.25, r.r * 0.45).fill({
        color: L.rockLight,
        alpha: 0.7,
      });
      g.circle(r.x - r.r * 0.35, r.y + r.r * 0.4, r.r * 0.15).fill({ color: L.foam, alpha: 0.5 });
    }
  }

  private drawOverlay(raft: State, s: State | null) {
    const L = this.look;
    const g = this.overlay.clear();
    if (!s) return;
    const me = this.mySeat;
    // The guide's line, faint, so a new paddler sees where we're going.
    if (s.guide && me !== null && s.paddlers[me]?.inRaft) {
      const dx = s.guide.aimX - raft.x;
      const dy = s.guide.aimY - raft.y;
      const len = Math.hypot(dx, dy);
      for (let d = 3; d < len; d += 1.6) {
        g.circle(raft.x + (dx / len) * d, raft.y + (dy / len) * d, 0.12).fill({
          color: L.aim,
          alpha: 0.55,
        });
      }
    }
    // Reach ring when someone can be pulled in.
    if (s.reach.length > 0) {
      const n = 28;
      for (let i = 0; i < n; i += 2) {
        const a0 = (i / n) * Math.PI * 2 + this.clockT;
        const a1 = ((i + 1) / n) * Math.PI * 2 + this.clockT;
        g.moveTo(raft.x + Math.cos(a0) * PHYS.pullReach, raft.y + Math.sin(a0) * PHYS.pullReach)
          .lineTo(raft.x + Math.cos(a1) * PHYS.pullReach, raft.y + Math.sin(a1) * PHYS.pullReach)
          .stroke({ width: 0.12, color: L.foam, alpha: 0.8 });
      }
    }
  }

  private drawRaft(raft: State) {
    const L = this.look;
    this.raftC.position.set(raft.x, raft.y);
    this.raftC.rotation = -raft.heading;
    const g = this.raftG.clear();
    // Wake behind the raft.
    g.ellipse(0, -2.4, 1.0, 0.8).fill({ color: L.foam, alpha: 0.25 });
    g.roundRect(-1.25, -2.15, 2.5, 4.3, 1.05).fill(L.raftEdge);
    g.roundRect(-1.15, -2.05, 2.3, 4.1, 0.98).fill(L.raft);
    g.roundRect(-0.78, -1.62, 1.56, 3.24, 0.6).fill(L.raftFloor);
    // Thwarts (the cross tubes the crew sit against).
    g.roundRect(-0.85, 0.05, 1.7, 0.28, 0.12).fill(L.raft);
    g.roundRect(-0.85, -1.15, 1.7, 0.28, 0.12).fill(L.raft);
    // Bow marker.
    g.poly([0, 2.05, -0.3, 1.7, 0.3, 1.7]).fill(L.raftEdge);

    const c = this.crew.clear();
    raft.paddlers.forEach((p, seat) => {
      if (!p.inRaft) return;
      const side = sideOf(seat);
      const x = side * 0.78;
      const y = isFront(seat) ? 0.72 : -0.48;
      // Paddle: sweeps from the nose backwards during a stroke (or the other way for a back stroke).
      let sweep = -0.35;
      let blade = 1;
      if (p.since < STROKE_TIME) {
        const k = p.since / STROKE_TIME;
        sweep = this.lastDir[seat] === 1 ? lerp(0.9, -0.9, k) : lerp(-0.9, 0.9, k);
      } else blade = 0.75;
      const reach = 1.25 * blade;
      const bx = x + side * reach * Math.cos(sweep * 0.6);
      const by = y + reach * Math.sin(sweep);
      c.moveTo(x, y).lineTo(bx, by).stroke({ width: 0.1, color: L.paddle });
      c.ellipse(bx + side * 0.08, by, 0.13, 0.28).fill(L.paddle);
      // Paddler: shoulders and helmet.
      c.ellipse(x - side * 0.05, y, 0.36, 0.26).fill(L.raftEdge);
      c.circle(x - side * 0.05, y, 0.24).fill(L.seats[seat]);
      if (seat === this.mySeat)
        c.circle(x - side * 0.05, y, 0.36).stroke({ width: 0.08, color: L.you });
    });
  }

  private drawSwimmers(raft: State) {
    const L = this.look;
    const g = this.swimmers.clear();
    raft.paddlers.forEach((p, seat) => {
      if (p.inRaft) return;
      const pulse = 0.5 + 0.5 * Math.sin(this.clockT * 6 + seat);
      g.circle(p.x, p.y, 0.5 + pulse * 0.25).stroke({ width: 0.08, color: L.foam, alpha: 0.7 });
      g.circle(p.x, p.y, 0.3).fill(L.seats[seat]);
      // Arms waving.
      const a = Math.sin(this.clockT * 8 + seat) * 0.5;
      g.moveTo(p.x - 0.25, p.y)
        .lineTo(p.x - 0.55, p.y + 0.35 + a * 0.2)
        .stroke({ width: 0.09, color: L.foam });
      g.moveTo(p.x + 0.25, p.y)
        .lineTo(p.x + 0.55, p.y + 0.35 - a * 0.2)
        .stroke({ width: 0.09, color: L.foam });
      if (seat === this.mySeat) g.circle(p.x, p.y, 0.95).stroke({ width: 0.1, color: L.you });
    });
  }

  private drawFx(dt: number) {
    const g = this.fx.clear();
    this.particles = this.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      g.circle(p.x, p.y, p.size).fill({ color: p.color, alpha: Math.max(0, p.life / p.max) * 0.9 });
    }
  }

  /** Which section the raft is in now, for the HUD. */
  sectionName(y: number) {
    return this.course ? sectionAt(this.course, y).name : "";
  }
}
