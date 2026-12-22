import { GAMES } from "@khelghar/platform/games";

/** Games staff can set access for: every real game in the catalogue. */
export const MANAGED_GAMES = GAMES.filter((g) => g.status === "playable");

export const gameName = (slug: string) => MANAGED_GAMES.find((g) => g.slug === slug)?.name ?? slug;

export const MODE_LABEL = { on: "Everyone", groups: "Chosen groups", off: "Switched off" } as const;
export const MODE_HELP = {
  on: "Listed for everyone, guests included.",
  groups:
    "Only members of the groups below (and staff) see and play it. Everyone else gets “No game here”.",
  off: "Nobody but staff can open it. Players see that it is switched off, with your note.",
} as const;
