/**
 * Hands to rules. Touch: left thumb is a stick wherever it lands; the right
 * thumb looks round, and the two big buttons can be held and dragged, so one
 * thumb flies or sprays and aims at once. Mouse: look, left to spray, right
 * (or space) to fly. Keyboard alone works too.
 */
import { clamp, type Input, idle } from "@khelghar/high-pressure";

export type Hold = "fly" | "spray" | "whirl" | "toss";
export const STICK = 54;

export interface Settings {
  look: number;
  flipY: boolean;
}

export class Controls {
  readonly input: Input = idle();
  /** For drawing the stick: where it is, or null. */
  stick: { x: number; y: number; dx: number; dy: number } | null = null;
  touch = matchMedia("(pointer: coarse)").matches;
  private keys = new Set<string>();
  private down: Record<Hold, number> = { fly: 0, spray: 0, whirl: 0, toss: 0 };
  private fingers = new Map<
    number,
    { is: "stick" | "look"; x: number; y: number; x0: number; y0: number; what?: Hold }
  >();
  private looked = 0;
  private off: (() => void)[] = [];
  private live = false;
  settings: Settings = { look: 1, flipY: false };
  /** The mouse was let go of (Esc): the game should pause. */
  onLoose: (() => void) | null = null;
  onPause: (() => void) | null = null;

  constructor(private el: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(
      t: Window | Document | HTMLElement,
      k: K,
      f: (e: WindowEventMap[K]) => void,
      o?: AddEventListenerOptions,
    ) => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(window, "keydown", (e) => {
      if (!this.live || e.repeat || (e.target as HTMLElement)?.closest?.("input, select, textarea"))
        return;
      if (e.code === "Escape" || e.code === "KeyP") {
        if (!document.pointerLockElement) this.onPause?.();
        return;
      }
      this.keys.add(e.code);
      if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
    });
    on(window, "keyup", (e) => this.keys.delete(e.code));
    on(window, "blur", () => this.release());
    on(el, "pointerdown", (e) => {
      if (!this.live) return;
      if (e.pointerType === "mouse") {
        this.touch = false;
        if (!document.pointerLockElement) void this.lock();
        if (e.button === 0) this.down.spray = 1;
        if (e.button === 2) this.down.fly = 1;
        if (e.button === 1) this.down.toss = 1;
        e.preventDefault();
        return;
      }
      this.touch = true;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      const left = x < r.width * 0.46;
      const has = [...this.fingers.values()].some((f) => f.is === "stick");
      this.fingers.set(e.pointerId, {
        is: left && !has ? "stick" : "look",
        x: e.clientX,
        y: e.clientY,
        x0: e.clientX,
        y0: e.clientY,
      });
      if (left && !has) this.stick = { x, y: e.clientY - r.top, dx: 0, dy: 0 };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // A finger that is already gone.
      }
      e.preventDefault();
    });
    on(window, "pointermove", (e) => {
      if (!this.live) return;
      if (e.pointerType === "mouse") {
        if (document.pointerLockElement === this.el || e.buttons)
          this.turn(e.movementX, e.movementY, 0.0023);
        return;
      }
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      if (f.is === "stick" && this.stick) {
        let dx = e.clientX - f.x0;
        let dy = e.clientY - f.y0;
        const l = Math.hypot(dx, dy);
        if (l > STICK) {
          // The stick follows a thumb that wanders.
          const over = l - STICK;
          if (over > 26) {
            const k = (over - 26) / l;
            f.x0 += dx * k;
            f.y0 += dy * k;
            this.stick.x += dx * k;
            this.stick.y += dy * k;
          }
          dx *= STICK / l;
          dy *= STICK / l;
        }
        this.stick.dx = dx;
        this.stick.dy = dy;
      } else if (f.is === "look") {
        this.turn(e.clientX - f.x, e.clientY - f.y, 0.0056);
        f.x = e.clientX;
        f.y = e.clientY;
      }
    });
    const up = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        if (e.button === 0) this.down.spray = 0;
        if (e.button === 2) this.down.fly = 0;
        if (e.button === 1) this.down.toss = 0;
        return;
      }
      const f = this.fingers.get(e.pointerId);
      if (f?.is === "stick") this.stick = null;
      if (f?.what) this.down[f.what] = 0;
      this.fingers.delete(e.pointerId);
    };
    on(window, "pointerup", up);
    on(window, "pointercancel", up);
    on(el, "contextmenu", (e) => e.preventDefault());
    const change = () => {
      if (!document.pointerLockElement && this.live && !this.touch) this.onLoose?.();
    };
    document.addEventListener("pointerlockchange", change);
    this.off.push(() => document.removeEventListener("pointerlockchange", change));
  }

  private async lock() {
    try {
      await this.el.requestPointerLock();
    } catch {
      // Not allowed here: dragging still looks round.
    }
  }

  private turn(dx: number, dy: number, k: number) {
    const s = k * this.settings.look;
    this.input.yaw -= dx * s;
    this.input.pitch = clamp(
      this.input.pitch - dy * s * 0.85 * (this.settings.flipY ? -1 : 1),
      -1.4,
      1.25,
    );
    this.looked = 0.6;
  }

  /** A button on the screen was pressed or let go; a dragged button looks round too. */
  press(what: Hold, id: number, x: number, y: number) {
    this.touch = true;
    this.down[what] = 1;
    this.fingers.set(id, { is: "look", x, y, x0: x, y0: y, what });
  }

  /** By finger, not by name: the button under it may have changed from Whirl to Throw. */
  letGo(id: number) {
    const what = this.fingers.get(id)?.what;
    if (what) this.down[what] = 0;
    this.fingers.delete(id);
  }

  start(yaw: number, pitch = -0.08) {
    this.live = true;
    this.input.yaw = yaw;
    this.input.pitch = pitch;
    this.release();
  }

  resume() {
    this.live = true;
    this.release();
  }

  stop() {
    this.live = false;
    this.release();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  release() {
    this.keys.clear();
    this.fingers.clear();
    this.stick = null;
    this.down = { fly: 0, spray: 0, whirl: 0, toss: 0 };
  }

  /** Read everything into `input`. dt is real time. */
  read(dt: number): Input {
    const k = this.keys;
    const has = (...c: string[]) => (c.some((q) => k.has(q)) ? 1 : 0);
    const i = this.input;
    let x = has("KeyD") - has("KeyA");
    let y = has("KeyW") - has("KeyS");
    if (this.stick) {
      const dead = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
      x = dead(this.stick.dx / STICK);
      y = dead(-this.stick.dy / STICK);
      this.looked = Math.max(0, this.looked - dt);
      // Nobody looking round: the view comes round with you.
      if (this.looked <= 0) {
        const back = y < -0.35 ? 0.35 : 1;
        i.yaw -= x * Math.abs(x) * 1.75 * back * dt;
        i.pitch += (-0.1 - i.pitch) * (1 - Math.exp(-0.5 * dt)) * (this.down.spray ? 0 : 1);
      }
    }
    const lx = has("ArrowRight") - has("ArrowLeft");
    const ly = has("ArrowUp") - has("ArrowDown");
    if (lx || ly) {
      i.yaw -= lx * 2.3 * dt * this.settings.look;
      i.pitch = clamp(i.pitch + ly * 1.5 * dt * this.settings.look, -1.4, 1.25);
    }
    i.x = x;
    i.y = y;
    i.fly = !!(this.down.fly || has("Space"));
    i.spray = !!(this.down.spray || has("KeyJ", "Enter"));
    i.whirl = !!(this.down.whirl || has("ShiftLeft", "ShiftRight", "KeyK"));
    i.toss = !!(this.down.toss || has("KeyF", "KeyE", "KeyL"));
    return i;
  }

  dispose() {
    this.stop();
    for (const f of this.off) f();
  }
}
