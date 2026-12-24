/** One thumb: down is holding on, up is letting go, and where it slides is where you lean. */
import type { Input } from "@khelghar/swingback";

const FULL = 64;

export class Controls {
  readonly input: Input = { hold: false, x: 0, y: 0 };
  private pointer: number | null = null;
  private from = { x: 0, y: 0 };
  private keys = new Set<string>();
  /** Where the thumb went down and is now, for the mark under it. */
  thumb: { x: number; y: number; dx: number; dy: number } | null = null;
  active = false;

  constructor(
    private host: HTMLElement,
    private on: { first(): void; pause(): void },
  ) {
    host.addEventListener("pointerdown", this.down);
    window.addEventListener("pointermove", this.move);
    window.addEventListener("pointerup", this.up);
    window.addEventListener("pointercancel", this.up);
    host.addEventListener("contextmenu", this.no);
    window.addEventListener("keydown", this.key);
    window.addEventListener("keyup", this.unkey);
    window.addEventListener("blur", this.drop);
  }

  private no = (e: Event) => e.preventDefault();

  private down = (e: PointerEvent) => {
    if (!this.active || (e.pointerType === "mouse" && e.button !== 0)) return;
    this.on.first();
    // A second finger takes over: thumbs swap in the air.
    this.pointer = e.pointerId;
    const r = this.host.getBoundingClientRect();
    this.from = { x: e.clientX, y: e.clientY };
    this.thumb = { x: e.clientX - r.left, y: e.clientY - r.top, dx: 0, dy: 0 };
    this.input.hold = true;
    this.input.x = this.input.y = 0;
    e.preventDefault();
  };
  private move = (e: PointerEvent) => {
    if (e.pointerId !== this.pointer || !this.thumb) return;
    const c = (v: number) => Math.max(-1, Math.min(1, v));
    this.input.x = c((e.clientX - this.from.x) / FULL);
    this.input.y = c((this.from.y - e.clientY) / FULL);
    this.thumb.dx = this.input.x * FULL;
    this.thumb.dy = -this.input.y * FULL;
    // Slide past the end and the middle comes along, so turning back answers at once.
    if (Math.abs(e.clientX - this.from.x) > FULL)
      this.from.x = e.clientX - Math.sign(e.clientX - this.from.x) * FULL;
    if (Math.abs(e.clientY - this.from.y) > FULL)
      this.from.y = e.clientY - Math.sign(e.clientY - this.from.y) * FULL;
  };
  private up = (e: PointerEvent) => {
    if (e.pointerId !== this.pointer) return;
    this.pointer = null;
    this.thumb = null;
    this.readKeys();
  };

  private key = (e: KeyboardEvent) => {
    if (!this.active || e.ctrlKey || e.metaKey || e.altKey) return;
    if (
      (e.target as HTMLElement).closest?.("input, select, textarea, button, a") &&
      e.code !== "KeyP"
    )
      return;
    if (e.code === "KeyP" || e.code === "Escape") {
      this.on.pause();
      return;
    }
    if (!MINE.has(e.code)) return;
    e.preventDefault();
    if (e.repeat) return;
    this.on.first();
    this.keys.add(e.code);
    this.readKeys();
  };
  private unkey = (e: KeyboardEvent) => {
    if (this.keys.delete(e.code)) this.readKeys();
  };
  private readKeys() {
    const k = (...c: string[]) => c.some((x) => this.keys.has(x));
    this.input.hold = this.pointer !== null || k("Space", "KeyJ", "Enter");
    if (this.pointer !== null) return;
    this.input.x = (k("ArrowRight", "KeyD") ? 1 : 0) - (k("ArrowLeft", "KeyA") ? 1 : 0);
    this.input.y = (k("ArrowUp", "KeyW") ? 1 : 0) - (k("ArrowDown", "KeyS") ? 1 : 0);
  }

  /** Everything let go. */
  drop = () => {
    this.pointer = null;
    this.thumb = null;
    this.keys.clear();
    this.input.hold = false;
    this.input.x = this.input.y = 0;
  };

  dispose() {
    this.host.removeEventListener("pointerdown", this.down);
    window.removeEventListener("pointermove", this.move);
    window.removeEventListener("pointerup", this.up);
    window.removeEventListener("pointercancel", this.up);
    this.host.removeEventListener("contextmenu", this.no);
    window.removeEventListener("keydown", this.key);
    window.removeEventListener("keyup", this.unkey);
    window.removeEventListener("blur", this.drop);
  }
}
const MINE = new Set([
  "Space",
  "KeyJ",
  "Enter",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "KeyA",
  "KeyD",
  "KeyW",
  "KeyS",
]);
