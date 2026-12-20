/**
 * Voice chat tickets. The game server knows who sits at which table, so it
 * hands out the LiveKit tokens: only people in a room can talk in it.
 *
 * Needs LIVEKIT_URL (the address browsers use, e.g. wss://voice.khelghar.dev),
 * LIVEKIT_API_KEY and LIVEKIT_API_SECRET. Without them voice is simply off.
 */

import type { PlayMode, VoiceGrant } from "@khelghar/lobby";
import { AccessToken } from "livekit-server-sdk";

const URL = process.env.LIVEKIT_URL ?? "";
const KEY = process.env.LIVEKIT_API_KEY ?? "";
const SECRET = process.env.LIVEKIT_API_SECRET ?? "";

export const voiceConfigured = () => Boolean(URL && KEY && SECRET);

export async function voiceGrant(opts: {
  /** e.g. "rmcs" */
  game: string;
  /** The room's code. */
  code: string;
  /** Stable per player for this room (the Colyseus session id). */
  identity: string;
  name: string;
  mode: PlayMode;
}): Promise<VoiceGrant> {
  if (opts.mode === "solo") return { enabled: false, reason: "solo" };
  if (!voiceConfigured()) return { enabled: false, reason: "not-configured" };
  const token = new AccessToken(KEY, SECRET, {
    identity: opts.identity,
    name: opts.name,
    ttl: "4h",
  });
  token.addGrant({
    room: `${opts.game}-${opts.code}`,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
  });
  return {
    enabled: true,
    url: URL,
    token: await token.toJwt(),
    // Friends talk right away; with strangers everyone starts muted.
    startMuted: opts.mode === "quick",
  };
}

/**
 * For rooms that don't use the shared Lobby: send this player their voice
 * ticket (the "voice" message), like the Lobby does when someone sits down.
 */
export async function sendVoice(
  client: { sessionId: string; send: (type: string, msg: unknown) => void },
  opts: { game: string; code: string; name: string; mode?: PlayMode },
) {
  client.send(
    "voice",
    await voiceGrant({
      game: opts.game,
      code: opts.code,
      identity: client.sessionId,
      name: opts.name,
      mode: opts.mode ?? "private",
    }),
  );
}
