/**
 * Player reports ("report" message from the voice and chat panel), for any
 * room. The shared Lobby uses it; rooms without the lobby call it in onCreate.
 */
import type { Room } from "@colyseus/core";
import { type PlayMode, REPORT_REASON_MAX, type ReportMessage } from "@khelghar/lobby";
import { onPlayerReported } from "../hooks";
import { userIdOf } from "../seat-ticket";

/** Who sits where, by session id (the Lobby keeps one; other rooms pass nothing). */
export type Seated = ReadonlyMap<string, { name: string; userId: string | null }>;

/**
 * With `seated`, reports carry the reporter's name and both accounts (from
 * seat tickets); the reported player is matched by the name at the table.
 */
export function listenForReports(
  room: Room,
  game: string,
  mode: PlayMode = "private",
  seated?: Seated,
) {
  room.onMessage("report", (client, msg: Partial<ReportMessage>) => {
    const name = typeof msg?.name === "string" ? msg.name.slice(0, 40) : "";
    const reason = typeof msg?.reason === "string" ? msg.reason.slice(0, REPORT_REASON_MAX) : "";
    if (!name) return;
    const reported = seated
      ? [...seated.entries()].find(([id, p]) => p.name === name && id !== client.sessionId)?.[1]
      : undefined;
    void onPlayerReported({
      game,
      code: room.roomId,
      mode,
      by: client.sessionId,
      reporterName: seated?.get(client.sessionId)?.name ?? null,
      reporterUserId: userIdOf(client),
      name,
      reportedUserId: reported?.userId ?? null,
      reason,
    }).catch((e) => console.error("saving report failed", e));
  });
}
