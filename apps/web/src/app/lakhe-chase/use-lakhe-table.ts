"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ChatLine,
  type ClientMessages,
  type JoinOptions,
  LakheTable,
  ROOM_NAME,
  type Settings,
  type Snapshot,
  type TableView,
} from "@khelghar/lakhe-chase";
/**
 * A Lakhe chase table, either:
 * - online: a room on the game server (private room by code, or quick play),
 *   through the shared useGameRoom (connecting, reconnecting, lobby, voice), or
 * - local: the same table logic running in this browser, you against bots,
 *   for solo play with no server and no lag.
 * Both feed the same Motion with snapshots and give the screens the same
 * table view, chat and send().
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay } from "@/lib/count-play";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";
import { Motion } from "./motion";

const LOCAL_ID = "me";

export function useLakheTable() {
  const [table, setTable] = useState<TableView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [local, setLocal] = useState(false);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const localRef = useRef<LakheTable | null>(null);
  const [motion] = useState(() => new Motion());

  const onAttach = useCallback(
    (room: Room) => {
      motion.reset();
      motion.setDelay(110);
      room.onMessage("table", (t: TableView) => setTable(t));
      room.onMessage("snap", (s: Snapshot) => motion.push(s));
      room.onMessage("chat", (line: ChatLine) => setChat((c) => [...c.slice(-49), line]));
      room.onMessage("chatHistory", (lines: ChatLine[]) => setChat(lines));
    },
    [motion],
  );
  const onLeft = useCallback(() => {
    setTable(null);
    setChat([]);
  }, []);

  const room = useGameRoom(ROOM_NAME, { onAttach, onLeft });

  // Stop a local game when the page goes away.
  useEffect(() => () => localRef.current?.dispose(), []);

  const playLocal = useCallback(
    (name: string, settings: Partial<Settings>) => {
      localRef.current?.dispose();
      motion.reset();
      // The local table's snapshots arrive with no network delay.
      motion.setDelay(55);
      let t: LakheTable | null = null;
      const push = () => t && setTable(t.viewFor(LOCAL_ID));
      t = new LakheTable(
        {
          now: () => performance.now(),
          later: (ms, fn) => {
            const id = window.setTimeout(fn, ms);
            return () => window.clearTimeout(id);
          },
          rng: Math.random,
          changed: push,
          snap: (s) => motion.push(s),
          chat: (line) => setChat((c) => [...c.slice(-49), line]),
          oops: (_id, text) => setLocalNotice(text),
          finished: () => countPlay("lakhe-chase"),
        },
        { code: "SOLO", settings },
      );
      localRef.current = t;
      setChat([]);
      t.join(LOCAL_ID, name);
      setLocal(true);
      t.handle(LOCAL_ID, "start", {});
      push();
    },
    [motion],
  );

  const enter = useCallback(
    (req: JoinRequest, name: string, settings: Partial<Settings>) => {
      if (req.mode === "solo") return playLocal(name, settings);
      const options: JoinOptions = { name, settings };
      return room.enter(req, { ...options });
    },
    [room, playLocal],
  );

  const send = useCallback(
    <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => {
      if (localRef.current) localRef.current.handle(LOCAL_ID, type, payload);
      else room.send(type, payload);
    },
    [room],
  );

  const leave = useCallback(() => {
    if (localRef.current) {
      localRef.current.dispose();
      localRef.current = null;
      setLocal(false);
      setTable(null);
      setChat([]);
      motion.reset();
      return;
    }
    room.leave();
  }, [room, motion]);

  return {
    conn: local ? ({ status: "in-room", dropped: false } as const) : room.conn,
    local,
    lobby: room.lobby,
    voice: room.voice,
    table,
    chat,
    motion,
    notice: local ? localNotice : room.notice,
    clearNotice: local ? () => setLocalNotice(null) : room.clearNotice,
    enter,
    send,
    startWithBots: () => room.send("startWithBots", {}),
    report: (name: string, reason: string) => room.send("report", { name, reason }),
    leave,
  };
}
