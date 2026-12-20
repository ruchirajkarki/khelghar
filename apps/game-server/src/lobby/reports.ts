/**
 * Player reports ("report" message from the voice and chat panel), for any
 * room. The shared Lobby uses it; rooms without the lobby call it in onCreate.
 */
import type { Room } from "@colyseus/core";
import { type PlayMode, REPORT_REASON_MAX, type ReportMessage } from "@khelghar/lobby";
import { onPlayerReported } from "../hooks";

export function listenForReports(room: Room, game: string, mode: PlayMode = "private") {
  room.onMessage("report", (client, msg: Partial<ReportMessage>) => {
    const name = typeof msg?.name === "string" ? msg.name.slice(0, 40) : "";
    const reason = typeof msg?.reason === "string" ? msg.reason.slice(0, REPORT_REASON_MAX) : "";
    if (!name) return;
    void onPlayerReported({
      game,
      code: room.roomId,
      mode,
      by: client.sessionId,
      name,
      reason,
    }).catch((e) => console.error("saving report failed", e));
  });
}
