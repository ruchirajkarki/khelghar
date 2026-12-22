import { Container, Graphics } from "pixi.js";

/** Finger travel (px) ignored as a wobble, and the travel that means full speed. */
const DEAD_ZONE = 5;
const FULL_SPEED = 38;
/** Beyond this the stick's centre trails the finger, so turning back is instant. */
const RADIUS = 52;

export interface JoystickCallbacks {
  /** Direction with length 0..1. */
  onMove: (x: number, y: number) => void;
  /** Mouse position as a direction from the centre, when no drag is going on. */
  onHover: (x: number, y: number) => void;
}

/**
 * A stick that appears wherever you put your thumb. It holds on to the finger
 * that started it: other fingers are free to press buttons or touch the arena.
 */
export class Joystick {
  readonly view = new Container();
  private readonly knob = new Graphics();
  private pointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private readonly stop = new AbortController();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: JoystickCallbacks,
  ) {
    const base = new Graphics()
      .circle(0, 0, RADIUS)
      .fill({ color: 0x0f172a, alpha: 0.25 })
      .stroke({ color: 0x22d3ee, width: 2, alpha: 0.55 });
    this.knob
      .circle(0, 0, 22)
      .fill({ color: 0x22d3ee, alpha: 0.65 })
      .stroke({ color: 0xffffff, width: 2, alpha: 0.8 });
    this.view.addChild(base, this.knob);
    this.view.visible = false;

    const opts = { signal: this.stop.signal };
    canvas.addEventListener("pointerdown", this.down, opts);
    canvas.addEventListener("pointermove", this.move, opts);
    canvas.addEventListener("pointerup", this.up, opts);
    canvas.addEventListener("pointercancel", this.up, opts);
    canvas.addEventListener("lostpointercapture", this.up, opts);
    canvas.addEventListener("pointerleave", () => callbacks.onHover(0, 0), opts);
    window.addEventListener("blur", () => this.release(), opts);
  }

  private readonly down = (ev: PointerEvent): void => {
    if (this.pointerId !== null || ev.button !== 0) return;
    ev.preventDefault();
    this.canvas.setPointerCapture(ev.pointerId);
    this.pointerId = ev.pointerId;
    const rect = this.canvas.getBoundingClientRect();
    this.originX = ev.clientX - rect.left;
    this.originY = ev.clientY - rect.top;
    this.view.position.set(this.originX, this.originY);
    this.knob.position.set(0, 0);
    this.view.visible = true;
  };

  private readonly move = (ev: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    if (this.pointerId === null) {
      if (ev.pointerType !== "mouse") return;
      const dx = x - rect.width / 2;
      const dy = y - rect.height / 2;
      const d = Math.hypot(dx, dy);
      this.callbacks.onHover(d > 28 ? dx / d : 0, d > 28 ? dy / d : 0);
      return;
    }
    if (this.pointerId !== ev.pointerId) return;

    let dx = x - this.originX;
    let dy = y - this.originY;
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) {
      this.originX = x - (dx / d) * RADIUS;
      this.originY = y - (dy / d) * RADIUS;
      dx = x - this.originX;
      dy = y - this.originY;
      this.view.position.set(this.originX, this.originY);
    }
    this.knob.position.set(dx, dy);
    if (d <= DEAD_ZONE) {
      this.callbacks.onMove(0, 0);
      return;
    }
    const push = Math.min(1, (d - DEAD_ZONE) / (FULL_SPEED - DEAD_ZONE));
    this.callbacks.onMove((dx / Math.hypot(dx, dy)) * push, (dy / Math.hypot(dx, dy)) * push);
  };

  private readonly up = (ev: PointerEvent): void => {
    if (this.pointerId === ev.pointerId) this.release();
  };

  private release(): void {
    if (this.pointerId === null) return;
    this.pointerId = null;
    this.view.visible = false;
    this.callbacks.onMove(0, 0);
  }

  destroy(): void {
    this.stop.abort();
    this.release();
  }
}
