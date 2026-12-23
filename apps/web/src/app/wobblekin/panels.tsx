"use client";

import {
  genomeOf,
  ISLANDS,
  type Island,
  islandById,
  isOpen,
  type Kin,
  kinById,
  nameText,
  RELAY,
  type Ribbon,
  ribbonFor,
  type State,
  shareCode,
  VOYAGE,
} from "@khelghar/wobblekin";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { lobbyUi } from "@/components/lobby/ui";
import { Portrait } from "./portrait";

export const seconds = (t: number) => `${t.toFixed(1)} s`;
export const metres = (m: number) => `${m.toFixed(1)} m`;
export const RIBBONS = ["", "Home", "Silver ribbon", "Gold ribbon"] as const;

/** A sheet over the scene. Escape or the button closes it; focus goes in and comes back. */
export function Sheet({
  title,
  onClose,
  children,
  close = "Close",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  close?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shut = useRef(onClose);
  shut.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Tab" && box.current) {
        // Round and round inside the sheet.
        const all = [...box.current.querySelectorAll<HTMLElement>("button:enabled, input")];
        const end = e.shiftKey ? all[0] : all[all.length - 1];
        const now = document.activeElement;
        if (now === end || now === box.current || !box.current.contains(now)) {
          e.preventDefault();
          (e.shiftKey ? all[all.length - 1] : all[0])?.focus();
        }
        return;
      }
      if (e.key !== "Escape") return;
      e.stopPropagation();
      shut.current();
    };
    // On the window: a button that turns itself off drops the focus out of the sheet.
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="absolute inset-0 z-20 flex items-end justify-center bg-black/35 sm:items-center sm:p-6">
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="flex max-h-[92%] w-full max-w-xl flex-col rounded-t-md bg-bg text-fg shadow-xl outline-none sm:rounded-md"
      >
        <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3">
          <h2 className="text-xl">{title}</h2>
          <button type="button" className={lobbyUi.quietButton} onClick={onClose}>
            {close}
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4">{children}</div>
      </div>
    </div>
  );
}

/** One to three notched ribbons, so the count reads without colour. */
export function RibbonMark({ ribbon }: { ribbon: Ribbon }) {
  return (
    <svg
      viewBox="0 0 42 16"
      className="h-4 w-[2.6rem] shrink-0"
      role="img"
      aria-label={RIBBONS[ribbon] || "Not home yet"}
    >
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M${2 + i * 14} 1h10v14l-5-4-5 4z`}
          className={i < ribbon ? "fill-accent stroke-accent" : "fill-none stroke-line"}
          strokeWidth="1.4"
        />
      ))}
    </svg>
  );
}

export function IslandsSheet({
  state,
  tide,
  onSail,
  onEnding,
  onRestart,
  onClose,
}: {
  state: State;
  tide: Island;
  onSail: (id: string) => void;
  onEnding: (() => void) | null;
  onRestart: () => void;
  onClose: () => void;
}) {
  const row = (island: Island, i: number | null) => {
    const open = isOpen(state, island.id);
    const win = state.wins[island.id];
    const here = state.island === island.id;
    return (
      <li key={island.id} className="border-b border-line last:border-0">
        <button
          type="button"
          disabled={!open}
          aria-current={here ? "location" : undefined}
          onClick={() => onSail(island.id)}
          className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-45"
        >
          <span className="w-6 shrink-0 text-right font-heading text-lg text-muted">{i ?? ""}</span>
          <span className="min-w-0 flex-1">
            <span className="font-semibold">
              {island.name}
              {here && <span className="font-normal text-muted"> (you are here)</span>}
            </span>
            <span className="block text-sm text-muted">
              {win
                ? `${nameText(win.name)}, ${seconds(win.time)}`
                : open
                  ? island.ask
                  : "Win the island before it first"}
            </span>
          </span>
          <RibbonMark ribbon={ribbonFor(island, win?.time ?? null)} />
        </button>
      </li>
    );
  };
  return (
    <Sheet title="Where to?" onClose={onClose}>
      <ul>
        {ISLANDS.map((x, i) => row(x, i + 1))}
        {RELAY.map((x, i) => row(x, ISLANDS.length + i + 1))}
      </ul>
      <h3 className="mt-5 text-lg">Today&apos;s tide island</h3>
      <p className="text-sm text-muted">
        A new one washes up every day, the same for everybody. It opens once somebody has got home
        on First Shore.
      </p>
      <ul className="mt-1">{row(tide, null)}</ul>
      <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
        {onEnding && (
          <button type="button" className={lobbyUi.quietButton} onClick={onEnding}>
            The way home
          </button>
        )}
        <button type="button" className={lobbyUi.quietButton} onClick={onRestart}>
          Start over
        </button>
      </div>
    </Sheet>
  );
}

/** Walk the family: parents above, children below, tap anyone to stand with them. */
export function FamilySheet({
  state,
  start,
  onClose,
}: {
  state: State;
  start: number;
  onClose: () => void;
}) {
  const [at, setAt] = useState(start);
  const me = kinById(state, at);
  if (!me) return null;
  const parents = [me.mum, me.dad].filter((p) => p !== null);
  const kids = state.kin.filter((k) => k.mum === me.id || k.dad === me.id);
  const person = (k: Kin, note?: string) => (
    <button
      key={k.id}
      type="button"
      onClick={() => setAt(k.id)}
      className="flex w-[5.6rem] flex-col items-center rounded-[5px] px-1 py-2 text-sm hover:bg-surface-2"
    >
      <Portrait genome={genomeOf(k)} className="h-16 w-16" />
      <span className="mt-1 max-w-full truncate font-semibold">{nameText(k.name)}</span>
      {note && <span className="text-xs text-muted">{note}</span>}
    </button>
  );
  const from = islandById(me.from)?.name ?? "the sea";
  const wins = VOYAGE.filter((i) => state.wins[i.id]?.kin === me.id);
  return (
    <Sheet title="Family" onClose={onClose}>
      <div className="flex min-h-28 flex-wrap items-end justify-center gap-2">
        {parents.length === 0 ? (
          <p className="pb-4 text-center text-sm text-muted">
            {me.from === ISLANDS[0].id
              ? "One of the first six. Nobody knows who came before."
              : `Found on the beach at ${from}. Nobody knows who came before.`}
          </p>
        ) : (
          parents.map((id) => {
            const p = kinById(state, id);
            return p ? (
              person(p)
            ) : (
              <p key={id} className="w-[5.6rem] pb-4 text-center text-sm text-muted">
                Wandered off long ago
              </p>
            );
          })
        )}
      </div>
      <Branch many={parents.length} />
      <div className="mx-auto flex max-w-sm items-center gap-4 rounded-md bg-surface px-4 py-3 ring-1 ring-line">
        <Portrait genome={genomeOf(me)} className="h-24 w-24 shrink-0" />
        <div className="min-w-0 text-sm">
          <p className="font-heading text-xl">{nameText(me.name)}</p>
          <p className="text-muted">
            {me.gen === 0 ? "First generation" : `Generation ${me.gen}`},{" "}
            {me.gen === 0 ? "found on" : "hatched on"} {from}
            {me.clay ? ", shaped by hand" : ""}
          </p>
          {wins.length > 0 && (
            <p className="mt-1">Holds the best time on {wins.map((w) => w.name).join(", ")}.</p>
          )}
        </div>
      </div>
      <Branch many={kids.length} down />
      <div className="flex flex-wrap items-start justify-center gap-2">
        {kids.length ? (
          kids.map((k) => person(k, state.camp.includes(k.id) ? "in camp" : undefined))
        ) : (
          <p className="pt-3 text-sm text-muted">No children yet.</p>
        )}
      </div>
    </Sheet>
  );
}

function Branch({ many, down = false }: { many: number; down?: boolean }) {
  if (!many) return <div className="h-3" />;
  const d = down ? "M50 0V8M20 16Q20 8 50 8T80 16" : "M50 16V8M30 0Q30 8 50 8T70 0";
  return (
    <svg viewBox="0 0 100 16" className="mx-auto h-5 w-40 text-line" aria-hidden>
      <path d={many === 1 ? "M50 0V16" : d} fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export interface Guest {
  id: number;
  genome: readonly number[];
  name: string;
}

export function FriendsSheet({
  mine,
  guests,
  onAdd,
  onRemove,
  onClose,
}: {
  mine: Kin[];
  guests: Guest[];
  onAdd: (text: string) => string | null;
  onRemove: (id: number) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const copy = async (k: Kin) => {
    const url = `${window.location.origin}/wobblekin?friend=${shareCode(genomeOf(k), k.name)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(k.id);
    } catch {
      setNote("This browser won't copy by itself. Select the code and copy it.");
    }
  };
  return (
    <Sheet title="Race a friend's" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const problem = onAdd(text);
          setNote(problem);
          if (!problem) setText("");
        }}
      >
        <label htmlFor="wk-code" className={lobbyUi.label}>
          A friend&apos;s code or link
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="wk-code"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className={lobbyUi.input}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          <button type="submit" className={lobbyUi.button} disabled={!text.trim()}>
            Invite
          </button>
        </div>
        <p role="status" className="mt-2 min-h-5 text-sm text-muted">
          {note ??
            (guests.length ? "" : "Their creature will line up in your races on this visit.")}
        </p>
      </form>
      {guests.length > 0 && (
        <ul className="mb-4">
          {guests.map((g) => (
            <li key={g.id} className="flex items-center gap-3 border-b border-line py-2">
              <Portrait genome={g.genome} className="h-12 w-12" />
              <span className="flex-1 font-semibold">{g.name}</span>
              <button type="button" className={lobbyUi.quietButton} onClick={() => onRemove(g.id)}>
                Wave goodbye
              </button>
            </li>
          ))}
        </ul>
      )}
      <h3 className="mt-3 text-lg">Send one of yours</h3>
      <ul>
        {mine.map((k) => (
          <li
            key={k.id}
            className="flex items-center gap-3 border-b border-line py-2 last:border-0"
          >
            <Portrait genome={genomeOf(k)} className="h-12 w-12 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{nameText(k.name)}</span>
              <span className="block break-all font-mono text-xs text-muted select-all">
                {shareCode(genomeOf(k), k.name)}
              </span>
            </span>
            <button type="button" className={lobbyUi.quietButton} onClick={() => void copy(k)}>
              {copied === k.id ? "Copied" : "Copy link"}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/** Everyone's home. */
export function EndingSheet({
  state,
  time,
  onClose,
}: {
  state: State;
  time: number;
  onClose: () => void;
}) {
  const nests = Object.values(state.nests).reduce((a, b) => a + b, 0);
  const gen = Math.max(...state.kin.map((k) => k.gen));
  const ribbons = VOYAGE.reduce((n, i) => n + ribbonFor(i, state.wins[i.id]?.time ?? null), 0);
  return (
    <Sheet title="Everyone is home" onClose={onClose} close="Back to camp">
      <p>
        Six creatures that had never taken a step washed up on First Shore. {gen} generations and{" "}
        {nests} nests later, their family carried the lantern all the way home in{" "}
        <strong>{seconds(time)}</strong>.
      </p>
      <ol className="mt-4">
        {VOYAGE.map((i) => {
          const w = state.wins[i.id];
          return w ? (
            <li
              key={i.id}
              className="flex items-center gap-3 border-b border-line py-1.5 last:border-0"
            >
              <Portrait genome={genomeOf(w)} className="h-12 w-12 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{nameText(w.name)}</span>
                <span className="block text-sm text-muted">
                  {i.name}, {seconds(w.time)}
                </span>
              </span>
              <RibbonMark ribbon={ribbonFor(i, w.time)} />
            </li>
          ) : null;
        })}
      </ol>
      <p className="mt-4 text-muted">
        {ribbons} of {VOYAGE.length * 3} ribbons. Faster champions on any stretch make a faster
        relay, and a new tide island washes up every day.
      </p>
    </Sheet>
  );
}
