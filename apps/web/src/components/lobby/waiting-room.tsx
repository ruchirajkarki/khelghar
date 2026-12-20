"use client";

import { type LobbyInfo, QUICK_PLAY_WAIT_MS } from "@khelghar/lobby";
/**
 * What a table shows before its game starts, for any game:
 * - quick play: who's here, and a countdown until bots fill the empty seats,
 * - private room: the code to share, and a way to start with bots instead.
 * Solo tables start at once, so they never show this.
 */
import { useEffect, useState } from "react";
import { lobbyUi as ui } from "./ui";

function useSecondsUntil(at: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!at) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [at]);
  return at ? Math.max(0, Math.ceil((at - now) / 1000)) : null;
}

export function WaitingRoom({
  lobby,
  gameName,
  onStartWithBots,
  botWord = "bots",
}: {
  lobby: LobbyInfo;
  gameName: string;
  onStartWithBots: () => void;
  /** "bots", or "the computer" for two-player games. */
  botWord?: string;
}) {
  const seconds = useSecondsUntil(lobby.botsAt);
  const [copied, setCopied] = useState(false);
  const open = lobby.seats - lobby.humans;

  if (lobby.mode === "quick") {
    const total = QUICK_PLAY_WAIT_MS / 1000;
    const left = seconds === null ? 1 : Math.min(1, seconds / total);
    return (
      <div className="max-w-xl space-y-3 border-y border-line py-5" role="status">
        <h2 className="text-2xl">Finding players</h2>
        <p className="text-muted">
          {lobby.humans} of {lobby.seats} here.
          {seconds !== null &&
            ` If nobody else comes, ${botWord} ${botWord === "bots" ? "join" : "joins"} in ${seconds} second${seconds === 1 ? "" : "s"}.`}
        </p>
        {seconds !== null && (
          <div className="h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div
              className="h-full origin-left bg-accent transition-transform duration-300 ease-out"
              style={{ transform: `scaleX(${left})` }}
            />
          </div>
        )}
        <button className={ui.quietButton} onClick={onStartWithBots}>
          {botWord === "bots" ? "Start now with bots" : `Play ${botWord} now`}
        </button>
      </div>
    );
  }

  const share = async () => {
    const link = `${window.location.origin}${window.location.pathname}?room=${lobby.code}`;
    try {
      if (navigator.share) await navigator.share({ title: gameName, url: link });
      else await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Share sheet closed: nothing to do.
    }
  };

  return (
    <div className="max-w-xl space-y-4 border-y border-line py-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={ui.label}>Room code</p>
          <p className="mt-1 font-mono text-5xl font-bold tracking-[0.3em]">{lobby.code}</p>
        </div>
        <button className={ui.quietButton} onClick={share}>
          {copied ? "Link copied" : "Share invite link"}
        </button>
      </div>
      <p className="text-sm text-muted">
        Send the code to your friends. {open > 0 && `${open} seat${open > 1 ? "s" : ""} open.`}
      </p>
      {open > 0 && (
        <button className={ui.quietButton} onClick={onStartWithBots}>
          No friends around? Play {botWord} instead
        </button>
      )}
    </div>
  );
}
