"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ChatLine,
  type ClientMessages,
  EverestTable,
  type JoinOptions,
  makeTiming,
  makeWeather,
  ROOM_NAME,
  type Role,
  type TableView,
} from "@khelghar/everest";
/**
 * An Everest expedition, either:
 * - online: a room on the game server (friends join with a code, or quick
 *   play matches strangers), or
 * - solo: the same table logic running in this browser, you and 3 bot
 *   climbers, with no server.
 * Both give the screens the same table view, chat and send().
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay } from "@/lib/count-play";
import { withSeatTicket } from "@/lib/game-server";
import { useTableExtras } from "@/lib/use-talk";

const SAVED = "khelghar:everest:seat";
const LOCAL_ID = "me";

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
  | { status: "in-room"; mode: "online" | "local"; dropped: boolean }
  | { status: "error"; message: string };

function friendlyError(e: unknown, code?: string): string {
  const text = e instanceof Error ? e.message : String(e ?? "");
  if (/full/i.test(text)) return "That expedition is full.";
  if (code && /not found|invalid|no room|locked/i.test(text)) {
    return `No open expedition with the code ${code}. Check the code with your friend.`;
  }
  if (/fetch|network|ECONNREFUSED|failed|websocket/i.test(text)) {
    return "Can't reach the game server right now. You can still climb solo with bot teammates.";
  }
  return text || "Something went wrong. Try again.";
}

/** Fair randomness in the browser, for solo climbs. */
function browserRandom() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
}

export function useEverestTable() {
  const [conn, setConn] = useState<Connection>({ status: "idle" });
  const [table, setTable] = useState<TableView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const roomRef = useRef<Room | null>(null);
  const localRef = useRef<EverestTable | null>(null);

  const reset = useCallback(() => {
    setTable(null);
    setChat([]);
    setConn({ status: "idle" });
  }, []);

  // ---- online --------------------------------------------------------

  const extras = useTableExtras();
  const attach = useCallback(
    (room: Room) => {
      roomRef.current = room;
      extras.attach(room);
      sessionStorage.setItem(SAVED, room.reconnectionToken);
      setConn({ status: "in-room", mode: "online", dropped: false });
      room.onMessage("table", (t: TableView) => setTable(t));
      room.onMessage("chat", (line: ChatLine) => setChat((c) => [...c.slice(-49), line]));
      room.onMessage("chatHistory", (lines: ChatLine[]) => setChat(lines));
      room.onMessage("oops", ({ text }: { text: string }) => setNotice(text));
      room.onDrop(() => setConn({ status: "in-room", mode: "online", dropped: true }));
      room.onReconnect(() => {
        sessionStorage.setItem(SAVED, room.reconnectionToken);
        setConn({ status: "in-room", mode: "online", dropped: false });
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

  // After a reload, try to get our online seat back (once).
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

  useEffect(
    () => () => {
      void roomRef.current?.leave();
      localRef.current?.dispose();
    },
    [],
  );

  const create = useCallback(
    async (name: string, role: Role) => {
      setConn({ status: "connecting" });
      try {
        const options: JoinOptions = { name, role };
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
    async (name: string, role: Role, code: string) => {
      setConn({ status: "connecting" });
      try {
        const options: JoinOptions = { name, role };
        attach(await (await sdkClient()).joinById(code, await withSeatTicket(ROOM_NAME, options)));
      } catch (e) {
        setConn({ status: "error", message: friendlyError(e, code) });
      }
    },
    [attach],
  );

  /** Quick play: join an open public expedition, or open one for others to find. */
  const quick = useCallback(
    async (name: string, role: Role) => {
      setConn({ status: "connecting" });
      try {
        attach(
          await (await sdkClient()).joinOrCreate(
            ROOM_NAME,
            await withSeatTicket(ROOM_NAME, { name, role, quick: true }),
          ),
        );
      } catch (e) {
        setConn({ status: "error", message: friendlyError(e) });
      }
    },
    [attach],
  );

  // ---- solo ----------------------------------------------------------

  const playSolo = useCallback((name: string, role: Role) => {
    localRef.current?.dispose();
    let t: EverestTable | null = null;
    const push = () => t && setTable(t.viewFor(LOCAL_ID));
    t = new EverestTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const id = window.setTimeout(fn, ms);
          return () => window.clearTimeout(id);
        },
        rng: Math.random,
        weather: (days) => makeWeather(days, browserRandom),
        changed: push,
        chat: (line) => setChat((c) => [...c.slice(-49), line]),
        oops: (_id, text) => setNotice(text),
        finished: () => countPlay("everest"),
      },
      { code: "SOLO", timing: makeTiming(1, { solo: true }) },
    );
    localRef.current = t;
    setChat([]);
    t.join(LOCAL_ID, name, role);
    setConn({ status: "in-room", mode: "local", dropped: false });
    t.handle(LOCAL_ID, "start", {});
    push();
  }, []);

  // ---- both ----------------------------------------------------------

  const send = useCallback(
    <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => {
      if (localRef.current) localRef.current.handle(LOCAL_ID, type, payload);
      else roomRef.current?.send(type, payload);
    },
    [],
  );

  const leave = useCallback(() => {
    if (localRef.current) {
      localRef.current.dispose();
      localRef.current = null;
      reset();
      return;
    }
    void roomRef.current?.leave();
  }, [reset]);

  const clearNotice = useCallback(() => setNotice(null), []);

  return {
    voice: extras.voice,
    talk: extras.talk,
    report: extras.report,
    conn,
    table,
    chat,
    notice,
    clearNotice,
    create,
    join,
    quick,
    playSolo,
    send,
    leave,
  };
}
