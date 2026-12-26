/** Thumbs, keys and mouse, boiled down to one stick, one camera drag and three buttons. */

export interface Buttons {
  jump: boolean;
  hide: boolean;
}

const KEYS: Record<
  string,
  "up" | "down" | "left" | "right" | "jump" | "hide" | "act" | "lookL" | "lookR" | "pause"
> = {
  KeyW: "up",
  ArrowUp: "up",
  KeyS: "down",
  ArrowDown: "down",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  Space: "jump",
  ShiftLeft: "hide",
  ShiftRight: "hide",
  KeyC: "hide",
  KeyE: "act",
  KeyF: "act",
  Enter: "act",
  KeyQ: "lookL",
  KeyR: "lookR",
  KeyP: "pause",
  Escape: "pause",
};
const REACH = 52;

export class Controls {
  /** The stick, right and up. */
  mx = 0;
  my = 0;
  /** Camera turn since last taken, in radians. */
  dx = 0;
  dy = 0;
  held: Buttons = { jump: false, hide: false };
  private acts = 0;
  /** A tap on the scene, in CSS pixels from its corner. */
  tap: { x: number; y: number } | null = null;
  /** Where the thumb went down, for drawing the stick. */
  stick: { x: number; y: number; kx: number; ky: number } | null = null;
  onPause: () => void = () => {};
  onWake: () => void = () => {};
  enabled = true;
  /** How far a drag turns the camera. */
  speed = 1;
  private keys = new Set<string>();
  private left: number | null = null;
  private right: { id: number; x: number; y: number; far: number; at: number } | null = null;
  private off: (() => void)[] = [];

  constructor(private host: HTMLElement) {
    const on = <K extends keyof HTMLElementEventMap>(
      t: HTMLElement | Window,
      k: K,
      f: (e: HTMLElementEventMap[K]) => void,
      o?: AddEventListenerOptions,
    ) => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(host, "pointerdown", (e) => this.down(e));
    on(window, "pointermove", (e) => this.move(e));
    on(window, "pointerup", (e) => this.up(e));
    on(window, "pointercancel", (e) => this.up(e));
    on(host, "contextmenu", (e) => e.preventDefault());
    on(window, "keydown", (e) => this.key(e, true));
    on(window, "keyup", (e) => this.key(e, false));
    on(window, "blur", () => this.clear());
    // No page scrolling or zooming from a drag that starts on the game.
    on(host, "touchmove", (e) => e.cancelable && e.preventDefault(), { passive: false });
  }

  dispose() {
    for (const f of this.off) f();
    this.off = [];
  }

  clear() {
    this.keys.clear();
    this.left = null;
    this.right = null;
    this.stick = null;
    this.held.jump = false;
    this.held.hide = false;
    this.walk();
  }

  act() {
    this.acts++;
  }

  takeAct(): boolean {
    if (!this.acts) return false;
    this.acts--;
    return true;
  }

  takeLook(): { dx: number; dy: number } {
    const o = { dx: this.dx, dy: this.dy };
    this.dx = 0;
    this.dy = 0;
    return o;
  }

  /** Keyboard camera, called once a frame. */
  frame(dt: number) {
    const k = (this.keys.has("lookR") ? 1 : 0) - (this.keys.has("lookL") ? 1 : 0);
    if (k) this.dx += k * dt * 2.1;
  }

  private key(e: KeyboardEvent, down: boolean) {
    const k = KEYS[e.code];
    if (!k) return;
    const t = e.target as HTMLElement | null;
    const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (typing) return;
    if (k === "pause") {
      if (down && !e.repeat) this.onPause();
      return;
    }
    if (!this.enabled) return;
    // Enter and Space still press a focused button outside the game.
    if (
      t?.tagName === "BUTTON" &&
      !this.host.contains(t) &&
      (e.code === "Enter" || e.code === "Space")
    )
      return;
    e.preventDefault();
    if (down) this.onWake();
    if (k === "act") {
      if (down && !e.repeat) this.act();
      return;
    }
    if (down) this.keys.add(k);
    else this.keys.delete(k);
    if (k === "jump") this.held.jump = down;
    if (k === "hide") this.held.hide = down;
    this.walk();
  }

  private walk() {
    if (this.stick) return;
    const has = (k: string) => (this.keys.has(k) ? 1 : 0);
    const x = has("right") - has("left");
    const y = has("up") - has("down");
    const l = Math.hypot(x, y) || 1;
    this.mx = x / l;
    this.my = y / l;
  }

  private spot(e: PointerEvent) {
    const r = this.host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  }

  private down(e: PointerEvent) {
    this.onWake();
    if (!this.enabled || (e.target as HTMLElement).closest("button, a, input, [data-ui]")) return;
    const p = this.spot(e);
    if (e.pointerType !== "mouse" && p.x < p.w * 0.5 && p.y > p.h * 0.3 && this.left === null) {
      this.left = e.pointerId;
      this.stick = { x: p.x, y: p.y, kx: 0, ky: 0 };
      this.mx = 0;
      this.my = 0;
      return;
    }
    if (!this.right)
      this.right = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, at: e.timeStamp };
  }

  private move(e: PointerEvent) {
    if (e.pointerId === this.left && this.stick) {
      const p = this.spot(e);
      let x = p.x - this.stick.x;
      let y = p.y - this.stick.y;
      const l = Math.hypot(x, y);
      if (l > REACH) {
        // The stick follows a thumb that wanders off.
        this.stick.x += (x / l) * (l - REACH);
        this.stick.y += (y / l) * (l - REACH);
        x = (x / l) * REACH;
        y = (y / l) * REACH;
      }
      this.stick.kx = x;
      this.stick.ky = y;
      const k = Math.min(1, Math.max(0, (Math.min(l, REACH) / REACH - 0.14) / 0.7));
      this.mx = l > 1 ? (x / Math.max(1, Math.min(l, REACH))) * k : 0;
      this.my = l > 1 ? (-y / Math.max(1, Math.min(l, REACH))) * k : 0;
      return;
    }
    const r = this.right;
    if (!r || e.pointerId !== r.id) return;
    const dx = e.clientX - r.x;
    const dy = e.clientY - r.y;
    r.x = e.clientX;
    r.y = e.clientY;
    r.far += Math.abs(dx) + Math.abs(dy);
    if (r.far < 7) return;
    const k = (e.pointerType === "mouse" ? 0.0052 : 0.0074) * this.speed;
    this.dx += dx * k;
    this.dy += dy * k * 0.8;
  }

  private up(e: PointerEvent) {
    if (e.pointerId === this.left) {
      this.left = null;
      this.stick = null;
      this.walk();
      return;
    }
    const r = this.right;
    if (!r || e.pointerId !== r.id) return;
    this.right = null;
    if (r.far < 7 && e.timeStamp - r.at < 400 && e.type === "pointerup") this.tap = this.spot(e);
  }
}
