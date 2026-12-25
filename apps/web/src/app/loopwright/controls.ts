/** Thumb, mouse and keys, all turned into one stick from -1 to 1. */
export interface Stick {
  x: number;
  y: number;
  twist: boolean;
}

const REACH = 62;

export class Controls {
  /** Where the thumb went down and is now, for drawing; null when nothing is held. */
  thumb: { x0: number; y0: number; x: number; y: number } | null = null;
  used = false;
  invert = false;
  active = false;
  private id = -1;
  private keys = new Set<string>();
  private kx = 0;
  private ky = 0;
  private twist = false;

  constructor(private host: HTMLElement) {
    host.addEventListener("pointerdown", this.down);
    host.addEventListener("pointermove", this.move);
    host.addEventListener("pointerup", this.up);
    host.addEventListener("pointercancel", this.up);
    window.addEventListener("keydown", this.key);
    window.addEventListener("keyup", this.lift);
    window.addEventListener("blur", this.drop);
  }

  private at(e: PointerEvent) {
    const r = this.host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down = (e: PointerEvent) => {
    if (!this.active || this.id >= 0 || (e.pointerType === "mouse" && e.button !== 0)) return;
    this.id = e.pointerId;
    try {
      this.host.setPointerCapture(e.pointerId);
    } catch {
      // The pointer may already be gone.
    }
    const p = this.at(e);
    this.thumb = { x0: p.x, y0: p.y, x: p.x, y: p.y };
    this.used = true;
  };

  private move = (e: PointerEvent) => {
    if (e.pointerId !== this.id || !this.thumb) return;
    const p = this.at(e);
    const t = this.thumb;
    t.x = p.x;
    t.y = p.y;
    // The base trails after a thumb that goes too far, so it always answers at once.
    const dx = t.x - t.x0;
    const dy = t.y - t.y0;
    const d = Math.hypot(dx, dy);
    if (d > REACH * 1.25) {
      t.x0 = t.x - (dx / d) * REACH * 1.25;
      t.y0 = t.y - (dy / d) * REACH * 1.25;
    }
  };

  private up = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return;
    this.id = -1;
    this.thumb = null;
  };

  private key = (e: KeyboardEvent) => {
    if (!this.active || e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      (e.target as HTMLElement | null)?.closest("input, textarea, [role=dialog][aria-modal=true]")
    )
      return;
    const k = e.code;
    if (/^(Arrow(Up|Down|Left|Right)|Key[WASD]|Space|ShiftLeft)$/.test(k)) {
      // A focused button must not be pressed by the corkscrew key.
      e.preventDefault();
      if ((k === "Space" || k === "ShiftLeft") && !e.repeat) this.twist = true;
      else this.keys.add(k);
      this.used = true;
    }
  };

  private lift = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private drop = () => {
    this.keys.clear();
    this.id = -1;
    this.thumb = null;
  };

  /** Pressed on the screen button. */
  press() {
    this.twist = true;
    this.used = true;
  }

  read(to: Stick, dt: number) {
    const on = (...k: string[]) => (k.some((q) => this.keys.has(q)) ? 1 : 0);
    const wx = on("ArrowRight", "KeyD") - on("ArrowLeft", "KeyA");
    const wy = on("ArrowUp", "KeyW") - on("ArrowDown", "KeyS");
    // Keys lean the stick over quickly but not at once, so a tap is a nudge.
    const ease = (a: number, b: number) => b + (a - b) * Math.exp(-(b === 0 ? 16 : 9) * dt);
    this.kx = ease(this.kx, wx);
    this.ky = ease(this.ky, wy);
    let x = this.kx;
    let y = this.ky;
    if (this.thumb) {
      const t = this.thumb;
      const dx = (t.x - t.x0) / REACH;
      const dy = (t.y0 - t.y) / REACH;
      const d = Math.hypot(dx, dy);
      const dead = 0.12;
      const k = d < dead ? 0 : Math.min(1, (d - dead) / (1 - dead)) / d;
      x = dx * k;
      y = dy * k;
    }
    to.x = Math.max(-1, Math.min(1, x));
    to.y = Math.max(-1, Math.min(1, this.invert ? -y : y));
    if (this.twist && this.active) to.twist = true;
    this.twist = false;
  }

  reset() {
    this.drop();
    this.kx = this.ky = 0;
    this.twist = false;
  }

  dispose() {
    const { host } = this;
    host.removeEventListener("pointerdown", this.down);
    host.removeEventListener("pointermove", this.move);
    host.removeEventListener("pointerup", this.up);
    host.removeEventListener("pointercancel", this.up);
    window.removeEventListener("keydown", this.key);
    window.removeEventListener("keyup", this.lift);
    window.removeEventListener("blur", this.drop);
  }
}
