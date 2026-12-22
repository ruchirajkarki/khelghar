import { matchMaker } from "@colyseus/core";
import { INTERNAL_ENABLED, INTERNAL_SECRET, SITE_INTERNAL_URL } from "./config";

/**
 * Where finished games go, for every game: counted on the site (POST
 * /api/internal/plays) for the admin app. Names and scores are only logged.
 *
 * Later, to save points to a player's account: carry the account from the
 * seat ticket (userIdOf) with each player. Never trust a user id the browser
 * sends by itself.
 */
export interface FinishedGame {
  /** Room name, e.g. "rmcs". */
  game: string;
  code: string;
  rounds: number;
  players: { seat: number; name: string; kind: "human" | "bot"; score: number }[];
  winners: number[];
}

/** Never throws: a game must not break because the count failed. */
export async function onGameFinished(result: FinishedGame): Promise<void> {
  console.log(
    `[${result.game} ${result.code}] finished:`,
    result.players.map((p) => `${p.name} ${p.score}`).join(", "),
  );
  const people = result.players.filter((p) => p.kind === "human").length;
  if (!INTERNAL_ENABLED || people === 0) return;
  try {
    // Asked first: the room may close while the site answers.
    const [room] = await matchMaker.query({ roomId: result.code });
    const mode = (room?.metadata as { mode?: string } | undefined)?.mode ?? null;
    await postToSite("/api/internal/plays", { game: result.game, mode, people });
  } catch (e) {
    console.error(`[${result.game} ${result.code}] counting the game failed`, e);
  }
}

async function postToSite(path: string, body: unknown) {
  const res = await fetch(`${SITE_INTERNAL_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${INTERNAL_SECRET}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`site answered ${res.status}`);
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
  await postToSite("/api/internal/reports", report);
}
