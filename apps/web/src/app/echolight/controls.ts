/**
 * One thumb does everything: drag to steer, tap to chirp, press and hold to
 * draw breath and let go to call. A second finger, or the space bar, can do the
 * calling while the first one steers.
 */

/** A press this long starts drawing breath; this much longer and it's a loud call. */
const PRESS = 170;
export const CHARGE = 420;
const WOBBLE = 12;
const DEAD = 7;
const FULL = 42;
const RADIUS = 58;

interface Press {
  id: number;
  x: number;
  y: number;
  at: number;
  steering: boolean;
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
  /** Where to fly, length up to 1, y up. */
  steer = { x: 0, y: 0 };
  /** The stick on screen, while there is one. */
  stick: { x: number; y: number; dx: number; dy: number } | null = null;
  enabled = false;
  private thumb: Press | null = null;
  private second: Press | null = null;
  private space = -1;
  private held = new Set<string>();
  private stop = new AbortController();

  constructor(
    private host: HTMLElement,
    private onVoice: (kind: "chirp" | "call") => void,
    private onPause: () => void,
  ) {
    const opts = { signal: this.stop.signal };
    host.addEventListener("pointerdown", this.down, opts);
    host.addEventListener("pointermove", this.move, opts);
    host.addEventListener("pointerup", this.up, opts);
    host.addEventListener("pointercancel", this.cancel, opts);
    host.addEventListener("contextmenu", (e) => this.enabled && e.preventDefault(), opts);
    window.addEventListener("keydown", this.key, opts);
    window.addEventListener("keyup", this.unkey, opts);
    window.addEventListener("blur", () => this.release(), opts);
  }

  /** How full of breath: 0 not calling, 1 ready for a loud call. */
  get charge(): number {
    const now = performance.now();
    const from = (p: Press | null) => (p && !p.steering ? now - p.at - PRESS : 0);
    const t = Math.max(
      from(this.thumb),
      from(this.second),
      this.space >= 0 ? now - this.space - PRESS : 0,
    );
    return Math.max(0, Math.min(1, t / CHARGE));
  }

  private shout(since: number) {
    this.onVoice(performance.now() - since >= PRESS + CHARGE ? "call" : "chirp");
  }

  private down = (e: PointerEvent) => {
    if (!this.enabled || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const p = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      at: performance.now(),
      steering: false,
    };
    if (!this.thumb) this.thumb = p;
    else if (!this.second) this.second = p;
    else return;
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
    if (!p.steering) {
      if (d < WOBBLE) return;
      p.steering = true;
    }
    if (d > RADIUS) {
      // The stick trails the thumb, so turning back is instant.
      p.x = e.clientX - (dx / d) * RADIUS;
      p.y = e.clientY - (dy / d) * RADIUS;
      dx = e.clientX - p.x;
      dy = e.clientY - p.y;
      d = RADIUS;
    }
    const push = Math.max(0, Math.min(1, (d - DEAD) / (FULL - DEAD)));
    this.steer = d ? { x: (dx / d) * push, y: (-dy / d) * push } : { x: 0, y: 0 };
    const box = this.host.getBoundingClientRect();
    this.stick = { x: p.x - box.left, y: p.y - box.top, dx, dy };
  };

  private up = (e: PointerEvent) => {
    if (this.second?.id === e.pointerId) {
      this.shout(this.second.at);
      this.second = null;
    } else if (this.thumb?.id === e.pointerId) {
      if (!this.thumb.steering) this.shout(this.thumb.at);
      this.letGo();
    }
  };

  private cancel = (e: PointerEvent) => {
    if (this.second?.id === e.pointerId) this.second = null;
    else if (this.thumb?.id === e.pointerId) this.letGo();
  };

  private letGo() {
    this.thumb = null;
    this.stick = null;
    this.byKeys();
  }

  private byKeys() {
    let x = 0;
    let y = 0;
    for (const k of this.held) {
      x += KEYS[k][0];
      y += KEYS[k][1];
    }
    const l = Math.hypot(x, y) || 1;
    this.steer = { x: x / l, y: y / l };
  }

  private key = (e: KeyboardEvent) => {
    if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
    if (KEYS[e.code]) {
      this.held.add(e.code);
      this.byKeys();
    } else if (e.code === "Space") {
      // On a button, the space bar presses the button.
      if ((e.target as HTMLElement).closest?.("button")) return;
      if (this.space < 0) this.space = performance.now();
    } else if (e.code === "Escape" || e.code === "KeyP") {
      if (!e.repeat) this.onPause();
      return;
    } else return;
    e.preventDefault();
  };

  private unkey = (e: KeyboardEvent) => {
    if (this.held.delete(e.code) && !this.thumb?.steering) this.byKeys();
    if (e.code === "Space" && this.space >= 0) {
      if (this.enabled) this.shout(this.space);
      this.space = -1;
    }
  };

  release() {
    this.held.clear();
    this.second = null;
    this.space = -1;
    this.letGo();
  }

  dispose() {
    this.stop.abort();
    this.release();
  }
}
