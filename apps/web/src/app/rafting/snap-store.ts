/**
 * Snapshots arrive 20 times a second. They go here, not into React state:
 * the river view reads them every frame, and small HUD pieces subscribe.
 */
import type { Snap } from "@khelghar/rafting";

export interface TimedSnap {
  snap: Snap;
  /** performance.now() when it arrived. */
  at: number;
}

export class SnapStore {
  /** Recent snaps, oldest first (a second or so). */
  buffer: TimedSnap[] = [];
  latest: Snap | null = null;
  private listeners = new Set<(s: Snap) => void>();

  push(snap: Snap) {
    const at = performance.now();
    // A new run starts its clock again: drop the old run's snapshots.
    if (this.latest && snap.t < this.latest.t - 0.001) this.buffer = [];
    this.latest = snap;
    this.buffer.push({ snap, at });
    if (this.buffer.length > 30) this.buffer.shift();
    for (const l of this.listeners) l(snap);
  }

  clear() {
    this.buffer = [];
    this.latest = null;
  }

  subscribe = (fn: (s: Snap) => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  get = () => this.latest;
}
