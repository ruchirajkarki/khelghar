"use client";

import type { Room } from "@colyseus/sdk";
import {
  type CategoryChoice,
  type ClientMessages,
  type JoinOptions,
  ROOM_NAME,
  type RoomView,
} from "@khelghar/quiz";
/**
 * Connection to a quiz room on the game server. Keeps the latest room view,
 * the gap between our clock and the server's (for the countdown), and brings
 * a player back after a reload or a dropped connection.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { withSeatTicket } from "@/lib/game-server";
import { useTableExtras } from "@/lib/use-talk";

const SAVED = "khelghar:quiz:seat";

/** Game server address: NEXT_PUBLIC_GAME_SERVER_URL, or this host on port 2567. */
function gameServerUrl() {
  const fromEnv = process.env.NEXT_PUBLIC_GAME_SERVER_URL;
  if (fromEnv) return fromEnv;
  const secure = window.location.protocol === "https:";
  return `${secure ? "wss" : "ws"}://${window.location.hostname}:2567`;
}

async function sdkClient() {
  const { Client } = await import("@colyseus/sdk");
  return new Client(gameServerUrl());
}

export type Connection =
  | { status: "idle" }
  | { status: "connecting" }
  | { status: "in-room"; dropped: boolean }
  | { status: "error"; message: string };

function friendlyError(e: unknown, code?: string): string {
  const text = e instanceof Error ? e.message : String(e ?? "");
  if (/full/i.test(text)) return "That room is full (8 players).";
  if (code && /not found|invalid|no room|locked/i.test(text)) {
    return `No open quiz with the code ${code}. Check the code with your friend.`;
  }
  if (/fetch|network|ECONNREFUSED|failed/i.test(text)) {
    return "Can't reach the game server right now. Try again in a moment.";
  }
  return text || "Something went wrong. Try again.";
}

export function useQuizRoom() {
  const [conn, setConn] = useState<Connection>({ status: "idle" });
  const [view, setView] = useState<RoomView | null>(null);
  /** Server clock minus ours, in ms. */
  const [skew, setSkew] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const roomRef = useRef<Room | null>(null);

  const extras = useTableExtras();
  const attach = useCallback(
    (room: Room) => {
      roomRef.current = room;
      extras.attach(room);
      sessionStorage.setItem(SAVED, room.reconnectionToken);
      setConn({ status: "in-room", dropped: false });
      room.onMessage("room", (v: RoomView) => {
        setSkew(v.serverNow - Date.now());
        setView(v);
      });
      room.onMessage("oops", ({ text }: { text: string }) => setNotice(text));
      room.onDrop(() => setConn({ status: "in-room", dropped: true }));
      room.onReconnect(() => {
        sessionStorage.setItem(SAVED, room.reconnectionToken);
        setConn({ status: "in-room", dropped: false });
      });
      room.onLeave(() => {
        if (roomRef.current !== room) return;
        roomRef.current = null;
        extras.detach();
        sessionStorage.removeItem(SAVED);
        setView(null);
        setConn({ status: "idle" });
      });
    },
    [extras.attach, extras.detach],
  );

  // After a reload, try to get our place back (once, even under Strict Mode).
  const triedRef = useRef(false);
  useEffect(() => {
    if (triedRef.current) return;
    triedRef.current = true;
    const token = sessionStorage.getItem(SAVED);
    if (!token) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
    setConn({ status: "connecting" });
    sdkClient()
      .then((c) => c.reconnect(token))
      .then(attach)
      .catch(() => {
        sessionStorage.removeItem(SAVED);
        setConn({ status: "idle" });
      });
  }, [attach]);

  useEffect(() => () => void roomRef.current?.leave(), []);

  const create = useCallback(
    async (name: string, category: CategoryChoice) => {
      setConn({ status: "connecting" });
      try {
        const options: JoinOptions = { name, category };
        attach(
          await (await sdkClient()).create(ROOM_NAME, await withSeatTicket(ROOM_NAME, options)),
        );
      } catch (e) {
        setConn({ status: "error", message: friendlyError(e) });
      }
    },
    [attach],
  );

  const join = useCallback(
    async (name: string, code: string) => {
      setConn({ status: "connecting" });
      try {
        const options: JoinOptions = { name };
        attach(await (await sdkClient()).joinById(code, await withSeatTicket(ROOM_NAME, options)));
      } catch (e) {
        setConn({ status: "error", message: friendlyError(e, code) });
      }
    },
    [attach],
  );

  const send = useCallback(
    <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => {
      roomRef.current?.send(type, payload);
    },
    [],
  );

  const leave = useCallback(() => void roomRef.current?.leave(), []);
  const clearNotice = useCallback(() => setNotice(null), []);

  return {
    voice: extras.voice,
    talk: extras.talk,
    report: extras.report,
    conn,
    view,
    skew,
    notice,
    clearNotice,
    create,
    join,
    send,
    leave,
  };
}
