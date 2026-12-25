/**
 * Hands. Keys and mouse, or two thumbs: the left one is a stick wherever it
 * lands, the right one taps to jump, swipes up to grow and down to shrink, and
 * slides sideways to look round. The buttons on screen do the same things.
 */
import { type Input, still } from "@khelghar/big-little";

const KEYS: Record<string, string> = {
  KeyW: "up",
  ArrowUp: "up",
  KeyS: "down",
  ArrowDown: "down",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  Space: "jump",
  KeyE: "grow",
  KeyQ: "shrink",
  KeyR: "grow",
  KeyF: "shrink",
};

interface Finger {
  id: number;
  x: number;
  y: number;
  x0: number;
  y0: number;
  t: number;
  /** What the right thumb turned out to be doing. */
  as: "?" | "look" | "size" | "jump";
}

export interface Stick {
  on: boolean;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export class Controls {
  readonly stick: Stick = { on: false, x: 0, y: 0, dx: 0, dy: 0 };
  touch = false;
  /** Called whenever anything is pressed, for waking the sound. */
  onAny: () => void = () => {};
  onPause: () => void = () => {};
  onLook: (dx: number, dy: number) => void = () => {};
  private down = new Set<string>();
  private jumpHeld = false;
  private jumpTap = 0;
  private button = false;
  private size: -1 | 0 | 1 = 0;
  private left: Finger | null = null;
  private right: Finger | null = null;
  private drag: { id: number; x: number; y: number } | null = null;
  private stop = new AbortController();
  private wheel = 0;
  private wheelAt = 0;

  constructor(private el: HTMLElement) {
    const o = { signal: this.stop.signal };
    window.addEventListener("keydown", this.key, o);
    window.addEventListener("keyup", this.unkey, o);
    window.addEventListener("blur", this.clear, o);
    el.addEventListener("pointerdown", this.press, o);
    el.addEventListener("pointermove", this.move, o);
    el.addEventListener("pointerup", this.lift, o);
    el.addEventListener("pointercancel", this.lift, o);
    el.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    el.addEventListener("wheel", this.roll, { ...o, passive: false });
  }

  clear = () => {
    this.down.clear();
    this.left = this.right = this.drag = null;
    this.jumpHeld = this.button = false;
    this.stick.on = false;
    this.size = 0;
  };

  private key = (e: KeyboardEvent) => {
    if (
      (e.target as HTMLElement | null)?.closest("input, textarea, select, [data-ui]") &&
      e.code !== "Escape"
    )
      return;
    if (e.code === "Escape" || e.code === "KeyP") {
      this.onPause();
      return;
    }
    const k = KEYS[e.code];
    if (!k || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    if (e.repeat) return;
    this.touch = false;
    this.onAny();
    this.down.add(k);
    if (k === "jump") this.jumpHeld = true;
    if (k === "grow") this.size = 1;
    if (k === "shrink") this.size = -1;
  };
  private unkey = (e: KeyboardEvent) => {
    const k = KEYS[e.code];
    if (!k) return;
    this.down.delete(k);
    if (k === "jump") this.jumpHeld = false;
  };

  private roll = (e: WheelEvent) => {
    e.preventDefault();
    // One flick, one size, however many notches the wheel sends.
    if (e.timeStamp - this.wheelAt > 220) this.wheel = 0;
    this.wheelAt = e.timeStamp;
    const was = this.wheel;
    this.wheel += e.deltaY;
    if (Math.abs(this.wheel) > 30 && Math.abs(was) <= 30) this.size = this.wheel < 0 ? 1 : -1;
  };

  private press = (e: PointerEvent) => {
    this.onAny();
    if ((e.target as HTMLElement).closest("[data-ui]")) return;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {}
    const r = this.el.getBoundingClientRect();
    if (e.pointerType === "mouse") {
      this.touch = false;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    this.touch = true;
    const f: Finger = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      t: e.timeStamp,
      as: "?",
    };
    if (e.clientX - r.left < r.width * 0.5 && !this.left) {
      this.left = f;
      Object.assign(this.stick, {
        on: true,
        x: e.clientX - r.left,
        y: e.clientY - r.top,
        dx: 0,
        dy: 0,
      });
    } else if (!this.right) this.right = f;
  };
  private move = (e: PointerEvent) => {
    if (this.drag?.id === e.pointerId) {
      if (e.buttons)
        this.onLook((e.clientX - this.drag.x) * 0.0052, (e.clientY - this.drag.y) * 0.0042);
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      return;
    }
    if (this.left?.id === e.pointerId) {
      const reach = 52;
      let dx = e.clientX - this.left.x0;
      let dy = e.clientY - this.left.y0;
      const d = Math.hypot(dx, dy);
      if (d > reach) {
        // The stick follows a thumb that wanders off.
        this.left.x0 += dx * (1 - reach / d);
        this.left.y0 += dy * (1 - reach / d);
        dx *= reach / d;
        dy *= reach / d;
        const r = this.el.getBoundingClientRect();
        this.stick.x = this.left.x0 - r.left;
        this.stick.y = this.left.y0 - r.top;
      }
      this.stick.dx = dx / reach;
      this.stick.dy = dy / reach;
      return;
    }
    const f = this.right;
    if (f?.id !== e.pointerId) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    f.x = e.clientX;
    f.y = e.clientY;
    const tx = f.x - f.x0;
    const ty = f.y - f.y0;
    if (f.as === "?") {
      if (Math.abs(ty) > 30 && Math.abs(ty) > Math.abs(tx) * 1.3) {
        f.as = "size";
        this.size = ty < 0 ? 1 : -1;
      } else if (Math.abs(tx) > 16 && Math.abs(tx) > Math.abs(ty)) f.as = "look";
    }
    if (f.as === "look") this.onLook(dx * 0.0085, dy * 0.0055);
  };
  private lift = (e: PointerEvent) => {
    if (this.drag?.id === e.pointerId) this.drag = null;
    if (this.left?.id === e.pointerId) {
      this.left = null;
      Object.assign(this.stick, { on: false, dx: 0, dy: 0 });
    }
    const f = this.right;
    if (f?.id === e.pointerId) {
      if (f.as === "?" && e.timeStamp - f.t < 260) this.jumpTap = 9;
      this.right = null;
    }
  };

  /** The on-screen buttons. */
  jump(down: boolean) {
    this.button = down;
    if (down) this.onAny();
  }
  resize(by: -1 | 1) {
    this.size = by;
    this.onAny();
  }

  /** One tick's worth, with "up" pointing away from the eye. */
  read(yaw: number): Input {
    const i = still();
    let x = (this.down.has("right") ? 1 : 0) - (this.down.has("left") ? 1 : 0);
    let y = (this.down.has("down") ? 1 : 0) - (this.down.has("up") ? 1 : 0);
    if (this.stick.on) {
      const d = Math.hypot(this.stick.dx, this.stick.dy);
      const k = d < 0.14 ? 0 : Math.min(1, (d - 0.14) / 0.6) / d;
      x += this.stick.dx * k;
      y += this.stick.dy * k;
    }
    const pad = navigator.getGamepads?.()[0];
    if (pad) {
      if (Math.hypot(pad.axes[0], pad.axes[1]) > 0.2) {
        x += pad.axes[0];
        y += pad.axes[1];
      }
      if (Math.hypot(pad.axes[2] ?? 0, pad.axes[3] ?? 0) > 0.2)
        this.onLook(pad.axes[2] * 0.045, pad.axes[3] * 0.03);
      const [up, dn] = [pad.buttons[5]?.pressed, pad.buttons[4]?.pressed];
      if (up && !this.padWas) this.size = 1;
      if (dn && !this.padWas) this.size = -1;
      this.padWas = !!(up || dn);
    }
    const d = Math.hypot(x, y);
    if (d > 1) {
      x /= d;
      y /= d;
    }
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    i.mx = x * c + y * s;
    i.mz = -x * s + y * c;
    this.jumpTap = Math.max(0, this.jumpTap - 1);
    i.jump = this.jumpHeld || this.button || this.jumpTap > 0 || !!pad?.buttons[0]?.pressed;
    i.size = this.size;
    this.size = 0;
    return i;
  }
  private padWas = false;

  dispose() {
    this.stop.abort();
  }
}
