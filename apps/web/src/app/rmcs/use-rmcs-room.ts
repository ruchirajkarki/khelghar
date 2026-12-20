"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ChatLine,
  type ClientMessages,
  type JoinOptions,
  ROOM_NAME,
  type RoundChoice,
  type TableView,
} from "@khelghar/rmcs";
/**
 * Connection to an online Raja Mantri Chor Sipahi table on the game server.
 * The shared useGameRoom does the connecting, reconnecting and lobby
 * messages; this adds the table and the chat.
 */
import { useCallback, useState } from "react";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";

export { gameServerUrl } from "@/lib/game-server";

export function useRmcsRoom() {
  const [table, setTable] = useState<TableView | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);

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

  const enter = useCallback(
    (req: JoinRequest, name: string, rounds: RoundChoice) => {
      const options: JoinOptions = { name, rounds };
      return room.enter(req, { ...options });
    },
    [room],
  );

  const send = useCallback(
    <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) =>
      room.send(type, payload),
    [room],
  );

  return {
    conn: room.conn,
    lobby: room.lobby,
    voice: room.voice,
    table,
    chat,
    notice: room.notice,
    clearNotice: room.clearNotice,
    enter,
    send,
    startWithBots: () => room.send("startWithBots", {}),
    report: (name: string, reason: string) => room.send("report", { name, reason }),
    leave: room.leave,
  };
}
