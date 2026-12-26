/** Things the game says, kept in one place. */
import type { FriendKind, PlaceId, Trick } from "@khelghar/tub-war";

export const TOYS: Record<FriendKind, { name: string; what: string }> = {
  tug: { name: "Button", what: "Tug. No guns. Hard to swamp, and she rams: push her into things." },
  destroyer: { name: "Thimble", what: "Destroyer. A turret that shoots dried peas a long way." },
  popper: { name: "Kettle", what: "Steam launch. Quick and light, a pop gun for close work." },
  fireboat: { name: "Dribble", what: "Fireboat. Hoses pirates full of water, pumps friends dry." },
  sub: {
    name: "Pickle",
    what: "Submarine. Waves pass over her. One slow, heavy torpedo at a time.",
  },
};

export const TRICKS: Record<Trick, string> = {
  "wave-sink": "Sink one with water alone",
  "sky-shot": "Tip a galleon so it fires at the ceiling",
  double: "Sink two within three seconds",
  "surf-ram": "Ram one off the front of a wave",
  "bomb-sink": "Sink one with a bath bomb",
  "drain-sink": "Let the plughole have one",
  "ice-hit": "Hit a pirate with an ice cube",
  "duck-hit": "Bump a pirate with the Duck",
  dry: "Keep every ship nearly dry",
  still: "Use your hand 30 times at most",
};

export const PLACE_ORDER: PlaceId[] = ["bath", "sink", "pool", "barrel", "fountain", "sea"];

export const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
