"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ChatLine,
  type ClientMessages,
  type JoinOptions,
  LukamariTable,
  ROOM_NAME,
  type TableView,
} from "@khelghar/lukamari";
/**
 * A lukamari courtyard, either:
 * - online: a room on the game server, through the shared lobby (private
 *   room by code, or quick play with strangers and bots topping up), or
 * - local: the same table logic running in this browser, you against 3 bots,
 *   for a solo game with no server.
 * Both give the screens the same table view, chat and send().
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay } from "@/lib/count-play";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";

const LOCAL_ID = "me";

export type Connection =
  | { status: "idle" }
  | { status: "connecting" }
  | { status: "in-room"; mode: "online" | "local"; dropped: boolean }
  | { status: "error"; message: string };

export function useLkTable() {
  const [table, setTable] = useState<TableView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  const localRef = useRef<LukamariTable | null>(null);

  // ---- online, through the shared lobby ---------------------------------

  const onAttach = useCallback((room: Room) => {
    room.onMessage("table", (t: TableView) => setTable(t));
    room.onMessage("chat", (line: ChatLine) => setChat((c) => [...c.slice(-49), line]));
    room.onMessage("chatHistory", (lines: ChatLine[]) => setChat(lines));
  }, []);
  const onLeft = useCallback(() => {
    setTable(null);
    setChat([]);
  }, []);
  const room = useGameRoom(ROOM_NAME, { onAttach, onLeft });
  const { enter: roomEnter, send: roomSend, leave: roomLeave } = room;

  const enter = useCallback(
    (req: JoinRequest, name: string) => {
      const options: JoinOptions = { name };
      return roomEnter(req, { ...options });
    },
    [roomEnter],
  );

  // ---- local ---------------------------------------------------------

  useEffect(() => () => localRef.current?.dispose(), []);

  const playLocal = useCallback((name: string) => {
    localRef.current?.dispose();
    let t: LukamariTable | null = null;
    const push = () => t && setTable(t.viewFor(LOCAL_ID));
    t = new LukamariTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const id = window.setTimeout(fn, ms);
          return () => window.clearTimeout(id);
        },
        rng: Math.random,
        changed: push,
        chat: (line) => setChat((c) => [...c.slice(-49), line]),
        oops: (_id, text) => setLocalNotice(text),
        finished: () => countPlay("lukamari"),
      },
      { code: "SOLO" },
    );
    localRef.current = t;
    setChat([]);
    setLocal(true);
    t.join(LOCAL_ID, name);
    t.handle(LOCAL_ID, "start", {});
    push();
  }, []);

  // ---- both ----------------------------------------------------------

  const send = useCallback(
    <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => {
      if (localRef.current) localRef.current.handle(LOCAL_ID, type, payload);
      else roomSend(type, payload);
    },
    [roomSend],
  );

  const leave = useCallback(() => {
    if (localRef.current) {
      localRef.current.dispose();
      localRef.current = null;
      setLocal(false);
      setTable(null);
      setChat([]);
      return;
    }
    roomLeave();
  }, [roomLeave]);

  const conn: Connection = local
    ? { status: "in-room", mode: "local", dropped: false }
    : room.conn.status === "in-room"
      ? { status: "in-room", mode: "online", dropped: room.conn.dropped }
      : room.conn;

  const notice = localNotice ?? room.notice;
  const { clearNotice: clearRoomNotice } = room;
  const clearNotice = useCallback(() => {
    setLocalNotice(null);
    clearRoomNotice();
  }, [clearRoomNotice]);

  return {
    conn,
    table,
    chat,
    notice,
    clearNotice,
    lobby: room.lobby,
    voice: room.voice,
    enter,
    playLocal,
    send,
    leave,
    startWithBots: () => roomSend("startWithBots", {}),
    report: (name: string, reason: string) => roomSend("report", { name, reason }),
  };
}
