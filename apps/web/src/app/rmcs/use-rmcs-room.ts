"use client";

/**
 * Connection to an online Raja Mantri Chor Sipahi table on the game server.
 * Keeps the latest table and chat, and brings a player back to their seat
 * after a page reload or a dropped connection.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Room } from "@colyseus/sdk";
import {
  ROOM_NAME,
  type ChatLine,
  type ClientMessages,
  type JoinOptions,
  type RoundChoice,
  type TableView,
} from "@khelghar/rmcs";

const SAVED = "khelghar:rmcs:seat";

/** Game server address: NEXT_PUBLIC_GAME_SERVER_URL, or this host on port 2567. */
export function gameServerUrl() {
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
  if (/full/i.test(text)) return "That table is full.";
  if (code && /not found|invalid|no room|locked/i.test(text)) {
    return `No open table with the code ${code}. Check the code with your friend.`;
  }
  if (/fetch|network|ECONNREFUSED|failed/i.test(text)) {
    return "Can't reach the game server right now. Try again in a moment.";
  }
  return text || "Something went wrong. Try again.";
}

export function useRmcsRoom() {
  const [conn, setConn] = useState<Connection>({ status: "idle" });
  const [table, setTable] = useState<TableView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const roomRef = useRef<Room | null>(null);

  const attach = useCallback((room: Room) => {
    roomRef.current = room;
    sessionStorage.setItem(SAVED, room.reconnectionToken);
    setConn({ status: "in-room", dropped: false });
    room.onMessage("table", (t: TableView) => setTable(t));
    room.onMessage("chat", (line: ChatLine) => setChat((c) => [...c.slice(-49), line]));
    room.onMessage("chatHistory", (lines: ChatLine[]) => setChat(lines));
    room.onMessage("oops", ({ text }: { text: string }) => setNotice(text));
    room.onDrop(() => setConn({ status: "in-room", dropped: true }));
    room.onReconnect(() => {
      sessionStorage.setItem(SAVED, room.reconnectionToken);
      setConn({ status: "in-room", dropped: false });
    });
    room.onLeave(() => {
      if (roomRef.current !== room) return;
      roomRef.current = null;
      sessionStorage.removeItem(SAVED);
      setTable(null);
      setChat([]);
      setConn({ status: "idle" });
    });
  }, []);

  // After a reload, try to get our seat back (once, even under Strict Mode).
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

  // Leave cleanly when the page goes away inside the app.
  useEffect(() => () => void roomRef.current?.leave(), []);

  const create = useCallback(
    async (name: string, rounds: RoundChoice) => {
      setConn({ status: "connecting" });
      try {
        const options: JoinOptions = { name, rounds };
        attach(await (await sdkClient()).create(ROOM_NAME, options));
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
        attach(await (await sdkClient()).joinById(code, options));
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

  const leave = useCallback(() => {
    void roomRef.current?.leave();
  }, []);

  return { conn, table, chat, notice, clearNotice: () => setNotice(null), create, join, send, leave };
}
