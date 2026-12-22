import { FIXED_DT, PLAYER_FACTION_ID } from "./levels";
import { predictCommander } from "./sim";
import type { MatchState, PlayerInput, Unit } from "./types";

/** Bigger surprises than this (px) are teleports, shown at once. */
const SNAP = 90;
/** How fast (per second) small prediction errors fade out. */
const SETTLE = 14;

/**
 * Smooth on-screen path for the player's Commander.
 *
 * The rules run 20 steps a second. Drawing the Commander between the last two
 * steps is smooth but always a step late, which feels like steering through
 * syrup. This draws it between the current step and the next one, worked out
 * with the same movement formula and the live input. When the real step lands
 * somewhere else (an enemy shoved you, you turned mid-step) the difference is
 * blended away instead of jumping.
 */
export class CommanderMotion {
  private offX = 0;
  private offY = 0;
  private next: { x: number; y: number } | null = null;
  private lastAlpha = 0;
  private unitId = -1;

  private commander(m: MatchState): Unit | undefined {
    return m.units.find((u) => u.isCommander && u.factionId === PLAYER_FACTION_ID);
  }

  /** Run one sim step through this, so it can compare guess and result. */
  step(m: MatchState, input: PlayerInput, run: () => void): void {
    const before = this.commander(m);
    const guess = before && predictCommander(m, before, input, FIXED_DT);
    if (guess && this.next) this.shift(guess);
    run();
    const after = this.commander(m);
    if (guess && after && after.id === before.id) {
      this.offX += guess.x - after.x;
      this.offY += guess.y - after.y;
    }
    this.next = null;
    this.lastAlpha = 0;
  }

  /** Where to draw the Commander, or null while there is none. */
  position(
    m: MatchState,
    input: PlayerInput,
    alpha: number,
    dt: number,
  ): { x: number; y: number } | null {
    const u = this.commander(m);
    if (!u) {
      this.next = null;
      return null;
    }
    const next = predictCommander(m, u, input, FIXED_DT);
    if (this.unitId !== u.id || Math.hypot(this.offX, this.offY) > SNAP) {
      this.unitId = u.id;
      this.offX = 0;
      this.offY = 0;
    } else if (this.next) this.shift(next);
    this.next = next;
    this.lastAlpha = alpha;
    const fade = Math.exp(-dt * SETTLE);
    this.offX *= fade;
    this.offY *= fade;
    return {
      x: u.x + (next.x - u.x) * alpha + this.offX,
      y: u.y + (next.y - u.y) * alpha + this.offY,
    };
  }

  /** The input changed the guess: keep the drawn point where it is. */
  private shift(to: { x: number; y: number }): void {
    if (!this.next) return;
    this.offX += (this.next.x - to.x) * this.lastAlpha;
    this.offY += (this.next.y - to.y) * this.lastAlpha;
  }
}
