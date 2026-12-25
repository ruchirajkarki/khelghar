/**
 * The long hose. It runs from the hydrant to your back in straight pulls, bent
 * round whatever is in the way, so going round a chimney really does cost you
 * hose. When there is none left, you swing.
 */
import type { Hit, Solid, Solids } from "./solids";
import { copy, dist, type Vec, vec } from "./vec";

const soft = (s: Solid) => !!s.thin || !!s.moving;

export class Hose {
  /** Where it touches, from the hydrant on. */
  bends: Vec[] = [];
  long = 30;
  /** How much is out. */
  out = 0;
  taut = false;
  private last = vec();
  private hit: Hit = { t: 0, n: vec(), solid: null as unknown as Solid };

  constructor(private solids: Solids) {}

  couple(at: Vec, long: number, tip: Vec) {
    this.bends = [{ ...at }];
    this.long = long;
    copy(this.last, tip);
    this.follow(tip);
  }

  private pinch(from: Vec, tip: Vec): Vec | null {
    const l = dist(from, tip);
    const d = vec((tip.x - from.x) / l, (tip.y - from.y) / l, (tip.z - from.z) / l);
    if (!this.solids.ray(from, d, l, this.hit, soft)) return null;
    const a = this.hit.t;
    d.x = -d.x;
    d.y = -d.y;
    d.z = -d.z;
    const b = this.solids.ray(tip, d, l, this.hit, soft) ? l - this.hit.t : a;
    const t = Math.min(1, Math.max(0, (a + b) / 2 / l));
    // From the old, clear line towards the new, blocked one: stop at the edge.
    const free = vec(
      from.x + (this.last.x - from.x) * t,
      from.y + (this.last.y - from.y) * t,
      from.z + (this.last.z - from.z) * t,
    );
    const bad = vec(
      from.x + (tip.x - from.x) * t,
      from.y + (tip.y - from.y) * t,
      from.z + (tip.z - from.z) * t,
    );
    const m = vec();
    for (let i = 0; i < 7; i++) {
      m.x = (free.x + bad.x) / 2;
      m.y = (free.y + bad.y) / 2;
      m.z = (free.z + bad.z) / 2;
      if (this.solids.blocked(m, 0.07)) copy(bad, m);
      else copy(free, m);
    }
    return free;
  }

  follow(tip: Vec) {
    const b = this.bends;
    // Straighten what no longer touches.
    for (let i = 0; i < 2 && b.length > 1; i++) {
      const p = b[b.length - 2];
      const q = b[b.length - 1];
      const mid = vec((q.x + tip.x) / 2, (q.y + tip.y) / 2, (q.z + tip.z) / 2);
      if (this.solids.clear(p, tip, soft) && this.solids.clear(p, mid, soft)) b.pop();
      else break;
    }
    if (dist(b[b.length - 1], tip) > 0.4 && b.length < 24) {
      const p = this.pinch(b[b.length - 1], tip);
      if (p && dist(p, b[b.length - 1]) > 0.15) b.push(p);
    }
    copy(this.last, tip);
    let out = dist(b[b.length - 1], tip);
    for (let i = 1; i < b.length; i++) out += dist(b[i - 1], b[i]);
    this.out = out;
  }

  /** Keep the tip within reach: moves it and takes away speed that pulls outwards. */
  hold(tip: Vec, v: Vec): boolean {
    const over = this.out - this.long;
    this.taut = over > 0;
    if (over <= 0) return false;
    const a = this.bends[this.bends.length - 1];
    const l = dist(a, tip) || 1;
    const x = (tip.x - a.x) / l;
    const y = (tip.y - a.y) / l;
    const z = (tip.z - a.z) / l;
    const back = Math.min(over, 0.35);
    tip.x -= x * back;
    tip.y -= y * back;
    tip.z -= z * back;
    const w = v.x * x + v.y * y + v.z * z;
    if (w > 0) {
      v.x -= x * w;
      v.y -= y * w;
      v.z -= z * w;
    }
    this.out -= back;
    return true;
  }
}
