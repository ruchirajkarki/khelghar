"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ChatLine,
  type ClientMessages,
  type Grade,
  type JoinOptions,
  RaftTable,
  ROOM_NAME,
  type Snap,
  type TableView,
} from "@khelghar/rafting";
/**
 * A raft, either:
 * - online: a table on the game server, through the shared lobby
 *   (a private raft with a code, or quick play with strangers), or
 * - solo: the same table running right here in the browser, you and 3 bot
 *   paddlers. No server and no lag, which matters in a real-time game.
 * Both give the screens the same table view, snapshots, chat and send().
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay } from "@/lib/count-play";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";
import { SnapStore } from "./snap-store";

const LOCAL_ID = "me";

export type Connection =
  | { status: "idle" }
  | { status: "connecting" }
  | { status: "in-room"; mode: "online" | "local"; dropped: boolean }
  | { status: "error"; message: string };

export function useRaftTable() {
  const [table, setTable] = useState<TableView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [store] = useState(() => new SnapStore());
  const localRef = useRef<RaftTable | null>(null);
  const [local, setLocal] = useState(false);

  const onAttach = useCallback(
    (room: Room) => {
      store.clear();
      room.onMessage("table", (t: TableView) => setTable(t));
      room.onMessage("snap", (s: Snap) => store.push(s));
      room.onMessage("chat", (line: ChatLine) => setChat((c) => [...c.slice(-49), line]));
      room.onMessage("chatHistory", (lines: ChatLine[]) => setChat(lines));
    },
    [store],
  );
  const onLeft = useCallback(() => {
    setTable(null);
    setChat([]);
    store.clear();
  }, [store]);

  const online = useGameRoom(ROOM_NAME, { onAttach, onLeft });
  const { enter: enterOnline, send: sendOnline, leave: leaveOnline } = online;

  useEffect(() => () => localRef.current?.dispose(), []);

  const playLocal = useCallback(
    (name: string, grade: Grade) => {
      localRef.current?.dispose();
      store.clear();
      let t: RaftTable | null = null;
      const push = () => t && setTable(t.viewFor(LOCAL_ID));
      t = new RaftTable(
        {
          now: () => Date.now(),
          every: (ms, fn) => {
            const id = window.setInterval(fn, ms);
            return () => window.clearInterval(id);
          },
          later: (ms, fn) => {
            const id = window.setTimeout(fn, ms);
            return () => window.clearTimeout(id);
          },
          rng: Math.random,
          changed: push,
          snap: (s) => store.push(s),
          chat: (line) => setChat((c) => [...c.slice(-49), line]),
          oops: (_id, text) => setLocalNotice(text),
          finished: () => countPlay("rafting"),
        },
        { code: "SOLO", grade },
      );
      localRef.current = t;
      setChat([]);
      t.join(LOCAL_ID, name);
      setLocal(true);
      t.startRun();
      push();
    },
    [store],
  );

  /** Solo plays here in the browser; the other ways in go to the server. */
  const enter = useCallback(
    (req: JoinRequest, name: string, grade: Grade) => {
      if (req.mode === "solo") return playLocal(name, grade);
      const options: JoinOptions = { name, grade };
      void enterOnline(req, { ...options });
    },
    [enterOnline, playLocal],
  );

  const send = useCallback(
    <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => {
      if (localRef.current) localRef.current.handle(LOCAL_ID, type, payload);
      else sendOnline(type, payload);
    },
    [sendOnline],
  );

  const leave = useCallback(() => {
    if (localRef.current) {
      localRef.current.dispose();
      localRef.current = null;
      setLocal(false);
      setTable(null);
      setChat([]);
      store.clear();
      return;
    }
    leaveOnline();
  }, [leaveOnline, store]);

  const conn: Connection = local
    ? { status: "in-room", mode: "local", dropped: false }
    : online.conn.status === "in-room"
      ? { status: "in-room", mode: "online", dropped: online.conn.dropped }
      : online.conn;

  const notice = local ? localNotice : online.notice;
  const clearLocal = useCallback(() => setLocalNotice(null), []);
  const clearNotice = local ? clearLocal : online.clearNotice;

  return {
    conn,
    table,
    chat,
    notice,
    clearNotice,
    store,
    lobby: local ? null : online.lobby,
    voice: local ? null : online.voice,
    enter,
    send,
    leave,
    startWithBots: () => sendOnline("startWithBots", {}),
    report: (name: string, reason: string) => sendOnline("report", { name, reason }),
  };
}
