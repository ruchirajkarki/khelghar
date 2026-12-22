"use client";

import type { Room } from "@colyseus/sdk";
import {
  ChariotTable,
  type ClientMessages,
  type JoinOptions,
  LEVELS,
  type PullOptions,
  ROOM_NAME,
  type TableView,
} from "@khelghar/chariot-pull";
/**
 * Two ways to run a Chariot Pull table, with the same shape for the page:
 * - useLocalTable: solo, the table runs right here in the browser with bots
 *   (no game server needed),
 * - useOnlineTable: a private room or quick play on the game server.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay } from "@/lib/count-play";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";

/** A view, and when it arrived (performance.now()), to line up the music. */
export interface Received {
  view: TableView;
  at: number;
}

export type Send = <K extends keyof ClientMessages>(type: K, msg: ClientMessages[K]) => void;

export function useLocalTable() {
  const tableRef = useRef<ChariotTable | null>(null);
  const [got, setGot] = useState<Received | null>(null);

  const stop = useCallback(() => {
    tableRef.current?.dispose();
    tableRef.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const play = useCallback(
    (options: PullOptions, name: string) => {
      stop();
      const table: ChariotTable = new ChariotTable(
        {
          now: () => performance.now(),
          later: (ms, fn) => {
            const id = setTimeout(fn, ms);
            return () => clearTimeout(id);
          },
          changed: () => setGot({ view: table.viewFor("you"), at: performance.now() }),
          oops: () => {},
          finished: () => countPlay("chariot-pull"),
        },
        {
          code: "SOLO",
          options,
          // No network here, so pulls can be judged sooner.
          timing: { getReady: 900, resolveDelay: LEVELS[options.difficulty].windowMs + 60 },
        },
      );
      tableRef.current = table;
      table.join("you", name);
      table.start("you");
    },
    [stop],
  );

  const send: Send = useCallback((type, msg) => {
    const t = tableRef.current;
    if (!t) return;
    // In solo, "again" means another run straight away.
    if (type === "again") t.start("you");
    else t.handle("you", type, msg);
  }, []);

  const leave = useCallback(() => {
    stop();
    setGot(null);
  }, [stop]);

  return { got, play, send, leave };
}

export function useOnlineTable() {
  const [got, setGot] = useState<Received | null>(null);
  const onAttach = useCallback((room: Room) => {
    room.onMessage("table", (view: TableView) => setGot({ view, at: performance.now() }));
  }, []);
  const onLeft = useCallback(() => setGot(null), []);
  const room = useGameRoom(ROOM_NAME, { onAttach, onLeft });

  const enter = useCallback(
    (req: JoinRequest, name: string, options: PullOptions) => {
      const join: JoinOptions = { name, options };
      return room.enter(req, { ...join });
    },
    [room],
  );

  const send: Send = useCallback((type, msg) => room.send(type, msg), [room]);

  return {
    conn: room.conn,
    lobby: room.lobby,
    voice: room.voice,
    talk: room.talk,
    notice: room.notice,
    clearNotice: room.clearNotice,
    got,
    enter,
    send,
    startWithBots: () => room.send("startWithBots", {}),
    report: (name: string, reason: string) => room.send("report", { name, reason }),
    leave: room.leave,
  };
}
