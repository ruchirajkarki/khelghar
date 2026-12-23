import { GRAB_KEY, JUMP_KEY, LEFT, RIGHT } from "@khelghar/five-of-me";

/** Keyboard keys, by position on the board, so other layouts work too. */
export const KEYS: Record<string, number> = {
  ArrowLeft: LEFT,
  KeyA: LEFT,
  ArrowRight: RIGHT,
  KeyD: RIGHT,
  ArrowUp: JUMP_KEY,
  KeyW: JUMP_KEY,
  Space: JUMP_KEY,
  KeyE: GRAB_KEY,
  KeyX: GRAB_KEY,
  ShiftLeft: GRAB_KEY,
  ShiftRight: GRAB_KEY,
};

/** Which keys are down, from the keyboard and from any number of fingers. */
export class Held {
  private from = new Map<string, number>();
  /** Pressed and let go between two frames: still counts once. */
  private taps = 0;

  down(source: string, key: number) {
    this.from.set(source, key);
    this.taps |= key;
  }
  up(source: string) {
    this.from.delete(source);
  }
  clear() {
    this.from.clear();
    this.taps = 0;
  }
  /** The keys for the next step. */
  read(): number {
    let keys = this.taps;
    this.taps = 0;
    for (const k of this.from.values()) keys |= k;
    return keys;
  }
}
