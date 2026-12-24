/** Stick, keys and buttons. Hold anywhere to drive; where you pull is where the nose goes. */
import type { Input } from "@khelghar/burrowbound";

export type Press = "hard" | "back" | "tool" | "go";

export class Controls {
  private readonly keys = new Set<string>();
  private readonly held = new Set<Press>();
  private stick: { id: number; x: number; y: number; mouse: boolean } | null = null;
  private pull: [number, number] = [0, 0];
  private steer: [number, number] = [0, 0];
  /** Where the thumb went down and where it is now, for drawing the stick. */
  thumb: { x: number; y: number; dx: number; dy: number } | null = null;
  flip = false;
  enabled = false;
  onKey: ((k: string) => void) | null = null;
  onFirst: (() => void) | null = null;
  private used = false;

  constructor(private readonly pad: HTMLElement) {
    pad.addEventListener("pointerdown", this.down);
    window.addEventListener("pointermove", this.move);
    window.addEventListener("pointerup", this.up);
    window.addEventListener("pointercancel", this.up);
    window.addEventListener("keydown", this.key);
    window.addEventListener("keyup", this.keyUp);
    window.addEventListener("blur", this.release);
    pad.addEventListener("contextmenu", this.menu);
  }
  private menu = (e: Event) => e.preventDefault();
  private first() {
    if (this.used) return;
    this.used = true;
    this.onFirst?.();
  }
  private down = (e: PointerEvent) => {
    if (this.stick || !this.enabled) return;
    if (e.pointerType === "mouse" && e.button === 2) {
      this.held.add("tool");
      return;
    }
    if (e.button !== 0) return;
    this.first();
    const b = this.pad.getBoundingClientRect();
    this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, mouse: e.pointerType === "mouse" };
    this.pull = [0, 0];
    if (!this.stick.mouse)
      this.thumb = { x: e.clientX - b.left, y: e.clientY - b.top, dx: 0, dy: 0 };
    this.move(e);
  };
  private move = (e: PointerEvent) => {
    const s = this.stick;
    if (!s || e.pointerId !== s.id) return;
    if (s.mouse) {
      // Steer towards the pointer, measured from the middle of the picture.
      const b = this.pad.getBoundingClientRect();
      const r = Math.min(b.width, b.height) * 0.42;
      this.pull = [
        soft((e.clientX - b.left - b.width / 2) / r),
        soft(-(e.clientY - b.top - b.height * 0.52) / r),
      ];
      return;
    }
    const R = 58;
    let dx = e.clientX - s.x;
    let dy = e.clientY - s.y;
    const l = Math.hypot(dx, dy);
    if (l > R) {
      // The stick follows a thumb that wanders off, so turning back is always quick.
      s.x += (dx / l) * (l - R);
      s.y += (dy / l) * (l - R);
      dx *= R / l;
      dy *= R / l;
    }
    this.pull = [soft(dx / R), soft(-dy / R)];
    if (this.thumb) {
      const b = this.pad.getBoundingClientRect();
      this.thumb = { x: s.x - b.left, y: s.y - b.top, dx, dy };
    }
  };
  private up = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button === 2) this.held.delete("tool");
    if (!this.stick || e.pointerId !== this.stick.id) return;
    this.stick = null;
    this.thumb = null;
    this.pull = [0, 0];
  };
  private key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
    if (!e.repeat) this.onKey?.(e.code);
    if (!this.enabled) return;
    // A focused button keeps Space and Enter for itself only outside play.
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    this.keys.add(e.code);
    this.first();
  };
  private keyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
  release = () => {
    this.keys.clear();
    this.held.clear();
    this.stick = null;
    this.thumb = null;
    this.pull = [0, 0];
  };
  set(p: Press, on: boolean) {
    if (on) {
      this.held.add(p);
      this.first();
    } else this.held.delete(p);
  }
  isHeld(p: Press) {
    return this.held.has(p);
  }

  read(dt: number): Input {
    const k = this.keys;
    const has = (...c: string[]) => c.some((x) => k.has(x));
    const kx = (has("ArrowRight", "KeyD") ? 1 : 0) - (has("ArrowLeft", "KeyA") ? 1 : 0);
    const ky = (has("ArrowUp", "KeyR") ? 1 : 0) - (has("ArrowDown", "KeyV") ? 1 : 0);
    const x = Math.max(-1, Math.min(1, this.pull[0] + kx));
    const y = Math.max(-1, Math.min(1, (this.pull[1] + ky) * (this.flip ? -1 : 1)));
    const e = Math.min(1, dt * 14);
    this.steer = [this.steer[0] + (x - this.steer[0]) * e, this.steer[1] + (y - this.steer[1]) * e];
    if (!this.enabled) return { steer: [0, 0], go: false, back: false, hard: false, tool: false };
    const hard = this.held.has("hard") || has("Space", "ShiftLeft", "ShiftRight");
    const back = this.held.has("back") || has("KeyS");
    return {
      steer: [this.steer[0], this.steer[1]],
      go: !back && (!!this.stick || has("KeyW", "Enter") || this.held.has("go")),
      back,
      hard: hard && !back,
      tool: this.held.has("tool") || has("KeyE", "KeyF"),
    };
  }
  dispose() {
    this.pad.removeEventListener("pointerdown", this.down);
    this.pad.removeEventListener("contextmenu", this.menu);
    window.removeEventListener("pointermove", this.move);
    window.removeEventListener("pointerup", this.up);
    window.removeEventListener("pointercancel", this.up);
    window.removeEventListener("keydown", this.key);
    window.removeEventListener("keyup", this.keyUp);
    window.removeEventListener("blur", this.release);
  }
}
/** A little slack in the middle, then finer near it than at the edge. */
const soft = (x: number) => {
  const a = Math.min(1, Math.abs(x));
  if (a < 0.1) return 0;
  const k = (a - 0.1) / 0.9;
  return Math.sign(x) * k ** 1.35;
};
