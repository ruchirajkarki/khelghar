/**
 * What this browser knows about the running match, kept outside React so
 * it can change 20 times a second without re-rendering the page.
 *
 * - The paint grid: the whole grid once (GridSync), then every tick's splats.
 *   Splats are painted with the same function the server uses, so the
 *   grid here matches the server's cell for cell.
 * - Your own runner is predicted: each control tick moves it right away with
 *   the shared movePlayer(); when the server's snapshot says which input it
 *   used last, we start from the server's position and replay the rest.
 * - Everyone else glides smoothly toward their latest server position.
 */
import {
  BARE,
  CELL,
  DT,
  decodeGrid,
  GRID_H,
  GRID_W,
  type GridSync,
  type Input,
  movePlayer,
  paint,
  type RunnerSnap,
  type Snapshot,
  type Team,
} from "@khelghar/holi";

export interface DisplayRunner extends RunnerSnap {
  /** Smoothed position for drawing. */
  dx: number;
  dy: number;
}

export class ClientWorld {
  grid: Uint8Array = new Uint8Array(GRID_W * GRID_H).fill(BARE);
  counts: [number, number] = [0, 0];
  gridTick = -1;
  snap: Snapshot | null = null;
  snapAt = 0;
  mySeat: number | null = null;
  /** Predicted position of your runner. */
  me: { x: number; y: number } | null = null;
  private pending: { seq: number; mx: number; my: number }[] = [];
  display = new Map<number, DisplayRunner>();
  /** Cells changed since the view last looked (indices into grid). */
  dirty: number[] = [];
  fullRepaint = true;
  onSnap: ((s: Snapshot) => void) | null = null;

  setMySeat(seat: number | null) {
    this.mySeat = seat;
  }

  /** Call fn with every new snapshot; returns a function that stops it. */
  listen(fn: (s: Snapshot) => void) {
    this.onSnap = fn;
    return () => {
      if (this.onSnap === fn) this.onSnap = null;
    };
  }

  reset() {
    this.grid.fill(BARE);
    this.counts = [0, 0];
    this.gridTick = -1;
    this.snap = null;
    this.me = null;
    this.pending = [];
    this.display.clear();
    this.dirty = [];
    this.fullRepaint = true;
  }

  applyGrid(sync: GridSync) {
    const { grid, counts } = decodeGrid(sync.grid);
    this.grid = grid;
    this.counts = counts;
    this.gridTick = sync.tick;
    this.fullRepaint = true;
  }

  applySnap(s: Snapshot) {
    if (this.snap && s.tick <= this.snap.tick && s.tick > 5) return;
    if (s.tick > this.gridTick) {
      for (let i = 0; i < s.splats.length; i += 4) {
        const [x, y, r, team] = [
          s.splats[i],
          s.splats[i + 1],
          s.splats[i + 2],
          s.splats[i + 3] as Team,
        ];
        this.markDirty(x, y, r);
        paint(this, x, y, r, team);
      }
    }
    // The server's counts are the truth; ours only lag when a grid is due.
    this.counts = [s.counts[0], s.counts[1]];
    this.snap = s;
    this.snapAt = performance.now();
    this.reconcile(s);
    const seen = new Set<number>();
    for (const r of s.runners) {
      seen.add(r.id);
      const d = this.display.get(r.id);
      if (d) Object.assign(d, r);
      else this.display.set(r.id, { ...r, dx: r.x, dy: r.y });
    }
    for (const id of [...this.display.keys()]) if (!seen.has(id)) this.display.delete(id);
    this.onSnap?.(s);
  }

  private markDirty(x: number, y: number, r: number) {
    const gx0 = Math.max(0, Math.floor((x - r) / CELL)),
      gx1 = Math.min(GRID_W - 1, Math.floor((x + r) / CELL));
    const gy0 = Math.max(0, Math.floor((y - r) / CELL)),
      gy1 = Math.min(GRID_H - 1, Math.floor((y + r) / CELL));
    for (let gy = gy0; gy <= gy1; gy++)
      for (let gx = gx0; gx <= gx1; gx++) this.dirty.push(gy * GRID_W + gx);
  }

  private reconcile(s: Snapshot) {
    const mine = this.mySeat === null ? undefined : s.runners.find((r) => r.id === this.mySeat);
    if (!mine) {
      this.me = null;
      this.pending = [];
      return;
    }
    this.pending = this.pending.filter((p) => p.seq > mine.q);
    let x = mine.x,
      y = mine.y;
    // Dizzy runners stagger by the server's dice: no guessing, just follow.
    if (s.phase === "playing" && mine.d === 0) {
      for (const p of this.pending) ({ x, y } = movePlayer(x, y, p.mx, p.my));
    }
    this.me = { x, y };
  }

  /** You pressed something this control tick: move at once, remember it for the replay. */
  predict(input: Input) {
    const s = this.snap;
    if (!s || this.mySeat === null || !this.me) return;
    const mine = s.runners.find((r) => r.id === this.mySeat);
    if (s.phase !== "playing" || !mine || mine.d > 0) return;
    this.pending.push({ seq: input.seq, mx: input.mx, my: input.my });
    if (this.pending.length > 40) this.pending.shift();
    this.me = movePlayer(this.me.x, this.me.y, input.mx, input.my);
  }

  /** Move drawn positions toward the truth; call once per animation frame. */
  frame(dtSeconds: number) {
    const k = 1 - Math.exp(-dtSeconds * 14);
    for (const d of this.display.values()) {
      const tx = d.id === this.mySeat && this.me ? this.me.x : d.x;
      const ty = d.id === this.mySeat && this.me ? this.me.y : d.y;
      const far = Math.hypot(tx - d.dx, ty - d.dy) > 4;
      // Your own runner follows the prediction closely; others glide.
      const kk = far ? 1 : d.id === this.mySeat ? 1 - Math.exp(-dtSeconds * 30) : k;
      d.dx += (tx - d.dx) * kk;
      d.dy += (ty - d.dy) * kk;
    }
  }

  /** Seconds since the latest snapshot arrived, capped at one tick and a bit. */
  sinceSnap() {
    return Math.min((performance.now() - this.snapAt) / 1000, DT * 3);
  }
}
