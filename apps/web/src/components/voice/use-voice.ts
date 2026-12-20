"use client";

/**
 * Voice chat for a table, over LiveKit: one connection per table, shared by
 * every view of it (the side panel on wide screens, the dock on phones).
 *
 * - With friends (private rooms) your mic starts on; with strangers (quick
 *   play) it starts muted and you choose to talk.
 * - Mute anyone just for yourself, block them (muted for the rest of the
 *   visit), or report them to us.
 */
import type { VoiceGrant } from "@khelghar/lobby";
import type { Room as LkRoom, RemoteParticipant } from "livekit-client";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

export type VoicePerson = { id: string; name: string; speaking: boolean; micOn: boolean };

export type VoiceStatus =
  { kind: "off" } | { kind: "connecting" } | { kind: "on" } | { kind: "error"; text: string };

const BLOCKED_KEY = "khelghar:voice-blocked";

function blockedNames(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(BLOCKED_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

export interface Voice {
  /** False when this table has no voice (solo, or not set up on the server). */
  available: boolean;
  /** Why voice is off, when the server said so ("solo", "not-configured"). */
  offReason: string | null;
  status: VoiceStatus;
  startMuted: boolean;
  joined: boolean;
  micOn: boolean;
  /** I'm talking right now. */
  speaking: boolean;
  /** The browser needs a tap before it may play others' audio. */
  needsTap: boolean;
  people: VoicePerson[];
  isMuted: (p: VoicePerson) => boolean;
  isBlocked: (p: VoicePerson) => boolean;
  isReported: (p: VoicePerson) => boolean;
  toggleMic: () => Promise<void>;
  toggleMute: (p: VoicePerson) => void;
  block: (p: VoicePerson) => void;
  report: (p: VoicePerson) => void;
  startAudio: () => void;
  /** Mount once (hidden): remote audio elements go here. */
  audioRef: RefObject<HTMLDivElement | null>;
}

export function useVoice(
  grant: VoiceGrant | null | undefined,
  onReport?: (name: string, reason: string) => void,
): Voice {
  const [status, setStatus] = useState<VoiceStatus>({ kind: "off" });
  const [micOn, setMicOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [joined, setJoined] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [people, setPeople] = useState<VoicePerson[]>([]);
  const [mutedByMe, setMutedByMe] = useState<Set<string>>(new Set());
  const [blocked, setBlocked] = useState<Set<string>>(() => new Set());
  const [reported, setReported] = useState<Set<string>>(new Set());
  const roomRef = useRef<LkRoom | null>(null);
  const audioRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, once
    setBlocked(blockedNames());
  }, []);

  const refresh = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    setPeople(
      [...room.remoteParticipants.values()].map((p) => ({
        id: p.identity,
        name: p.name || "Player",
        speaking: p.isSpeaking,
        micOn: p.isMicrophoneEnabled,
      })),
    );
    setSpeaking(room.localParticipant.isSpeaking);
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
          for (const el of track.detach()) el.remove();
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
      setSpeaking(false);
      setJoined(false);
    };
    // A new token means a new ticket; the rest of grant comes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, refresh]);

  const participant = (id: string): RemoteParticipant | undefined =>
    roomRef.current?.remoteParticipants.get(id);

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

  const toggleMute = (p: VoicePerson) => {
    const next = new Set(mutedByMe);
    if (next.has(p.id)) next.delete(p.id);
    else next.add(p.id);
    setMutedByMe(next);
    participant(p.id)?.setVolume(next.has(p.id) || blocked.has(p.name) ? 0 : 1);
  };

  const block = (p: VoicePerson) => {
    const next = new Set(blocked);
    next.add(p.name);
    setBlocked(next);
    sessionStorage.setItem(BLOCKED_KEY, JSON.stringify([...next]));
    participant(p.id)?.setVolume(0);
  };

  const report = (p: VoicePerson) => {
    const reason = window.prompt(`What did ${p.name} do? (optional)`) ?? null;
    if (reason === null) return;
    onReport?.(p.name, reason.trim());
    setReported(new Set(reported).add(p.id));
    block(p);
  };

  return {
    available: Boolean(grant?.enabled),
    offReason: grant && !grant.enabled ? grant.reason : null,
    status,
    startMuted: grant?.enabled ? grant.startMuted : false,
    joined,
    micOn,
    speaking,
    needsTap,
    people,
    isMuted: (p) => mutedByMe.has(p.id) || blocked.has(p.name),
    isBlocked: (p) => blocked.has(p.name),
    isReported: (p) => reported.has(p.id),
    toggleMic,
    toggleMute,
    block,
    report,
    startAudio: () => void roomRef.current?.startAudio(),
    audioRef,
  };
}
