/**
 * Where finished games go, for every game. For now this only logs.
 *
 * Later, to save points to a player's account: have the browser send its
 * Better Auth session token when joining, check it in the room's onAuth by
 * asking the website (GET <site>/api/auth/get-session with that token), keep
 * the user id on the seat, and write the scores to Postgres here. Never trust
 * a user id the browser sends by itself.
 */
export interface FinishedGame {
  /** Room name, e.g. "rmcs". */
  game: string;
  code: string;
  rounds: number;
  players: { seat: number; name: string; kind: "human" | "bot"; score: number }[];
  winners: number[];
}

export async function onGameFinished(result: FinishedGame): Promise<void> {
  console.log(
    `[${result.game} ${result.code}] finished:`,
    result.players.map((p) => `${p.name} ${p.score}`).join(", "),
  );
}
