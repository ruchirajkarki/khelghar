/**
 * Thumbs, keys and mouse, turned into one stick and three buttons.
 * Touch: the left side is a stick wherever the thumb lands; the buttons are
 * drawn on the right. Keys: WASD or arrows, J or left click to hit, K or right
 * click for the magnet, space or L to dash.
 */
import type { Input } from "@khelghar/scrapheart";

const REACH = 46;
const DEAD = 7;
export type Button = "swing" | "magnet" | "dash";

const MOVE: Record<string, [number, number]> = {
  ArrowUp: [0, 1],
  KeyW: [0, 1],
  ArrowDown: [0, -1],
  KeyS: [0, -1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};
const PRESS: Record<string, Button> = {
  KeyJ: "swing",
  KeyK: "magnet",
  KeyL: "dash",
  Space: "dash",
  KeyE: "magnet",
  KeyF: "swing",
  ShiftLeft: "dash",
};

export class Controls {
  enabled = false;
  /** Drawn on screen while a thumb is down. */
  stick: { x: number; y: number; dx: number; dy: number } | null = null;
  touch = false;
  private thumb = -1;
  private keys = new Set<string>();
  private down: Record<Button, Set<string>> = {
    swing: new Set(),
    magnet: new Set(),
    dash: new Set(),
  };
  /** A press shorter than a frame still counts once. */
  private tapped = new Set<Button>();
  private stop = new AbortController();

  constructor(
    private host: HTMLElement,
    private onPause: () => void,
  ) {
    const o = { signal: this.stop.signal };
    host.addEventListener("pointerdown", this.press, o);
    host.addEventListener("pointermove", this.move, o);
    for (const e of ["pointerup", "pointercancel"] as const) host.addEventListener(e, this.lift, o);
    window.addEventListener("pointerup", this.lift, o);
    host.addEventListener("contextmenu", (e) => this.enabled && e.preventDefault(), o);
    window.addEventListener("keydown", this.key, o);
    window.addEventListener("keyup", this.unkey, o);
    window.addEventListener("blur", () => this.release(), o);
  }

  private typing(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    return !!t?.closest?.("input, textarea, select, [contenteditable]");
  }

  private key = (e: KeyboardEvent) => {
    if (e.code === "Escape" && this.enabled) {
      e.preventDefault();
      this.onPause();
      return;
    }
    if (!this.enabled || this.typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (MOVE[e.code]) this.keys.add(e.code);
    else if (PRESS[e.code]) {
      if (!e.repeat) this.hold(PRESS[e.code], e.code);
    } else return;
    e.preventDefault();
  };
  private unkey = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (PRESS[e.code]) this.let(PRESS[e.code], e.code);
  };

  hold(b: Button, by: string) {
    if (!this.enabled) return;
    this.down[b].add(by);
    this.tapped.add(b);
  }
  let(b: Button, by: string) {
    this.down[b].delete(by);
  }

  private press = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (e.pointerType === "mouse") {
      this.touch = false;
      this.hold(e.button === 2 ? "magnet" : "swing", `m${e.button}`);
      return;
    }
    this.touch = true;
    if (this.thumb >= 0) return;
    const r = this.host.getBoundingClientRect();
    const x = e.clientX - r.left;
    if (x > r.width * 0.6) return;
    e.preventDefault();
    this.thumb = e.pointerId;
    this.stick = { x, y: e.clientY - r.top, dx: 0, dy: 0 };
    try {
      this.host.setPointerCapture(e.pointerId);
    } catch {
      // The finger has already gone.
    }
  };
  private move = (e: PointerEvent) => {
    if (e.pointerId !== this.thumb || !this.stick) return;
    const r = this.host.getBoundingClientRect();
    const s = this.stick;
    let dx = e.clientX - r.left - s.x;
    let dy = e.clientY - r.top - s.y;
    const l = Math.hypot(dx, dy);
    if (l > REACH) {
      // The stick follows a thumb that wanders.
      const over = 1 - REACH / l;
      s.x += dx * over;
      s.y += dy * over;
      dx -= dx * over;
      dy -= dy * over;
    }
    s.dx = dx;
    s.dy = dy;
  };
  private lift = (e: PointerEvent) => {
    if (e.pointerType === "mouse") {
      this.let(e.button === 2 ? "magnet" : "swing", `m${e.button}`);
      return;
    }
    if (e.pointerId === this.thumb) {
      this.thumb = -1;
      this.stick = null;
    }
  };

  release() {
    this.keys.clear();
    for (const s of Object.values(this.down)) s.clear();
    this.tapped.clear();
    this.thumb = -1;
    this.stick = null;
  }

  /** The state of things this step. `yaw` is the way the camera faces. */
  read(yaw: number, out: Input): Input {
    let x = 0;
    let y = 0;
    if (this.stick) {
      const l = Math.hypot(this.stick.dx, this.stick.dy);
      if (l > DEAD) {
        const k = Math.min(1, (l - DEAD) / (REACH - DEAD - 6)) / l;
        x = this.stick.dx * k;
        y = -this.stick.dy * k;
      }
    }
    for (const c of this.keys) {
      x += MOVE[c][0];
      y += MOVE[c][1];
    }
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    // Screen right is the camera's right, which is -x when it looks along +z.
    out.x = s * y - c * x;
    out.z = c * y + s * x;
    for (const b of ["swing", "magnet", "dash"] as const)
      out[b] = this.down[b].size > 0 || this.tapped.has(b);
    this.tapped.clear();
    return out;
  }

  dispose() {
    this.stop.abort();
  }
}
