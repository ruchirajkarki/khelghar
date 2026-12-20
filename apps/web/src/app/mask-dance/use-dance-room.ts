"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ClientMessages,
  type Difficulty,
  type JoinOptions,
  ROOM_NAME,
  type TableView,
  type TapMsg,
} from "@khelghar/mask-dance";
/**
 * An online dance-off room on the game server: create one and share the
 * code, or join a friend's. Taps are batched and sent a few times a second.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { withSeatTicket } from "@/lib/game-server";
import { useTableExtras } from "@/lib/use-talk";

const SAVED = "khelghar:mask-dance:seat";
const FLUSH_MS = 150;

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
  if (/full|started/i.test(text)) return "That dance-off is full or has already started.";
  if (code && /not found|invalid|no room|locked/i.test(text)) {
    return `No open dance-off with the code ${code}. Check the code with your friend.`;
  }
  if (/fetch|network|ECONNREFUSED|failed|websocket/i.test(text)) {
    return "Can't reach the game server right now. You can still dance solo or on one screen.";
  }
  return text || "Something went wrong. Try again.";
}

export function useDanceRoom() {
  const [conn, setConn] = useState<Connection>({ status: "idle" });
  const [table, setTable] = useState<TableView | null>(null);
  /** Local time when the latest table arrived, to line up the start. */
  const [receivedAt, setReceivedAt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const roomRef = useRef<Room | null>(null);
  const queue = useRef<TapMsg[]>([]);

  const reset = useCallback(() => {
    setTable(null);
    setConn({ status: "idle" });
  }, []);

  const extras = useTableExtras();
  const attach = useCallback(
    (room: Room) => {
      roomRef.current = room;
      extras.attach(room);
      sessionStorage.setItem(SAVED, room.reconnectionToken);
      setConn({ status: "in-room", dropped: false });
      room.onMessage("table", (t: TableView) => {
        setReceivedAt(Date.now());
        setTable(t);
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
        reset();
      });
    },
    [reset, extras.attach, extras.detach],
  );

  // After a reload, try to get our seat back (once).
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

  // Send taps in small batches.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!queue.current.length || !roomRef.current) return;
      const taps = queue.current.splice(0, 48);
      roomRef.current.send("taps", { taps } satisfies ClientMessages["taps"]);
    }, FLUSH_MS);
    return () => {
      window.clearInterval(id);
      void roomRef.current?.leave();
    };
  }, []);

  const create = useCallback(
    async (name: string, song: string, difficulty: Difficulty) => {
      setConn({ status: "connecting" });
      try {
        const options: JoinOptions = { name, song, difficulty };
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

  const queueTap = useCallback((tap: TapMsg) => {
    queue.current.push(tap);
  }, []);

  const leave = useCallback(() => {
    queue.current = [];
    void roomRef.current?.leave();
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  return {
    voice: extras.voice,
    talk: extras.talk,
    report: extras.report,
    conn,
    table,
    receivedAt,
    notice,
    clearNotice,
    create,
    join,
    send,
    queueTap,
    leave,
  };
}
