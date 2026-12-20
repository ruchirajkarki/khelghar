"use client";

/**
 * Table talk: voice and chat beside every online game, the same everywhere.
 *
 * - Wide screens (lg and up): a voice panel and a chat panel in the game's
 *   side column, where TableTalk is placed.
 * - Phones and tablets: nothing in the page flow (so the game keeps the
 *   screen). A small dock floats in the corner instead: the mic button and a
 *   chat button with an unread count. New lines pop up as short bubbles over
 *   the game and fade; the chat button opens a sheet over the lower part of
 *   the screen, so the game stays in view above it, and the sheet rides
 *   above the on-screen keyboard.
 * - Quick messages (QUICK_TALK) send with one tap.
 *
 * Lines come from the shared lobby's "talk" stream (useGameRoom / useTalk) or
 * from a game's own chat mapped to TalkLine. Without onSay the chat is
 * read-only (solo games: the table's notes and bot lines).
 */
import { QUICK_TALK, TALK_MAX, type TalkLine, type VoiceGrant } from "@khelghar/lobby";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { useVoice, type Voice } from "@/components/voice/use-voice";
import { MicButton, VoiceDetails, VoicePanel } from "@/components/voice/voice-chat";

export type ShownLine = TalkLine & { mine?: boolean };

const BUBBLE_MS = 4500;

export function TableTalk({
  lines,
  meId,
  onSay,
  voice: grant,
  onReport,
  chat = true,
}: {
  lines: ShownLine[];
  /** My session id, to mark my own lines (or set `mine` on each line). */
  meId?: string | null;
  /** Send a line. Without it the chat is read-only. */
  onSay?: (text: string) => void;
  voice?: VoiceGrant | null;
  onReport?: (name: string, reason: string) => void;
  /** False for games whose chat is part of play (draw and guess): voice only. */
  chat?: boolean;
}) {
  const voice = useVoice(grant, onReport);
  const shown = useMemo(
    () => lines.map((l) => ({ ...l, mine: l.mine ?? (!!meId && l.from === meId) })),
    [lines, meId],
  );
  return (
    <>
      <div className="hidden space-y-4 lg:block">
        <VoicePanel voice={voice} />
        {chat && <ChatPanel lines={shown} onSay={onSay} />}
      </div>
      <Dock lines={shown} onSay={onSay} voice={voice} chat={chat} />
      <div ref={voice.audioRef} hidden />
    </>
  );
}

// ---- wide screens -------------------------------------------------------------

function ChatPanel({ lines, onSay }: { lines: ShownLine[]; onSay?: (text: string) => void }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <p className={ui.label}>{onSay ? "Chat" : "Table talk"}</p>
      <Lines lines={lines} className="h-44" />
      {onSay && <QuickTalk onSay={onSay} />}
      {onSay && <SayBox onSay={onSay} />}
    </div>
  );
}

// ---- shared bits ----------------------------------------------------------------

function Lines({ lines, className }: { lines: ShownLine[]; className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll down whenever a line arrives
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [lines]);
  return (
    <div
      ref={ref}
      className={`${className} space-y-1 overflow-y-auto overscroll-contain text-sm`}
      aria-live="polite"
    >
      {lines.length === 0 && <p className="text-muted">Nothing said yet.</p>}
      {lines.map((l) => (
        <Line key={l.id} line={l} />
      ))}
    </div>
  );
}

function Line({ line }: { line: ShownLine }) {
  if (line.kind === "note") return <p className="text-muted italic">{line.text}</p>;
  return (
    <p className="break-words">
      <b className={line.mine ? "text-accent" : undefined}>{line.mine ? "You" : line.name}: </b>
      {line.text}
    </p>
  );
}

function QuickTalk({ onSay }: { onSay: (text: string) => void }) {
  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
      {QUICK_TALK.map((q) => (
        <button
          type="button"
          key={q}
          className="shrink-0 rounded-[5px] bg-surface-2 px-2.5 py-1 text-sm ring-1 ring-line hover:ring-accent"
          onClick={() => onSay(q)}
        >
          {q}
        </button>
      ))}
    </div>
  );
}

function SayBox({
  onSay,
  autoFocus = false,
}: {
  onSay: (text: string) => void;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    onSay(clean);
    setText("");
  };
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        className={ui.input}
        value={text}
        maxLength={TALK_MAX}
        onChange={(e) => setText(e.target.value)}
        placeholder="Say something…"
        aria-label="Chat message"
        enterKeyHint="send"
        // biome-ignore lint/a11y/noAutofocus: the sheet was opened to type
        autoFocus={autoFocus}
      />
      <button type="submit" className={ui.quietButton}>
        Send
      </button>
    </form>
  );
}

// ---- phones ---------------------------------------------------------------------

/** How far the on-screen keyboard pushes up from the bottom, in px. */
function useKeyboardInset(active: boolean) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) return;
    const update = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      setInset(0);
    };
  }, [active]);
  return inset;
}

function Dock({
  lines,
  onSay,
  voice,
  chat,
}: {
  lines: ShownLine[];
  onSay?: (text: string) => void;
  voice: Voice;
  chat: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const [bubbles, setBubbles] = useState<ShownLine[]>([]);
  const firstCount = useRef<number | null>(null);
  const inset = useKeyboardInset(open);

  // Count what arrives while the sheet is closed: others' words, not notes.
  const talkLines = useMemo(() => lines.filter((l) => l.kind !== "note"), [lines]);
  const fromOthers = talkLines.filter((l) => !l.mine).length;
  useEffect(() => {
    if (firstCount.current === null) {
      // Lines already there when we arrived (history) aren't news.
      firstCount.current = fromOthers;
      setSeen(fromOthers);
    }
  }, [fromOthers]);
  useEffect(() => {
    if (open) setSeen(fromOthers);
  }, [open, fromOthers]);
  const unread = Math.max(0, fromOthers - seen);

  // Pop the newest line from someone else over the game for a moment.
  const lastId = talkLines.at(-1)?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new last line matters
  useEffect(() => {
    const last = talkLines.at(-1);
    if (!last || last.mine || open || firstCount.current === null) return;
    if (fromOthers <= (firstCount.current ?? 0)) return;
    setBubbles((b) => [...b.filter((x) => x.id !== last.id), last].slice(-2));
    const id = setTimeout(() => setBubbles((b) => b.filter((x) => x.id !== last.id)), BUBBLE_MS);
    return () => clearTimeout(id);
  }, [lastId]);
  useEffect(() => {
    if (open) setBubbles([]);
  }, [open]);

  // Opening the sheet lifts the game to the top of the screen, so the sheet
  // covers what's below the game rather than the game itself.
  useEffect(() => {
    if (!open) return;
    const stage = document.querySelector("[data-game-stage]");
    requestAnimationFrame(() => stage?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }, [open]);

  if (!chat && !voice.available) return null;

  return (
    <div className="lg:hidden">
      {!open && (
        <div
          className="fixed right-3 z-40 flex flex-col items-end gap-2"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}
        >
          {bubbles.map((b) => (
            <button
              type="button"
              key={b.id}
              onClick={() => setOpen(true)}
              className="k-talk-bubble max-w-[78vw] rounded-[6px] bg-surface/95 px-3 py-1.5 text-left text-sm shadow-lg ring-1 ring-line backdrop-blur"
            >
              <b>{b.name}: </b>
              {b.text}
            </button>
          ))}
          <div className="flex gap-2">
            {voice.available && <DockMic voice={voice} />}
            {chat && (
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="relative flex h-11 items-center gap-1.5 rounded-[6px] bg-surface px-3 text-sm font-semibold shadow-lg ring-1 ring-line"
                aria-label={unread ? `Chat, ${unread} new` : "Chat"}
              >
                <ChatIcon />
                Chat
                {unread > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-5 rounded-[5px] bg-accent px-1 text-center text-xs leading-5 text-accent-fg">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      )}
      {/* Room to scroll the game up above the open sheet. */}
      {open && <div aria-hidden className="h-[55dvh]" />}
      {open && (
        <section
          className="fixed inset-x-0 z-40 flex max-h-[55dvh] flex-col gap-2 rounded-t-[10px] border-t border-line bg-surface px-3 pt-2 shadow-[0_-8px_24px_rgba(0,0,0,0.25)]"
          style={{
            bottom: inset,
            paddingBottom: inset ? "0.5rem" : "calc(env(safe-area-inset-bottom) + 0.5rem)",
          }}
          aria-label="Table talk"
        >
          <div className="flex items-center gap-2">
            <p className={`${ui.label} flex-1`}>{chat ? "Chat" : "Voice chat"}</p>
            {voice.available && <MicButton voice={voice} compact />}
            <button
              type="button"
              className={`${ui.quietButton} px-3 py-1.5`}
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </div>
          {voice.available && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted">
                Voice · {voice.people.length} {voice.people.length === 1 ? "other" : "others"}
              </summary>
              <div className="pt-2">
                <VoiceDetails voice={voice} />
              </div>
            </details>
          )}
          {chat && <Lines lines={lines} className="min-h-16 flex-1" />}
          {chat && onSay && <QuickTalk onSay={onSay} />}
          {chat && onSay && <SayBox onSay={onSay} />}
        </section>
      )}
    </div>
  );
}

function DockMic({ voice }: { voice: Voice }) {
  return (
    <button
      type="button"
      onClick={() => void voice.toggleMic()}
      disabled={!voice.joined}
      aria-pressed={voice.micOn}
      aria-label={voice.micOn ? "Mic on, tap to mute" : "Mic off, tap to talk"}
      className={`flex h-11 w-11 items-center justify-center rounded-[6px] shadow-lg ring-1 transition disabled:opacity-50 ${
        voice.micOn ? "bg-accent text-accent-fg ring-accent" : "bg-surface text-muted ring-line"
      } ${voice.micOn && voice.speaking ? "ring-4" : ""}`}
    >
      <MicIcon off={!voice.micOn} />
    </button>
  );
}

function MicIcon({ off }: { off: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
      {off && <path d="M4 4l16 16" strokeLinecap="round" />}
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <path d="M4 5h16v11H9l-5 4z" strokeLinejoin="round" />
    </svg>
  );
}

/** A game's own chat line (seat null = a note from the table). */
export interface SeatLine {
  id: number;
  seat: number | null;
  name: string;
  text: string;
}

/** Map a game's own chat lines to TalkLines for TableTalk. */
export function fromSeatLines(lines: readonly SeatLine[], mySeat: number | null): ShownLine[] {
  return lines.map((l) => ({
    id: String(l.id),
    at: 0,
    kind: l.seat === null ? "note" : "player",
    name: l.seat === null ? null : l.name,
    from: null,
    text: l.text,
    mine: l.seat !== null && l.seat === mySeat,
  }));
}
