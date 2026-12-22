/**
 * Play counts for the admin app (docs/admin.md, "Play counts"). Only for games
 * played in this browser: the game server counts online tables itself.
 * Nothing about the player is sent, and a failed count never bothers them.
 */
export function countPlay(game: string) {
  void fetch("/api/plays", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ game }),
    // Still sent when the player leaves the page right away.
    keepalive: true,
  }).catch(() => {});
}

const sat = new Set<string>();

/** For games you carry on with (a shop, a village): one play per visit, at the first thing you do. */
export function countVisit(game: string) {
  if (sat.has(game)) return;
  sat.add(game);
  countPlay(game);
}
