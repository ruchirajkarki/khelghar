"use client";

import type { VoiceGrant } from "@khelghar/lobby";
import type { Room as LkRoom, RemoteParticipant } from "livekit-client";
/**
 * Voice chat for any game's table, over LiveKit. The game server hands each
 * player a ticket ("voice" message) when they sit down; this panel joins the
 * table's voice room with it.
 *
 * - With friends (private rooms) your mic starts on; with strangers (quick
 *   play) it starts muted and you choose to talk.
 * - Mute anyone just for yourself, block them (muted for the rest of the
 *   visit), or report them to us.
 * - Solo games and servers without LiveKit simply show no voice.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { lobbyUi as ui } from "@/components/lobby/ui";

type Person = { id: string; name: string; speaking: boolean; micOn: boolean };

type Status =
  { kind: "off" } | { kind: "connecting" } | { kind: "on" } | { kind: "error"; text: string };

const BLOCKED_KEY = "khelghar:voice-blocked";

function blockedNames(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(BLOCKED_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

export function VoiceChat({
  grant,
  onReport,
}: {
  grant: VoiceGrant | null;
  /** Send a report about a player (the shared lobby's "report" message). */
  onReport: (name: string, reason: string) => void;
}) {
  const [status, setStatus] = useState<Status>({ kind: "off" });
  const [micOn, setMicOn] = useState(false);
  const [joined, setJoined] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [mutedByMe, setMutedByMe] = useState<Set<string>>(new Set());
  const [blocked, setBlocked] = useState<Set<string>>(() => new Set());
  const [reported, setReported] = useState<Set<string>>(new Set());
  const roomRef = useRef<LkRoom | null>(null);
  const audioRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
    setBlocked(blockedNames());
  }, []);

  const refresh = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    const list: Person[] = [...room.remoteParticipants.values()].map((p) => ({
      id: p.identity,
      name: p.name || "Player",
      speaking: p.isSpeaking,
      micOn: p.isMicrophoneEnabled,
    }));
    setPeople(list);
    setNeedsTap(!room.canPlaybackAudio);
  }, []);

  // Join the table's voice room when a ticket arrives; leave on unmount.
  const token = grant?.enabled ? grant.token : null;
  useEffect(() => {
    if (!grant?.enabled) return;
    let cancelled = false;
    let room: LkRoom | null = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- connecting to an outside system
    setStatus({ kind: "connecting" });
    (async () => {
      const lk = await import("livekit-client");
      if (cancelled) return;
      room = new lk.Room({
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      roomRef.current = room;
      room
        .on(lk.RoomEvent.TrackSubscribed, (track, _pub, participant) => {
          if (track.kind !== lk.Track.Kind.Audio) return;
          const el = track.attach();
          el.dataset.identity = participant.identity;
          audioRef.current?.appendChild(el);
          if (blockedNames().has(participant.name ?? "")) participant.setVolume(0);
        })
        .on(lk.RoomEvent.TrackUnsubscribed, (track) => {
          track.detach().forEach((el) => el.remove());
        })
        .on(lk.RoomEvent.ParticipantConnected, refresh)
        .on(lk.RoomEvent.ParticipantDisconnected, refresh)
        .on(lk.RoomEvent.ActiveSpeakersChanged, refresh)
        .on(lk.RoomEvent.TrackMuted, refresh)
        .on(lk.RoomEvent.TrackUnmuted, refresh)
        .on(lk.RoomEvent.AudioPlaybackStatusChanged, refresh)
        .on(lk.RoomEvent.Disconnected, () => {
          if (!cancelled) setStatus({ kind: "error", text: "Voice chat disconnected." });
        });
      try {
        await room.connect(grant.url, grant.token);
        if (cancelled) return;
        setJoined(true);
        setStatus({ kind: "on" });
        if (!grant.startMuted) {
          try {
            await room.localParticipant.setMicrophoneEnabled(true);
            setMicOn(true);
          } catch {
            setStatus({ kind: "error", text: "Allow the microphone in your browser to talk." });
          }
        }
        refresh();
      } catch {
        if (!cancelled) setStatus({ kind: "error", text: "Voice chat isn't reachable right now." });
      }
    })();
    return () => {
      cancelled = true;
      void room?.disconnect();
      roomRef.current = null;
      setPeople([]);
      setMicOn(false);
      setJoined(false);
    };
    // A new token means a new ticket; the rest of grant comes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, refresh]);

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(!micOn);
      setMicOn(!micOn);
      if (status.kind === "error") setStatus({ kind: "on" });
    } catch {
      setStatus({ kind: "error", text: "Allow the microphone in your browser to talk." });
    }
  };

  const participant = (id: string): RemoteParticipant | undefined =>
    roomRef.current?.remoteParticipants.get(id);

  const toggleMute = (p: Person) => {
    const next = new Set(mutedByMe);
    if (next.has(p.id)) next.delete(p.id);
    else next.add(p.id);
    setMutedByMe(next);
    participant(p.id)?.setVolume(next.has(p.id) || blocked.has(p.name) ? 0 : 1);
  };

  const block = (p: Person) => {
    const next = new Set(blocked);
    next.add(p.name);
    setBlocked(next);
    sessionStorage.setItem(BLOCKED_KEY, JSON.stringify([...next]));
    participant(p.id)?.setVolume(0);
  };

  const report = (p: Person) => {
    const reason = window.prompt(`What did ${p.name} do? (optional)`) ?? null;
    if (reason === null) return;
    onReport(p.name, reason.trim());
    setReported(new Set(reported).add(p.id));
    block(p);
  };

  if (!grant) return null;
  if (!grant.enabled) {
    if (grant.reason === "solo") return null;
    return (
      <div className={`${ui.panel} text-sm text-muted`}>
        <p className={ui.label}>Voice chat</p>
        <p className="mt-1">Voice chat isn&apos;t set up on this server yet.</p>
      </div>
    );
  }

  return (
    <div className={`${ui.panel} space-y-3`} aria-label="Voice chat">
      <div className="flex items-center justify-between gap-2">
        <p className={ui.label}>Voice chat</p>
        <button
          className={
            micOn ? ui.button.replace("px-5 py-2.5", "px-4 py-1.5 text-sm") : ui.quietButton
          }
          onClick={toggleMic}
          disabled={!joined}
          aria-pressed={micOn}
        >
          {micOn ? "Mic on" : "Mic off"}
        </button>
      </div>
      {status.kind === "connecting" && <p className="text-sm text-muted">Joining voice…</p>}
      {status.kind === "error" && <p className="text-sm text-danger">{status.text}</p>}
      {status.kind === "on" && grant.startMuted && !micOn && (
        <p className="text-xs text-muted">
          You&apos;re muted. Playing with strangers, everyone starts muted.
        </p>
      )}
      {needsTap && (
        <button
          className={`${ui.quietButton} w-full`}
          onClick={() => roomRef.current?.startAudio()}
        >
          Tap to hear the others
        </button>
      )}
      {people.length > 0 ? (
        <ul className="space-y-2">
          {people.map((p) => {
            const isBlocked = blocked.has(p.name);
            const muted = mutedByMe.has(p.id) || isBlocked;
            return (
              <li key={p.id} className="flex items-center gap-2 text-sm">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    p.speaking && !muted ? "bg-accent" : "bg-surface-2 ring-1 ring-line"
                  }`}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate">
                  {p.name}
                  {!p.micOn && <span className="text-muted"> · mic off</span>}
                  {isBlocked && <span className="text-muted"> · blocked</span>}
                </span>
                {!isBlocked && (
                  <button
                    className="text-xs text-muted hover:text-fg"
                    onClick={() => toggleMute(p)}
                  >
                    {muted ? "Unmute" : "Mute"}
                  </button>
                )}
                {!isBlocked && (
                  <button className="text-xs text-muted hover:text-fg" onClick={() => block(p)}>
                    Block
                  </button>
                )}
                <button
                  className="text-xs text-muted hover:text-danger disabled:opacity-50"
                  onClick={() => report(p)}
                  disabled={reported.has(p.id)}
                >
                  {reported.has(p.id) ? "Reported" : "Report"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        status.kind === "on" && <p className="text-sm text-muted">Nobody else is on voice yet.</p>
      )}
      <div ref={audioRef} hidden />
    </div>
  );
}
