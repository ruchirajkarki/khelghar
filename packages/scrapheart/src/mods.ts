/** Changes to the rules for daily challenges. */

import type { PieceId } from "./pieces";

export interface Mods {
  /** Damage the player deals and takes, and how much heart the foe has. */
  you: number;
  hurt: number;
  foe: number;
  /** Seconds between a foe's attacks, as a share. */
  pause: number;
  /** What lies about, instead of the place's own junk. */
  deck?: PieceId[];
}

export const NO_MODS: Mods = { you: 1, hurt: 1, foe: 1, pause: 1 };
