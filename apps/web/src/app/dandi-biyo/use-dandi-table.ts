"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ClientMessages,
  type DandiOptions,
  DandiTable,
  type JoinOptions,
  makeTiming,
  ROOM_NAME,
  type TableView,
} from "@khelghar/dandi-biyo";
import type { LobbyInfo } from "@khelghar/lobby";
/**
 * A dandi biyo table, either:
 * - online: a room on the game server through the shared lobby (friends
 *   join with a code, or quick play matches strangers), or
 * - solo: the same table logic running in this browser, alone for distance
 *   or against bots, with no server.
 * Both give the screens the same table view and send().
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay } from "@/lib/count-play";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";

const LOCAL_ID = "me";

export type OnlineTable = TableView & { lobby?: LobbyInfo };

/** Fair randomness in the browser, for solo games. */
function browserRandom() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! / 2 ** 32;
}

export function useDandiTable() {
  const [table, setTable] = useState<OnlineTable | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  const localRef = useRef<DandiTable | null>(null);

  const onAttach = useCallback((room: Room) => {
    room.onMessage("table", (t: OnlineTable) => setTable(t));
  }, []);
  const onLeft = useCallback(() => setTable(null), []);
  const room = useGameRoom(ROOM_NAME, { onAttach, onLeft });

  useEffect(() => () => localRef.current?.dispose(), []);

  const enterOnline = useCallback(
    (req: JoinRequest, name: string, options: DandiOptions) => {
      const join: JoinOptions = { name, options };
      return room.enter(req, { ...join });
    },
    [room],
  );

  /** Solo in the browser: bots = 0 for distance practice, 1 to 3 to play against. */
  const playSolo = useCallback((name: string, bots: number, options: DandiOptions) => {
    localRef.current?.dispose();
    let t: DandiTable | null = null;
    const push = () => t && setTable(t.viewFor(LOCAL_ID));
    t = new DandiTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const id = window.setTimeout(fn, ms);
          return () => window.clearTimeout(id);
        },
        rng: browserRandom,
        changed: push,
        oops: (_id, text) => setLocalNotice(text),
        finished: () => countPlay("dandi-biyo"),
      },
      // Alone there's nobody to field or throw back.
      {
        code: "SOLO",
        options: bots === 0 ? { ...options, throwBack: false, catchOut: false } : options,
        timing: makeTiming(1, { solo: true }),
      },
    );
    localRef.current = t;
    t.join(LOCAL_ID, name);
    if (bots > 0) t.addBots(1 + bots);
    setLocal(true);
    t.startGame();
    push();
  }, []);

  const send = useCallback(
    <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => {
      const t = localRef.current;
      if (t) {
        t.handle(LOCAL_ID, type, payload);
        // Solo: "play again" starts a new game straight away.
        if (type === "playAgain" && !t.game) t.startGame();
        return;
      }
      room.send(type, payload);
    },
    [room],
  );

  const leave = useCallback(() => {
    if (localRef.current) {
      localRef.current.dispose();
      localRef.current = null;
      setLocal(false);
      setTable(null);
      return;
    }
    room.leave();
  }, [room]);

  const clearNotice = useCallback(() => {
    setLocalNotice(null);
    room.clearNotice();
  }, [room]);

  return {
    conn: local ? ({ status: "in-room", dropped: false } as const) : room.conn,
    local,
    table,
    voice: room.voice,
    talk: room.talk,
    notice: localNotice ?? room.notice,
    clearNotice,
    enterOnline,
    playSolo,
    send,
    leave,
    startWithBots: () => room.send("startWithBots", {}),
    report: (name: string, reason: string) => room.send("report", { name, reason }),
  };
}
