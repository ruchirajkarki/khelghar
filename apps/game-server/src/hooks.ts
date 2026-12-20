import { INTERNAL_ENABLED, INTERNAL_SECRET, SITE_INTERNAL_URL } from "./config";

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

/** A player reported someone at their table. */
export interface PlayerReport {
  game: string;
  code: string;
  mode: string;
  /** Session id of the person who reported. */
  by: string;
  reporterName: string | null;
  /** From the reporter's seat ticket; null for a guest. */
  reporterUserId: string | null;
  /** Name of the reported player as shown at the table. */
  name: string;
  /** From the reported player's seat ticket; null for a guest or a name we couldn't match. */
  reportedUserId: string | null;
  reason: string;
}

/**
 * Saves the report on the site (POST /api/internal/reports), where the admin
 * area's report queue shows it. Without KHELGHAR_INTERNAL_SECRET it only logs.
 */
export async function onPlayerReported(report: PlayerReport): Promise<void> {
  console.warn(
    `[${report.game} ${report.code}] report on "${report.name}": ${report.reason || "(no reason)"}`,
  );
  if (!INTERNAL_ENABLED) return;
  const res = await fetch(`${SITE_INTERNAL_URL}/api/internal/reports`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${INTERNAL_SECRET}` },
    body: JSON.stringify(report),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`site answered ${res.status}`);
}
