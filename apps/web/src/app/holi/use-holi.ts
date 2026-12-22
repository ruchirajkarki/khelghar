"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ChatLine,
  type ClientMessages,
  type GridSync,
  HoliTable,
  type Input,
  type JoinOptions,
  makeTiming,
  ROOM_NAME,
  type Snapshot,
  type TableView,
  type Team,
  type TeamSize,
  TICK_MS,
} from "@khelghar/holi";
/**
 * A Holi table, either:
 * - online, through the shared lobby: a private room with a code, or quick
 *   play with strangers (the shared useGameRoom does the connecting,
 *   reconnecting, lobby status and voice ticket), or
 * - local: "Play solo" runs the same table in this browser, you with bot
 *   team mates against bot rivals, with no server and no lag.
 * Both feed the same ClientWorld and table view, and take the same controls.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay } from "@/lib/count-play";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";
import { ClientWorld } from "./world";

const LOCAL_ID = "me";

export type Connection =
  | { status: "idle" }
  | { status: "connecting" }
  | { status: "in-room"; mode: "online" | "local"; dropped: boolean }
  | { status: "error"; message: string };

export type Controls = () => Omit<Input, "seq">;

export function useHoli() {
  const [table, setTable] = useState<TableView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  const localRef = useRef<HoliTable | null>(null);
  const [world] = useState(() => new ClientWorld());
  const seqRef = useRef(0);

  const onTable = useCallback(
    (t: TableView) => {
      world.setMySeat(t.mySeat);
      setTable(t);
    },
    [world],
  );

  // ---- online --------------------------------------------------------

  const onAttach = useCallback(
    (room: Room) => {
      world.reset();
      room.onMessage("table", onTable);
      room.onMessage("snap", (s: Snapshot) => world.applySnap(s));
      room.onMessage("grid", (g: GridSync) => world.applyGrid(g));
      room.onMessage("chat", (line: ChatLine) => setChat((c) => [...c.slice(-49), line]));
      room.onMessage("chatHistory", (lines: ChatLine[]) => setChat(lines));
    },
    [onTable, world],
  );
  const onLeft = useCallback(() => {
    setTable(null);
    setChat([]);
    world.reset();
  }, [world]);

  const room = useGameRoom(ROOM_NAME, { onAttach, onLeft });

  // ---- local ---------------------------------------------------------

  const playLocal = useCallback(
    (name: string, teamSize: TeamSize, team: Team) => {
      localRef.current?.dispose();
      world.reset();
      let t: HoliTable | null = null;
      const push = () => t && onTable(t.viewFor(LOCAL_ID));
      t = new HoliTable(
        {
          now: () => Date.now(),
          later: (ms, fn) => {
            const id = window.setTimeout(fn, ms);
            return () => window.clearTimeout(id);
          },
          rng: Math.random,
          changed: push,
          snap: (s) => world.applySnap(s),
          grid: (_id, g) => world.applyGrid(g),
          chat: (line) => setChat((c) => [...c.slice(-49), line]),
          oops: (_id, text) => setLocalNotice(text),
          finished: () => countPlay("holi"),
        },
        { code: "SOLO", teamSize, timing: makeTiming() },
      );
      localRef.current = t;
      setChat([]);
      setLocal(true);
      t.join(LOCAL_ID, name, team);
      t.start();
      push();
    },
    [onTable, world],
  );

  useEffect(() => () => localRef.current?.dispose(), []);

  // ---- both ----------------------------------------------------------

  const { enter: roomEnter, send: roomSend, leave: roomLeave, clearNotice: roomClearNotice } = room;

  /** Play solo here in the browser; friends and quick play go online. */
  const enter = useCallback(
    (req: JoinRequest, name: string, teamSize: TeamSize, team: Team) => {
      if (req.mode === "solo") return playLocal(name, teamSize, team);
      const options: JoinOptions = { name, teamSize };
      return roomEnter(req, { ...options });
    },
    [playLocal, roomEnter],
  );

  const send = useCallback(
    <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => {
      if (localRef.current) localRef.current.handle(LOCAL_ID, type, payload);
      else roomSend(type, payload);
    },
    [roomSend],
  );

  // Send your controls once per tick while a match runs.
  const controlsRef = useRef<Controls | null>(null);
  const setControls = useCallback((c: Controls | null) => {
    controlsRef.current = c;
  }, []);
  const playing = table?.stage === "playing";
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      const read = controlsRef.current;
      if (!read) return;
      const input: Input = { seq: ++seqRef.current, ...read() };
      world.predict(input);
      send("input", input);
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [playing, send, world]);

  const leave = useCallback(() => {
    if (localRef.current) {
      localRef.current.dispose();
      localRef.current = null;
      setLocal(false);
      setTable(null);
      setChat([]);
      world.reset();
      return;
    }
    roomLeave();
  }, [roomLeave, world]);

  const conn: Connection = local
    ? { status: "in-room", mode: "local", dropped: false }
    : room.conn.status === "in-room"
      ? { status: "in-room", mode: "online", dropped: room.conn.dropped }
      : room.conn;

  const clearNotice = useCallback(() => {
    setLocalNotice(null);
    roomClearNotice();
  }, [roomClearNotice]);

  const startWithBots = useCallback(() => roomSend("startWithBots", {}), [roomSend]);
  const report = useCallback(
    (name: string, reason: string) => roomSend("report", { name, reason }),
    [roomSend],
  );

  return {
    conn,
    table,
    chat,
    lobby: local ? null : room.lobby,
    voice: local ? null : room.voice,
    notice: localNotice ?? room.notice,
    clearNotice,
    enter,
    send,
    startWithBots,
    report,
    leave,
    world,
    setControls,
  };
}
