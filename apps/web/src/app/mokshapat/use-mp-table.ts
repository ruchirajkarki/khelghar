"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ChatLine,
  type ClientMessages,
  type JoinOptions,
  MokshapatTable,
  type Options,
  ROOM_NAME,
  type TableView,
} from "@khelghar/mokshapat";
/**
 * A Mokshapat table, either:
 * - online, through the shared lobby (useGameRoom): a private room with a
 *   code for friends, or quick play with strangers; or
 * - local: "Play solo" runs the same table logic in this browser, you
 *   against bots, so it works even when the game server can't be reached.
 * Both give the screens the same table view, chat and send().
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay } from "@/lib/count-play";
import type { JoinRequest } from "@/lib/game-server";
import { type Connection, useGameRoom } from "@/lib/use-game-room";

const LOCAL_ID = "me";

/** A fair die in the browser, for local games. */
function browserRoll() {
  const buf = new Uint32Array(1);
  // Throw away the top sliver so every face is equally likely.
  do crypto.getRandomValues(buf);
  while (buf[0] >= 4294967292);
  return 1 + (buf[0] % 6);
}

export function useMpTable() {
  const [table, setTable] = useState<TableView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [local, setLocal] = useState(false);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const localRef = useRef<MokshapatTable | null>(null);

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

  useEffect(() => () => localRef.current?.dispose(), []);

  const playLocal = useCallback((name: string, rules: Options) => {
    localRef.current?.dispose();
    let t: MokshapatTable | null = null;
    const push = () => t && setTable(t.viewFor(LOCAL_ID));
    t = new MokshapatTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const id = window.setTimeout(fn, ms);
          return () => window.clearTimeout(id);
        },
        rng: Math.random,
        roll: browserRoll,
        changed: push,
        chat: (line) => setChat((c) => [...c.slice(-49), line]),
        oops: (_id, text) => setLocalNotice(text),
        finished: () => countPlay("mokshapat"),
      },
      { code: "SOLO", options: rules },
    );
    localRef.current = t;
    setChat([]);
    setLocal(true);
    t.join(LOCAL_ID, name);
    t.handle(LOCAL_ID, "start", {});
    push();
  }, []);

  /** Solo runs here; private rooms and quick play go to the game server. */
  const enter = useCallback(
    (req: JoinRequest, name: string, rules: Options) => {
      if (req.mode === "solo") return playLocal(name, rules);
      const options: JoinOptions = { name, mode: req.mode };
      // House rules only matter when making a new private room.
      if (req.mode === "private" && !req.code) options.options = rules;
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
      return;
    }
    room.leave();
  }, [room]);

  const clearNotice = useCallback(() => {
    setLocalNotice(null);
    room.clearNotice();
  }, [room]);

  const conn: Connection = local ? { status: "in-room", dropped: false } : room.conn;
  return {
    conn,
    mode: local ? ("local" as const) : ("online" as const),
    table,
    chat,
    voice: room.voice,
    notice: localNotice ?? room.notice,
    clearNotice,
    enter,
    send,
    leave,
    startWithBots: () => room.send("startWithBots", {}),
    report: (name: string, reason: string) => room.send("report", { name, reason }),
  };
}
