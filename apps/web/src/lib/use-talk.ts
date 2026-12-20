"use client";

/**
 * The shared table talk stream ("talk" and "talkHistory" from the game
 * server's Talk) for one room connection. useGameRoom uses it; games with
 * their own connection call attach(room) when they join.
 */
import type { Room } from "@colyseus/sdk";
import { TALK_HISTORY, type TalkLine, type VoiceGrant } from "@khelghar/lobby";
import { useCallback, useRef, useState } from "react";

export function useTalk() {
  const [lines, setLines] = useState<TalkLine[]>([]);
  const [meId, setMeId] = useState<string | null>(null);
  const roomRef = useRef<Room | null>(null);

  const attach = useCallback((room: Room) => {
    roomRef.current = room;
    setMeId(room.sessionId);
    setLines([]);
    room.onMessage("talkHistory", (history: TalkLine[]) => setLines(history));
    room.onMessage("talk", (line: TalkLine) =>
      setLines((prev) => [...prev.slice(-(TALK_HISTORY - 1)), line]),
    );
  }, []);

  const detach = useCallback(() => {
    roomRef.current = null;
    setLines([]);
  }, []);

  const say = useCallback((text: string) => {
    roomRef.current?.send("talk", { text });
  }, []);

  return { lines, meId, attach, detach, say };
}

/**
 * For games with their own connection code (not useGameRoom): the shared
 * extras every table gets. Call attach(room) when joining, detach() when the
 * room is left; pass voice, talk and report to TableTalk.
 */
export function useTableExtras() {
  const talk = useTalk();
  const [voice, setVoice] = useState<VoiceGrant | null>(null);
  const roomRef = useRef<Room | null>(null);
  const { attach: attachTalk, detach: detachTalk } = talk;

  const attach = useCallback(
    (room: Room) => {
      roomRef.current = room;
      attachTalk(room);
      room.onMessage("voice", (v: VoiceGrant) => setVoice(v));
    },
    [attachTalk],
  );

  const detach = useCallback(() => {
    roomRef.current = null;
    detachTalk();
    setVoice(null);
  }, [detachTalk]);

  const report = useCallback((name: string, reason: string) => {
    roomRef.current?.send("report", { name, reason });
  }, []);

  return {
    attach,
    detach,
    voice,
    talk: { lines: talk.lines, meId: talk.meId, say: talk.say },
    report,
  };
}
