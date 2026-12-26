/**
 * One thumb does everything: drag to steer, push further to beat (or, nose down,
 * to fold and stoop), tap to clap. The wing button does the last two for a
 * second thumb. Keys: arrows or WASD, space to beat, F or Enter to clap.
 */
import type { Input } from "@khelghar/skyherd";

const WOBBLE = 9;
const DEAD = 5;
/** Full turn here; past the rim she beats. */
const FULL = 46;
const RIM = 60;
const HARD = 57;
const TAP = 230;

interface Press {
  id: number;
  x: number;
  y: number;
  at: number;
  moved: boolean;
}

const KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, 1],
  KeyW: [0, 1],
  ArrowDown: [0, -1],
  KeyS: [0, -1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};

export class Controls {
  /** The stick on screen, while there is one. */
  stick: { x: number; y: number; dx: number; dy: number; hard: boolean } | null = null;
  enabled = false;
  /** Pull back to climb, like a plane. */
  flip = false;
  /** Set by the first real steer, beat and clap, for the lessons. */
  used = { steer: 0, beat: 0, clap: 0 };
  private thumb: Press | null = null;
  private second: Press | null = null;
  private sx = 0;
  private sy = 0;
  private kx = 0;
  private ky = 0;
  private claps = 0;
  private hold = false;
  private wing: { id: number; at: number } | null = null;
  private held = new Set<string>();
  private stop = new AbortController();
  private out: Input = { x: 0, y: 0, beat: false, clap: false };

  constructor(
    private host: HTMLElement,
    private onPause: () => void,
  ) {
    const o = { signal: this.stop.signal };
    host.addEventListener("pointerdown", this.down, o);
    host.addEventListener("pointermove", this.move, o);
    host.addEventListener("pointerup", this.up, o);
    host.addEventListener("pointercancel", this.cancel, o);
    host.addEventListener("contextmenu", (e) => this.enabled && e.preventDefault(), o);
    window.addEventListener("keydown", this.key, o);
    window.addEventListener("keyup", this.unkey, o);
    window.addEventListener("blur", () => this.release(), o);
  }

  /** What the player wants for the next step of `dt` seconds. */
  read(dt: number): Input {
    // Keys ease in, so a tap on an arrow is a nudge.
    let x = 0;
    let y = 0;
    for (const k of this.held) {
      const d = KEYS[k];
      if (!d) continue;
      x += d[0];
      y += d[1];
    }
    const k = Math.min(1, dt * 9);
    this.kx += (Math.max(-1, Math.min(1, x)) - this.kx) * k;
    this.ky += (Math.max(-1, Math.min(1, y)) - this.ky) * k;
    const o = this.out;
    o.x = this.sx || this.kx;
    o.y = (this.sy || this.ky) * (this.flip ? -1 : 1);
    o.beat = this.hold || this.held.has("Space") || (this.stick?.hard ?? false);
    o.clap = this.claps > 0;
    if (this.claps > 0) this.claps--;
    if (Math.hypot(o.x, o.y) > 0.4) this.used.steer += dt;
    if (o.beat) this.used.beat += dt;
    return o;
  }

  private clap() {
    // Two steps on, then off, so the next one counts again.
    this.claps = 2;
    this.used.clap++;
  }

  /** The wing button: hold to beat, tap to clap. Call from pointerdown and pointerup. */
  wingDown(id: number) {
    if (!this.enabled) return;
    this.wing = { id, at: performance.now() };
    this.hold = true;
  }

  wingUp(id: number) {
    if (this.wing?.id !== id) return;
    if (performance.now() - this.wing.at < TAP) this.clap();
    this.wing = null;
    this.hold = false;
  }

  private down = (e: PointerEvent) => {
    if (!this.enabled || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), moved: false };
    if (!this.thumb) this.thumb = p;
    else if (!this.second) {
      this.second = p;
      this.hold = true;
    } else return;
    try {
      this.host.setPointerCapture(e.pointerId);
    } catch {
      // The finger has already gone.
    }
  };

  private move = (e: PointerEvent) => {
    const p = this.thumb;
    if (!p || p.id !== e.pointerId) return;
    let dx = e.clientX - p.x;
    let dy = e.clientY - p.y;
    let d = Math.hypot(dx, dy);
    if (!p.moved) {
      if (d < WOBBLE) return;
      p.moved = true;
    }
    if (d > RIM) {
      // The stick trails the thumb, so turning back is instant.
      p.x = e.clientX - (dx / d) * RIM;
      p.y = e.clientY - (dy / d) * RIM;
      dx = e.clientX - p.x;
      dy = e.clientY - p.y;
      d = RIM;
    }
    const push = Math.max(0, Math.min(1, (d - DEAD) / (FULL - DEAD))) ** 1.25;
    this.sx = d ? (dx / d) * push : 0;
    this.sy = d ? (-dy / d) * push : 0;
    const box = this.host.getBoundingClientRect();
    this.stick = { x: p.x - box.left, y: p.y - box.top, dx, dy, hard: d >= HARD };
  };

  private up = (e: PointerEvent) => {
    if (this.second?.id === e.pointerId) {
      if (performance.now() - this.second.at < TAP) this.clap();
      this.second = null;
      this.hold = this.wing !== null;
    } else if (this.thumb?.id === e.pointerId) {
      if (!this.thumb.moved && performance.now() - this.thumb.at < 420) this.clap();
      this.letGo();
    }
  };

  private cancel = (e: PointerEvent) => {
    if (this.second?.id === e.pointerId) {
      this.second = null;
      this.hold = false;
    } else if (this.thumb?.id === e.pointerId) this.letGo();
  };

  private letGo() {
    this.thumb = null;
    this.stick = null;
    this.sx = this.sy = 0;
  }

  private key = (e: KeyboardEvent) => {
    if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "Escape" || e.code === "KeyP") {
      if (!e.repeat) this.onPause();
      return;
    }
    if (KEYS[e.code]) this.held.add(e.code);
    else if (e.code === "Space") {
      if ((e.target as HTMLElement).closest?.("button")) return;
      this.held.add("Space");
    } else if (e.code === "KeyF" || e.code === "Enter") {
      if ((e.target as HTMLElement).closest?.("button")) return;
      if (!e.repeat) this.clap();
    } else return;
    e.preventDefault();
  };

  private unkey = (e: KeyboardEvent) => {
    this.held.delete(e.code);
  };

  release() {
    this.held.clear();
    this.second = null;
    this.wing = null;
    this.hold = false;
    this.claps = 0;
    this.letGo();
  }

  dispose() {
    this.stop.abort();
    this.release();
  }
}
