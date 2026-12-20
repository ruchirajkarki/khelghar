"use client";

import type { Room } from "@colyseus/sdk";
import {
  type ClientMessages,
  type JoinOptions,
  ROOM_NAME,
  type Settings,
  type TableView,
} from "@khelghar/map-pin";
/**
 * Connection to an online map pin race on the game server. The shared
 * useGameRoom does the connecting, reconnecting and lobby messages; this
 * adds the table.
 */
import { useCallback, useState } from "react";
import type { JoinRequest } from "@/lib/game-server";
import { useGameRoom } from "@/lib/use-game-room";

export function useMapPinRoom() {
  const [table, setTable] = useState<TableView | null>(null);
  const onAttach = useCallback((room: Room) => {
    room.onMessage("table", (t: TableView) => {
      // Put the server's clock on ours, so the countdown is right even if this device's clock is off.
      const skew = Date.now() - t.sentAt;
      setTable(
        t.current ? { ...t, current: { ...t.current, endsAt: t.current.endsAt + skew } } : t,
      );
    });
  }, []);
  const onLeft = useCallback(() => setTable(null), []);
  const room = useGameRoom(ROOM_NAME, { onAttach, onLeft });

  const enter = useCallback(
    (req: JoinRequest, name: string, settings: Settings) => {
      const options: JoinOptions = { name, settings };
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
    voice: room.voice,
    talk: room.talk,
    table,
    notice: room.notice,
    clearNotice: room.clearNotice,
    enter,
    send,
    startWithBots: () => room.send("startWithBots", {}),
    report: (name: string, reason: string) => room.send("report", { name, reason }),
    leave: room.leave,
  };
}
