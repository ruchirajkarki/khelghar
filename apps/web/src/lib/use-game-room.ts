"use client";

import type { Room } from "@colyseus/sdk";
import type { LobbyInfo, VoiceGrant } from "@khelghar/lobby";
/**
 * One connection to a game's table on the game server, for any game.
 * Handles the shared lobby's messages (lobby status, voice ticket, table
 * talk, refusals),
 * brings a player back to their seat after a reload or a dropped
 * connection, and leaves cleanly when the page goes away.
 *
 * The game listens for its own messages in `onAttach`.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { friendlyError, type JoinRequest, joinTable, sdkClient } from "./game-server";
import { useTalk } from "./use-talk";

export type Connection =
  | { status: "idle" }
  | { status: "connecting" }
  | { status: "in-room"; dropped: boolean }
  | { status: "error"; message: string };

export function useGameRoom(
  roomName: string,
  {
    onAttach,
    onLeft,
  }: {
    /** Listen for the game's own messages here. */
    onAttach?: (room: Room) => void;
    /** Clear the game's state here. */
    onLeft?: () => void;
  } = {},
) {
  const saved = `khelghar:${roomName}:seat`;
  const [conn, setConn] = useState<Connection>({ status: "idle" });
  const [lobby, setLobby] = useState<LobbyInfo | null>(null);
  const [voice, setVoice] = useState<VoiceGrant | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const roomRef = useRef<Room | null>(null);
  const talk = useTalk();
  const hooks = useRef({ onAttach, onLeft });
  useEffect(() => {
    hooks.current = { onAttach, onLeft };
  });

  const attach = useCallback(
    (room: Room) => {
      roomRef.current = room;
      sessionStorage.setItem(saved, room.reconnectionToken);
      setConn({ status: "in-room", dropped: false });
      room.onMessage("lobby", (info: LobbyInfo) => setLobby(info));
      room.onMessage("voice", (v: VoiceGrant) => setVoice(v));
      room.onMessage("oops", ({ text }: { text: string }) => setNotice(text));
      talk.attach(room);
      hooks.current.onAttach?.(room);
      room.onDrop(() => setConn({ status: "in-room", dropped: true }));
      room.onReconnect(() => {
        sessionStorage.setItem(saved, room.reconnectionToken);
        setConn({ status: "in-room", dropped: false });
      });
      room.onLeave(() => {
        if (roomRef.current !== room) return;
        roomRef.current = null;
        sessionStorage.removeItem(saved);
        setLobby(null);
        setVoice(null);
        talk.detach();
        hooks.current.onLeft?.();
        setConn({ status: "idle" });
      });
    },
    [saved, talk.attach, talk.detach],
  );

  // After a reload, try to get our seat back (once, even under Strict Mode).
  const triedRef = useRef(false);
  useEffect(() => {
    if (triedRef.current) return;
    triedRef.current = true;
    const token = sessionStorage.getItem(saved);
    if (!token) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
    setConn({ status: "connecting" });
    sdkClient()
      .then((c) => c.reconnect(token))
      .then(attach)
      .catch(() => {
        sessionStorage.removeItem(saved);
        setConn({ status: "idle" });
      });
  }, [attach, saved]);

  // Leave cleanly when the page goes away inside the app.
  useEffect(() => () => void roomRef.current?.leave(), []);

  /** Solo, make a private table, join one by code, or quick play. */
  const enter = useCallback(
    async (req: JoinRequest, options: Record<string, unknown>) => {
      setConn({ status: "connecting" });
      try {
        attach(await joinTable(roomName, req, options));
      } catch (e) {
        setConn({
          status: "error",
          message: friendlyError(e, req.mode === "private" ? req.code : undefined),
        });
      }
    },
    [attach, roomName],
  );

  const send = useCallback((type: string, payload: unknown = {}) => {
    roomRef.current?.send(type, payload);
  }, []);

  const leave = useCallback(() => {
    void roomRef.current?.leave();
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  const report = useCallback(
    (name: string, reason: string) => roomRef.current?.send("report", { name, reason }),
    [],
  );

  return {
    conn,
    lobby,
    voice,
    notice,
    clearNotice,
    enter,
    send,
    leave,
    roomRef,
    /** Table talk: lines, my session id, and say(). */
    talk: { lines: talk.lines, meId: talk.meId, say: talk.say },
    report,
  };
}
