"use client";

/**
 * Table talk: voice and chat beside every online game, the same everywhere.
 *
 * - Wide screens (lg and up): a voice panel and a chat panel in the game's
 *   sidebar (either inline inside StageSplit or portaled into GameStage's
 *   full-screen desktop sidebar).
 * - Phones and tablets (< lg): nothing in the page flow (so the game keeps
 *   the screen). A floating dock with mic + chat button (and unread badge)
 *   floats over the game; in full screen it portals into GameStage's overlay,
 *   starts clear of bottom controls, and can be dragged anywhere.
 * - Quick messages (QUICK_TALK) send with one tap.
 *
 * Lines come from the shared lobby's "talk" stream (useGameRoom / useTalk) or
 * from a game's own chat mapped to TalkLine. Without onSay the chat is
 * read-only (solo games: the table's notes and bot lines).
 */
import { QUICK_TALK, TALK_MAX, type TalkLine, type VoiceGrant } from "@khelghar/lobby";
import {
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useGameStage, useInsideStageSidebar } from "@/components/game-stage";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { useVoice, type Voice } from "@/components/voice/use-voice";
import { MicButton, VoiceDetails, VoicePanel } from "@/components/voice/voice-chat";

export type ShownLine = TalkLine & { mine?: boolean };

const BUBBLE_MS = 4500;

function useIsDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return desktop;
}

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
  const stage = useGameStage();
  const insideSidebar = useInsideStageSidebar();
  const isDesktop = useIsDesktop();
  const shown = useMemo(
    () => lines.map((l) => ({ ...l, mine: l.mine ?? (!!meId && l.from === meId) })),
    [lines, meId],
  );

  const shouldPortalDesktop =
    stage.full &&
    isDesktop &&
    stage.sidebarEl !== null &&
    !insideSidebar &&
    (chat || voice.available);

  const { registerPortaledSidebar } = stage;
  useEffect(() => {
    if (!shouldPortalDesktop) return;
    return registerPortaledSidebar();
  }, [shouldPortalDesktop, registerPortaledSidebar]);

  const desktopContent = (
    <div
      className={
        stage.full
          ? "hidden lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-4"
          : "hidden space-y-4 lg:block"
      }
    >
      <VoicePanel voice={voice} />
      {chat && <ChatPanel lines={shown} onSay={onSay} fill={stage.full} />}
    </div>
  );

  const dockNode = <Dock lines={shown} onSay={onSay} voice={voice} chat={chat} full={stage.full} />;

  return (
    <>
      {shouldPortalDesktop && stage.sidebarEl
        ? createPortal(desktopContent, stage.sidebarEl)
        : desktopContent}
      {stage.full && stage.overlayEl
        ? createPortal(dockNode, stage.overlayEl)
        : !stage.full && dockNode}
      <div ref={voice.audioRef} hidden />
    </>
  );
}

// ---- wide screens -------------------------------------------------------------

function ChatPanel({
  lines,
  onSay,
  fill = false,
}: {
  lines: ShownLine[];
  onSay?: (text: string) => void;
  fill?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-2 border-t border-line pt-3 ${fill ? "min-h-0 flex-1" : ""}`}
    >
      <p className={ui.label}>{onSay ? "Chat" : "Table talk"}</p>
      <Lines lines={lines} className={fill ? "min-h-24 flex-1" : "h-44"} />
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
  full,
}: {
  lines: ShownLine[];
  onSay?: (text: string) => void;
  voice: Voice;
  chat: boolean;
  full: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const [bubbles, setBubbles] = useState<ShownLine[]>([]);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const firstCount = useRef<number | null>(null);
  const clusterRef = useRef<HTMLDivElement>(null);
  const dragOrigin = useRef<{ ox: number; oy: number; pw: number; ph: number } | null>(null);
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

  // Outside full screen, opening the sheet lifts the game above the sheet.
  useEffect(() => {
    if (!open || full) return;
    const stage = document.querySelector("[data-game-stage]");
    requestAnimationFrame(() => stage?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }, [open, full]);

  // Reset manual dock position when leaving full screen, and clamp on resize.
  useEffect(() => {
    if (!full) {
      setPos(null);
      return;
    }
    const clampCurrent = () => {
      setPos((cur) => {
        if (!cur) return cur;
        const el = clusterRef.current;
        const parent = el?.parentElement;
        if (!el || !parent) return cur;
        const maxX = Math.max(8, parent.clientWidth - el.offsetWidth - 8);
        const maxY = Math.max(8, parent.clientHeight - el.offsetHeight - 8);
        return {
          x: Math.max(8, Math.min(cur.x, maxX)),
          y: Math.max(8, Math.min(cur.y, maxY)),
        };
      });
    };
    window.addEventListener("resize", clampCurrent);
    return () => window.removeEventListener("resize", clampCurrent);
  }, [full]);

  const clampPos = useCallback((x: number, y: number) => {
    const el = clusterRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return { x, y };
    const maxX = Math.max(8, parent.clientWidth - el.offsetWidth - 8);
    const maxY = Math.max(8, parent.clientHeight - el.offsetHeight - 8);
    return { x: Math.max(8, Math.min(x, maxX)), y: Math.max(8, Math.min(y, maxY)) };
  }, []);

  const onHandleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!full || e.button !== 0) return;
    const el = clusterRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const er = el.getBoundingClientRect();
    const pr = parent.getBoundingClientRect();
    dragOrigin.current = {
      ox: e.clientX - er.left + pr.left,
      oy: e.clientY - er.top + pr.top,
      pw: pr.width,
      ph: pr.height,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };

  const onHandleMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragOrigin.current;
    if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    setPos(clampPos(e.clientX - d.ox, e.clientY - d.oy));
  };

  const onHandleUp = () => {
    if (!dragOrigin.current) return;
    dragOrigin.current = null;
    setDragging(false);
  };

  const onHandleKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!full) return;
    const step = 16;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    const el = clusterRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const pr = parent.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const base = pos ?? { x: er.left - pr.left, y: er.top - pr.top };
    const next = clampPos(base.x + d[0], base.y + d[1]);
    setPos(next);
    setAnnouncement("Dock moved");
  };

  if (!chat && !voice.available) return null;

  // In full screen, bubbles drop below when the dock sits in the upper half.
  const inUpperHalf =
    full &&
    (pos === null ||
      pos.y < (clusterRef.current?.parentElement?.clientHeight ?? window.innerHeight) / 2);

  const bubbleNodes = bubbles.map((b) => (
    <button
      type="button"
      key={b.id}
      onClick={() => setOpen(true)}
      className="k-talk-bubble max-w-[78vw] rounded-[6px] bg-surface/95 px-3 py-1.5 text-left text-sm shadow-lg ring-1 ring-line backdrop-blur"
    >
      <b>{b.name}: </b>
      {b.text}
    </button>
  ));

  const controlsRow = (
    <div className="flex items-center gap-1.5">
      {full && (
        <button
          type="button"
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
          onLostPointerCapture={onHandleUp}
          onKeyDown={onHandleKey}
          aria-label="Move chat and mic dock. Use arrow keys to move."
          className={`flex h-11 w-7 items-center justify-center rounded-[6px] bg-surface/90 text-muted shadow-lg ring-1 ring-line backdrop-blur touch-none ${
            dragging ? "cursor-grabbing text-fg" : "cursor-grab"
          }`}
          style={{ WebkitUserSelect: "none", userSelect: "none" }}
        >
          <GripIcon />
        </button>
      )}
      {voice.available && <DockMic voice={voice} />}
      {chat && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="relative flex h-11 items-center gap-1.5 rounded-[6px] bg-surface/95 px-3 text-sm font-semibold shadow-lg ring-1 ring-line backdrop-blur"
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
  );

  return (
    <div className={full ? "contents" : "lg:hidden"}>
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>
      {!open && (
        <div
          ref={clusterRef}
          className={`${
            full ? "pointer-events-auto absolute z-10" : "fixed right-3 z-40"
          } flex flex-col items-end gap-2`}
          style={
            full
              ? pos
                ? { left: pos.x, top: pos.y }
                : { top: "0.5rem", right: "0.75rem" }
              : { bottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }
          }
        >
          {inUpperHalf ? (
            <>
              {controlsRow}
              {bubbleNodes}
            </>
          ) : (
            <>
              {bubbleNodes}
              {controlsRow}
            </>
          )}
        </div>
      )}
      {/* Outside full screen, leave room to scroll the game up above the open sheet. */}
      {open && !full && <div aria-hidden className="h-[55dvh]" />}
      {open && full && (
        <button
          type="button"
          aria-label="Close chat"
          onClick={() => setOpen(false)}
          className="pointer-events-auto absolute inset-0 bg-black/25"
        />
      )}
      {open && (
        <section
          className={`${
            full ? "pointer-events-auto absolute inset-x-0 z-10" : "fixed inset-x-0 z-40"
          } flex max-h-[min(58dvh,26rem)] flex-col gap-2 rounded-t-[10px] border-t border-line bg-surface/95 px-3 pt-2.5 shadow-[0_-8px_24px_rgba(0,0,0,0.28)] backdrop-blur`}
          style={{
            bottom: inset,
            maxHeight: inset ? `calc(100% - ${inset}px - 0.5rem)` : undefined,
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
      className={`flex h-11 w-11 items-center justify-center rounded-[6px] shadow-lg ring-1 backdrop-blur transition disabled:opacity-50 ${
        voice.micOn ? "bg-accent text-accent-fg ring-accent" : "bg-surface/95 text-muted ring-line"
      } ${voice.micOn && voice.speaking ? "ring-4" : ""}`}
    >
      <MicIcon off={!voice.micOn} />
    </button>
  );
}

function GripIcon() {
  return (
    <svg viewBox="0 0 12 20" className="h-4 w-3" fill="currentColor" aria-hidden>
      <circle cx="3.5" cy="4" r="1.3" />
      <circle cx="8.5" cy="4" r="1.3" />
      <circle cx="3.5" cy="10" r="1.3" />
      <circle cx="8.5" cy="10" r="1.3" />
      <circle cx="3.5" cy="16" r="1.3" />
      <circle cx="8.5" cy="16" r="1.3" />
    </svg>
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
