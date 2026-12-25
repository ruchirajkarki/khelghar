import type { BeastId, Trick } from "./beasts";
import type { V3 } from "./maths";

/** Things that happened this step, for the picture, the sound and the words. */
export type RideEvent =
  | { type: "throw" }
  | { type: "hook"; far: number }
  | { type: "miss" }
  | { type: "drop"; tension: number; speed: number }
  | { type: "snap" }
  | { type: "hop"; power: number }
  | { type: "land"; clean: number; hard: number; air: number }
  | { type: "trick"; name: string; points: number; air: number }
  | { type: "crash"; why: "land" | "post" | "wave" | "bolt" }
  | { type: "bump"; hard: number }
  | { type: "warn"; beast: number }
  | { type: "dive"; beast: number }
  | { type: "breach"; beast: number }
  | { type: "leap"; beast: number }
  | { type: "splash"; beast: number; hard: number }
  | { type: "winded"; beast: number }
  | { type: "vault" }
  | { type: "aboard" }
  | { type: "tell"; trick: Trick; side: number }
  | { type: "act"; trick: Trick; side: number }
  | { type: "thrown" }
  | { type: "grab"; spike: number }
  | { type: "clench" }
  | { type: "slip" }
  | { type: "spike"; spike: number; left: number }
  | { type: "freed" }
  | { type: "glory"; quality: number }
  | { type: "call"; beast: BeastId }
  | { type: "mount" }
  | { type: "past"; kind: string }
  | { type: "hit"; kind: string }
  | { type: "dismount" }
  | { type: "flag"; run: number }
  | { type: "relic"; id: string }
  | { type: "raider"; at: V3 }
  | { type: "cutter" }
  | { type: "cut" }
  | { type: "capsize"; at: V3; iron: number }
  | { type: "bolt"; at: V3 }
  | { type: "mark"; at: V3 }
  | { type: "quake" }
  | { type: "great"; n: number }
  | { type: "wake" }
  | { type: "done" };
