"use client";

/**
 * Voice chat views. The connection lives in useVoice (one per table); these
 * draw it. Most games show voice through TableTalk (components/talk), which
 * puts it in the side panel on wide screens and in the dock on phones.
 */
import type { VoiceGrant } from "@khelghar/lobby";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { useVoice, type Voice } from "./use-voice";

/** Mic button: filled when on. */
export function MicButton({ voice, compact = false }: { voice: Voice; compact?: boolean }) {
  return (
    <button
      type="button"
      className={
        voice.micOn
          ? ui.button.replace(
              "px-5 py-2.5",
              compact ? "px-3 py-1.5 text-sm" : "px-4 py-1.5 text-sm",
            )
          : `${ui.quietButton} ${compact ? "px-3 py-1.5" : ""}`
      }
      onClick={() => void voice.toggleMic()}
      disabled={!voice.joined}
      aria-pressed={voice.micOn}
    >
      {voice.micOn ? "Mic on" : "Mic off"}
    </button>
  );
}

/** Status lines and the people on voice, with mute, block and report. */
export function VoiceDetails({ voice }: { voice: Voice }) {
  const { status } = voice;
  return (
    <div className="space-y-2">
      {status.kind === "connecting" && <p className="text-sm text-muted">Joining voice…</p>}
      {status.kind === "error" && <p className="text-sm text-danger">{status.text}</p>}
      {status.kind === "on" && voice.startMuted && !voice.micOn && (
        <p className="text-xs text-muted">
          You&apos;re muted. Playing with strangers, everyone starts muted.
        </p>
      )}
      {voice.needsTap && (
        <button type="button" className={`${ui.quietButton} w-full`} onClick={voice.startAudio}>
          Tap to hear the others
        </button>
      )}
      {voice.people.length > 0 ? (
        <ul className="space-y-2">
          {voice.people.map((p) => {
            const blocked = voice.isBlocked(p);
            const muted = voice.isMuted(p);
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
                  {blocked && <span className="text-muted"> · blocked</span>}
                </span>
                {!blocked && (
                  <button
                    type="button"
                    className="text-xs text-muted hover:text-fg"
                    onClick={() => voice.toggleMute(p)}
                  >
                    {muted ? "Unmute" : "Mute"}
                  </button>
                )}
                {!blocked && (
                  <button
                    type="button"
                    className="text-xs text-muted hover:text-fg"
                    onClick={() => voice.block(p)}
                  >
                    Block
                  </button>
                )}
                <button
                  type="button"
                  className="text-xs text-muted hover:text-danger disabled:opacity-50"
                  onClick={() => voice.report(p)}
                  disabled={voice.isReported(p)}
                >
                  {voice.isReported(p) ? "Reported" : "Report"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        status.kind === "on" && <p className="text-sm text-muted">Nobody else is on voice yet.</p>
      )}
    </div>
  );
}

/** The whole voice panel (for wide screens). */
export function VoicePanel({ voice }: { voice: Voice }) {
  if (!voice.available) {
    if (!voice.offReason || voice.offReason === "solo") return null;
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
        <MicButton voice={voice} />
      </div>
      <VoiceDetails voice={voice} />
    </div>
  );
}

/** Stand-alone voice panel: its own connection. Prefer TableTalk. */
export function VoiceChat({
  grant,
  onReport,
}: {
  grant: VoiceGrant | null;
  onReport: (name: string, reason: string) => void;
}) {
  const voice = useVoice(grant, onReport);
  return (
    <>
      <VoicePanel voice={voice} />
      <div ref={voice.audioRef} hidden />
    </>
  );
}
