/**
 * What one player may see of a game. The server sends each player only
 * this; bots get the same view as a person in their seat.
 */

import type { GameView, PropView } from "./protocol";
import { type GameState, hidersLeft, seekerOf, totalRounds } from "./rules";

const seatOf = (id: string) => Number(id);

/** `playerId` null is a watcher: treated like the seeker (sees no hiders). */
export function viewFor(g: GameState, playerId: string | null): GameView {
  const seekerId = seekerOf(g);
  const isSeeker = playerId === seekerId;
  const mine = playerId === null ? undefined : g.hiders.find((h) => h.id === playerId);
  const role = isSeeker ? "seeker" : mine ? "hider" : "watcher";
  const onHiderSide = role === "hider";
  const over = g.phase === "roundOver" || g.phase === "finished";
  const blind = !onHiderSide && !over && g.phase === "hiding";

  const props: PropView[] = [];
  if (!blind) {
    for (const [spot, kind] of Object.entries(g.decoys)) props.push({ spot: Number(spot), kind });
    for (const h of g.hiders) {
      if (h.found || h.spot === null || h.kind === null) continue;
      // The seeker gets a plain prop: same shape as a decoy, no hint who is inside.
      props.push(
        onHiderSide || over
          ? { spot: h.spot, kind: h.kind, who: seatOf(h.id) }
          : { spot: h.spot, kind: h.kind },
      );
    }
    props.sort((a, b) => a.spot - b.spot);
  }

  const r = g.lastResult;
  return {
    round: g.round,
    totalRounds: totalRounds(g),
    phase: g.phase,
    seekerSeat: seatOf(seekerId),
    role,
    props,
    rustles: blind ? [] : g.rustles,
    misses: g.guesses.filter((x) => !x.hit).map((x) => x.spot),
    finds: g.hiders
      .filter((h) => h.found && h.spot !== null && h.kind !== null)
      .map((h) => ({ spot: h.spot!, kind: h.kind!, seat: seatOf(h.id), at: h.foundAt ?? 0 })),
    hidersLeft: hidersLeft(g),
    hidersTotal: g.hiders.length,
    hideEndsAt: g.hideEndsAt,
    seekStartedAt: g.seekStartedAt,
    seekEndsAt: g.seekEndsAt,
    me: mine
      ? { spot: mine.spot, kind: mine.kind, found: mine.found, nextSneakAt: mine.nextSneakAt }
      : null,
    scores: g.players.map((p) => p.score),
    lastResult:
      over && r
        ? {
            seekerSeat: seatOf(r.seekerId),
            allFound: r.allFound,
            points: g.players.map((p) => r.points[p.id] ?? 0),
            hiders: r.hiders.map((h) => ({
              seat: seatOf(h.id),
              spot: h.spot,
              kind: h.kind,
              found: h.found,
            })),
          }
        : null,
  };
}
