"use client";

import type { Room } from "@colyseus/sdk";
import {
  type Action,
  type GameEvent,
  type GameState,
  type JoinOptions,
  ROOM_NAME,
  type RoomView,
} from "@khelghar/momo-shop";
/**
 * Connection to an online momo kitchen on the game server. Keeps the room
 * (seats, level) in React state and the fast-changing kitchen in a ref, so
 * the canvas can read it every frame without re-rendering the page.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { withSeatTicket } from "@/lib/game-server";
import { useTableExtras } from "@/lib/use-talk";

const SAVED = "khelghar:momo:seat";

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
  if (/full/i.test(text)) return "That kitchen is full (4 cooks at most).";
  if (code && /not found|invalid|no room|locked/i.test(text)) {
    return `No open kitchen with the code ${code}. Check the code with your friend.`;
  }
  if (/fetch|network|ECONNREFUSED|failed/i.test(text)) {
    return "Can't reach the game server right now. Try again in a moment.";
  }
  return text || "Something went wrong. Try again.";
}

export interface Snapshot {
  game: GameState;
  /** performance.now() when it arrived. */
  at: number;
}

export function useMomoRoom() {
  const [conn, setConn] = useState<Connection>({ status: "idle" });
  const [room, setRoom] = useState<RoomView | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Bumped when a game starts, ends, or goes away, so the page re-renders. */
  const [gameKey, setGameKey] = useState("none");
  const roomRef = useRef<Room | null>(null);
  const snapRef = useRef<Snapshot | null>(null);
  const eventsRef = useRef<GameEvent[]>([]);
  const lastEventRef = useRef(0);

  const extras = useTableExtras();
  const attach = useCallback(
    (r: Room) => {
      roomRef.current = r;
      extras.attach(r);
      sessionStorage.setItem(SAVED, r.reconnectionToken);
      setConn({ status: "in-room", dropped: false });
      r.onMessage("room", (v: RoomView) => {
        setRoom(v);
        if (v.stage === "lobby") {
          snapRef.current = null;
          setGameKey("none");
        }
      });
      r.onMessage("game", (g: GameState) => {
        const fresh = g.events.filter((e) => e.id > lastEventRef.current);
        if (snapRef.current === null || g.nextId < (snapRef.current.game.nextId ?? 0)) {
          // A new game: only sound what's new from here on.
          lastEventRef.current = g.events.at(-1)?.id ?? 0;
        } else if (fresh.length) {
          eventsRef.current.push(...fresh);
          lastEventRef.current = fresh.at(-1)!.id;
        }
        snapRef.current = { game: g, at: performance.now() };
        setGameKey(`${g.level}-${g.phase}`);
      });
      r.onMessage("oops", ({ text }: { text: string }) => setNotice(text));
      r.onDrop(() => setConn({ status: "in-room", dropped: true }));
      r.onReconnect(() => {
        sessionStorage.setItem(SAVED, r.reconnectionToken);
        setConn({ status: "in-room", dropped: false });
      });
      r.onLeave(() => {
        if (roomRef.current !== r) return;
        roomRef.current = null;
        extras.detach();
        sessionStorage.removeItem(SAVED);
        snapRef.current = null;
        setRoom(null);
        setGameKey("none");
        setConn({ status: "idle" });
      });
    },
    [extras.attach, extras.detach],
  );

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

  useEffect(() => () => void roomRef.current?.leave(), []);

  const create = useCallback(
    async (name: string, level: number) => {
      setConn({ status: "connecting" });
      try {
        const options: JoinOptions = { name, level };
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

  const send = useCallback((type: "setLevel" | "start" | "again", payload: object = {}) => {
    roomRef.current?.send(type, payload);
  }, []);

  const act = useCallback((a: Action) => {
    roomRef.current?.send("act", a);
  }, []);

  const leave = useCallback(() => {
    void roomRef.current?.leave();
  }, []);

  /** Events that arrived since the last call. */
  const takeEvents = useCallback(() => {
    const out = eventsRef.current;
    eventsRef.current = [];
    return out;
  }, []);

  return {
    voice: extras.voice,
    talk: extras.talk,
    report: extras.report,
    conn,
    room,
    notice,
    clearNotice: () => setNotice(null),
    gameKey,
    snapRef,
    takeEvents,
    create,
    join,
    send,
    act,
    leave,
  };
}
