/**
 * Smooth movement on screen from the server's snapshots.
 *
 * - Everyone else is drawn a little in the past (DELAY ms), sliding between
 *   the two snapshots either side of that moment, so they glide instead of
 *   jumping 20 times a second.
 * - Your own runner moves at once from your own stick (prediction, with the
 *   same movement code as the server), and is gently pulled to where the
 *   server says you are. The server stays the authority on catches.
 */
import {
  DEFAULT_CONFIG,
  getGrid,
  type MapId,
  moveBody,
  type RunnerSnap,
  type Snapshot,
} from "@khelghar/lakhe-chase";

const KEEP = 40;

export interface Pose {
  x: number;
  y: number;
  face: number;
  /** Moving fast enough to swing the legs. */
  moving: boolean;
  snap: RunnerSnap;
}

export class Motion {
  private snaps: Snapshot[] = [];
  /** Table clock minus this browser's clock (smoothed). */
  private offset: number | null = null;
  private delay: number;
  mySeat: number | null = null;
  map: MapId = "square";
  private me: { x: number; y: number; face: number } | null = null;
  private history: { at: number; x: number; y: number }[] = [];
  private stick = { x: 0, y: 0 };
  private localDashUntil = 0;
  private lastFrame = 0;
  private listeners = new Set<(s: Snapshot) => void>();

  constructor(delay = 110) {
    this.delay = delay;
  }

  /** Whose runner to predict, on which map. */
  follow(seat: number | null, map: MapId) {
    this.mySeat = seat;
    this.map = map;
  }

  setDelay(ms: number) {
    this.delay = ms;
  }

  /** Hear every new snapshot (for sounds and effects). */
  onSnap(fn: (s: Snapshot) => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  reset() {
    this.snaps = [];
    this.me = null;
    this.history = [];
    this.offset = null;
  }

  push(s: Snapshot) {
    const local = performance.now();
    const off = s.t - local;
    // Take the smallest offset seen (least delayed), drifting slowly.
    this.offset = this.offset === null ? off : Math.min(off, this.offset + 2);
    this.snaps.push(s);
    if (this.snaps.length > KEEP) this.snaps.shift();
    this.reconcile(s);
    for (const fn of this.listeners) fn(s);
  }

  latest(): Snapshot | null {
    return this.snaps[this.snaps.length - 1] ?? null;
  }

  /** The table clock, as best this browser knows it. */
  tableNow() {
    return performance.now() + (this.offset ?? 0);
  }

  setStick(x: number, y: number) {
    this.stick = { x, y };
  }

  /** You pressed dash: start the speed-up locally too. */
  dashed() {
    const mine = this.mineSnap();
    if (mine && mine.r === 0 && mine.z === 0)
      this.localDashUntil = performance.now() + DEFAULT_CONFIG.dashMs;
  }

  private mineSnap(): RunnerSnap | null {
    const s = this.latest();
    if (!s || this.mySeat === null) return null;
    return s.run.find((r) => r.i === this.mySeat) ?? null;
  }

  private reconcile(s: Snapshot) {
    if (this.mySeat === null) return;
    const server = s.run.find((r) => r.i === this.mySeat);
    if (!server) return;
    if (!this.me || s.ph === "roundOver" || s.ph === "finished") {
      this.me = { x: server.x, y: server.y, face: server.f };
      this.history = [];
      return;
    }
    // Compare with where we were when the server saw us: the closest
    // recent predicted point stands in for that moment.
    let best = { x: this.me.x, y: this.me.y };
    let bestD = Infinity;
    for (const h of this.history) {
      const d = Math.hypot(h.x - server.x, h.y - server.y);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    }
    const ex = server.x - best.x;
    const ey = server.y - best.y;
    if (Math.hypot(server.x - this.me.x, server.y - this.me.y) > 70) {
      this.me = { x: server.x, y: server.y, face: server.f };
      this.history = [];
    } else {
      this.me.x += ex * 0.35;
      this.me.y += ey * 0.35;
    }
  }

  /** Move your own runner for this frame. */
  private predict(now: number) {
    const dt = Math.min(60, Math.max(0, now - (this.lastFrame || now)));
    this.lastFrame = now;
    const mine = this.mineSnap();
    const s = this.latest();
    if (!mine || !s || !this.me) return;
    const movable = (s.ph === "ready" && mine.l === 0) || (s.ph === "chase" && mine.z === 0);
    if (!movable) return;
    if (this.stick.x === 0 && this.stick.y === 0) return;
    const c = DEFAULT_CONFIG;
    let speed = mine.l === 0 ? c.kidSpeed : mine.s ? c.lakheSpeed : c.joinedSpeed;
    if (mine.d > 0 || now < this.localDashUntil) speed *= c.dashBoost;
    const r = mine.l ? c.lakheRadius : c.kidRadius;
    const p = moveBody(
      getGrid(this.map),
      this.me,
      this.stick.x * speed,
      this.stick.y * speed,
      dt,
      r,
    );
    this.me.x = p.x;
    this.me.y = p.y;
    this.me.face = Math.atan2(this.stick.y, this.stick.x);
    this.history.push({ at: now, x: p.x, y: p.y });
    while (this.history.length && now - this.history[0]!.at > 600) this.history.shift();
  }

  /** Where to draw everyone this frame. */
  poses(): Pose[] {
    const now = performance.now();
    this.predict(now);
    const n = this.snaps.length;
    if (!n) return [];
    const t = this.tableNow() - this.delay;
    let a = this.snaps[0]!;
    let b = a;
    for (let i = n - 1; i >= 0; i--) {
      if (this.snaps[i]!.t <= t) {
        a = this.snaps[i]!;
        b = this.snaps[Math.min(n - 1, i + 1)]!;
        break;
      }
    }
    const span = b.t - a.t;
    const k = span > 0 ? Math.max(0, Math.min(1, (t - a.t) / span)) : 1;
    const latest = this.snaps[n - 1]!;
    return latest.run.map((cur) => {
      if (cur.i === this.mySeat && this.me) {
        const moving = cur.z === 0 && (this.stick.x !== 0 || this.stick.y !== 0);
        return { x: this.me.x, y: this.me.y, face: this.me.face, moving, snap: cur };
      }
      const pa = a.run.find((r) => r.i === cur.i) ?? cur;
      const pb = b.run.find((r) => r.i === cur.i) ?? cur;
      const x = pa.x + (pb.x - pa.x) * k;
      const y = pa.y + (pb.y - pa.y) * k;
      const moving = Math.hypot(pb.x - pa.x, pb.y - pa.y) > 0.5 || cur.sx !== 0 || cur.sy !== 0;
      return { x, y, face: pb.f, moving, snap: cur };
    });
  }
}
