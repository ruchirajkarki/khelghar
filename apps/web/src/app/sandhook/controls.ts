/**
 * One thumb: press and hold anywhere, slide to lean, slide down to haul harder,
 * let go to let go. Or keys: A and D (or arrows) to lean, Space to hold, S to haul.
 */
import type { Hands } from "@khelghar/sandhook";

/** Pixels of slide for a full lean, and for a full haul. */
const LEAN = 62;
const HAUL = 84;

const KEYS: Record<string, "left" | "right" | "hold" | "pull"> = {
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  Space: "hold",
  Enter: "hold",
  KeyS: "pull",
  ArrowDown: "pull",
};

export class Controls implements Hands {
  steer = 0;
  hold = false;
  pull = 0;
  /** Where the thumb is, for the picture of it; null when it's off the glass. */
  thumb: { x: number; y: number; x0: number; y0: number } | null = null;
  touched = false;
  /** Off while a menu is up. */
  active = true;
  onFirst: (() => void) | null = null;
  onPause: (() => void) | null = null;
  private finger: number | null = null;
  private keys = new Set<string>();
  private el: HTMLElement;

  constructor(el: HTMLElement) {
    this.el = el;
    el.addEventListener("pointerdown", this.down);
    el.addEventListener("pointermove", this.move);
    el.addEventListener("pointerup", this.up);
    el.addEventListener("pointercancel", this.up);
    el.addEventListener("contextmenu", this.no);
    window.addEventListener("keydown", this.key);
    window.addEventListener("keyup", this.unkey);
    window.addEventListener("blur", this.drop);
  }

  private no = (e: Event) => e.preventDefault();

  private down = (e: PointerEvent) => {
    if (this.finger !== null || !this.active || e.button > 0) return;
    e.preventDefault();
    this.finger = e.pointerId;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      // The finger is already gone.
    }
    this.thumb = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
    this.touched = e.pointerType !== "mouse";
    this.onFirst?.();
    this.read();
  };

  private move = (e: PointerEvent) => {
    if (e.pointerId !== this.finger || !this.thumb) return;
    const t = this.thumb;
    t.x = e.clientX;
    t.y = e.clientY;
    // The middle follows a long slide, so turning back answers at once.
    t.x0 = Math.max(t.x - LEAN, Math.min(t.x + LEAN, t.x0));
    t.y0 = Math.min(t.y + 14, Math.max(t.y - HAUL, t.y0));
    this.read();
  };

  private up = (e: PointerEvent) => {
    if (e.pointerId !== this.finger) return;
    this.finger = null;
    this.thumb = null;
    this.read();
  };

  private key = (e: KeyboardEvent) => {
    if (e.code === "Escape" || e.code === "KeyP") {
      if (this.active && !e.repeat) this.onPause?.();
      return;
    }
    const k = KEYS[e.code];
    if (!k || !this.active) return;
    const on = document.activeElement;
    if (
      on instanceof HTMLElement &&
      on !== document.body &&
      on.closest("button,a,input,[role=dialog]") &&
      !this.el.contains(on)
    )
      return;
    e.preventDefault();
    this.keys.add(k);
    this.touched = false;
    this.onFirst?.();
    this.read();
  };

  private unkey = (e: KeyboardEvent) => {
    const k = KEYS[e.code];
    if (k) this.keys.delete(k);
    this.read();
  };

  /** Let go of everything: the page lost sight of the hands. */
  drop = () => {
    this.finger = null;
    this.thumb = null;
    this.keys.clear();
    this.read();
  };

  private read() {
    const { thumb: t, keys } = this;
    const key = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
    const slide = t ? (t.x - t.x0) / LEAN : 0;
    // A little stillness in the middle, then gentle, then full.
    const eased =
      Math.abs(slide) < 0.08 ? 0 : Math.sign(slide) * ((Math.abs(slide) - 0.08) / 0.92) ** 1.15;
    this.steer = key || Math.max(-1, Math.min(1, eased));
    this.hold = !!t || keys.has("hold") || keys.has("pull");
    this.pull = keys.has("pull")
      ? 1
      : t
        ? Math.max(0, Math.min(1, (t.y - t.y0) / HAUL))
        : keys.has("hold")
          ? 0.8
          : 0;
  }

  dispose() {
    this.el.removeEventListener("pointerdown", this.down);
    this.el.removeEventListener("pointermove", this.move);
    this.el.removeEventListener("pointerup", this.up);
    this.el.removeEventListener("pointercancel", this.up);
    this.el.removeEventListener("contextmenu", this.no);
    window.removeEventListener("keydown", this.key);
    window.removeEventListener("keyup", this.unkey);
    window.removeEventListener("blur", this.drop);
  }
}
