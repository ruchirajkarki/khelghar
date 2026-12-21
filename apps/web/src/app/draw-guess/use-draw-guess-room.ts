"use client";

import type { Room } from "@colyseus/sdk";
import {
  applyOp,
  type ChatLine,
  type ClientMessages,
  type Drawing,
  type DrawOp,
  emptyDrawing,
  type JoinOptions,
  ROOM_NAME,
  type RoomView,
  type RoundChoice,
  type ServerMessages,
  type Stroke,
  type TurnSecondsChoice,
} from "@khelghar/draw-guess";
/**
 * Connection to an online draw and guess room on the game server. Keeps the
 * latest room view, chat and the shared drawing, and brings a player back
 * after a page reload or a dropped connection.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { withSeatTicket } from "@/lib/game-server";
import { useTableExtras } from "@/lib/use-talk";

const SAVED = "khelghar:draw-guess:seat";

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
  if (/full/i.test(text)) return "That room is full (8 players at most).";
  if (/just ended/i.test(text)) return text;
  if (code && /not found|invalid|no room|locked/i.test(text)) {
    return `No open room with the code ${code}. Check the code with your friend.`;
  }
  if (/fetch|network|ECONNREFUSED|failed/i.test(text)) {
    return "Can't reach the game server right now. Try again in a moment.";
  }
  return text || "Something went wrong. Try again.";
}

/**
 * The shared picture lives outside React state (it changes many times a
 * second); the board subscribes to it and redraws.
 */
export class SharedDrawing {
  private d: Drawing = emptyDrawing();
  private listeners = new Set<() => void>();
  get strokes(): Stroke[] {
    return this.d.strokes;
  }
  apply(op: DrawOp): boolean {
    const next = applyOp(this.d, op);
    if (!next) return false;
    this.d = next;
    this.emit();
    return true;
  }
  reset(strokes: Stroke[] = []) {
    this.d = { strokes, pointBudgetUsed: strokes.reduce((n, s) => n + s.points.length / 2, 0) };
    this.emit();
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn();
  }
}

export type Whisper = ServerMessages["whisper"] & { id: number };

export function useDrawGuessRoom() {
  const [conn, setConn] = useState<Connection>({ status: "idle" });
  const [view, setView] = useState<RoomView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [whisper, setWhisper] = useState<Whisper | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const roomRef = useRef<Room | null>(null);
  const [drawing] = useState(() => new SharedDrawing());

  const extras = useTableExtras();
  const attach = useCallback(
    (room: Room) => {
      roomRef.current = room;
      extras.attach(room);
      sessionStorage.setItem(SAVED, room.reconnectionToken);
      setConn({ status: "in-room", dropped: false });
      room.onMessage("room", (v: RoomView) => setView(v));
      room.onMessage("chat", (line: ChatLine) => setChat((c) => [...c.slice(-79), line]));
      room.onMessage("chatHistory", (lines: ChatLine[]) => setChat(lines));
      room.onMessage("whisper", (w: ServerMessages["whisper"]) =>
        setWhisper({ ...w, id: Date.now() }),
      );
      room.onMessage("oops", ({ text }: { text: string }) => setNotice(text));
      room.onMessage("draw", (op: DrawOp) => drawing.apply(op));
      room.onMessage("drawing", ({ strokes }: { strokes: Stroke[] }) => drawing.reset(strokes));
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
        setView(null);
        setChat([]);
        drawing.reset();
        setConn({ status: "idle" });
      });
    },
    [drawing, extras.attach, extras.detach],
  );

  // After a reload, try to get our place back (once, even under Strict Mode).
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

  // Leave cleanly when the page goes away inside the app.
  useEffect(() => () => void roomRef.current?.leave(), []);

  const create = useCallback(
    async (name: string, rounds: RoundChoice, turnSeconds: TurnSecondsChoice) => {
      setConn({ status: "connecting" });
      try {
        const options: JoinOptions = { name, rounds, turnSeconds };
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

  /** The drawer's own ops: drawn here at once, then sent. */
  const draw = useCallback(
    (op: DrawOp) => {
      if (drawing.apply(op)) roomRef.current?.send("draw", op);
    },
    [drawing],
  );

  const leave = useCallback(() => {
    void roomRef.current?.leave();
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  return {
    voice: extras.voice,
    talk: extras.talk,
    report: extras.report,
    conn,
    view,
    chat,
    whisper,
    notice,
    clearNotice,
    drawing,
    create,
    join,
    send,
    draw,
    leave,
  };
}
