"use client";

import {
  BOARD_COST,
  BOARDS,
  boardOf,
  CLEAN,
  hasBoard,
  type Progress,
  QUESTS,
  type Quest,
  type record,
  type Tally,
} from "@khelghar/sandhook";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { lobbyUi } from "@/components/lobby/ui";
import { LEVELS } from "./quality";
import type { Settings } from "./store";

export interface Outcome {
  quest: Quest;
  tally: Tally;
  news?: ReturnType<typeof record>;
  relics?: string[];
  daily?: { day: number; faster: boolean; streak: number };
}

export const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function Sheet({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current?.();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="absolute inset-0 z-10 flex items-end justify-center bg-black/45 sm:items-center">
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="max-h-[88%] w-full overflow-y-auto overscroll-contain rounded-t-md bg-surface p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] text-fg outline-none select-text sm:max-w-md sm:rounded-md sm:pb-5"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-heading text-3xl">{title}</h2>
          {onClose && (
            <button type="button" className={lobbyUi.quietButton} onClick={onClose}>
              Close
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

/** A mark earned: a filled iron, or the outline of one. */
function Mark({ on, name, note }: { on: boolean; name: string; note: string }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <svg
        viewBox="0 0 24 24"
        className={`size-6 shrink-0 ${on ? "text-accent" : "text-muted"}`}
        aria-hidden="true"
      >
        <path
          d="M12 2.5a3 3 0 0 1 1.2 5.75V13l4.3-2.6-1.4 5L12 21.5l-4.1-6.1-1.4-5 4.3 2.6V8.25A3 3 0 0 1 12 2.5Z"
          fill={on ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      <span className="font-semibold">{name}</span>
      <span className="ml-auto text-right text-sm text-muted">
        {on ? note : `${note}, not yet`}
      </span>
    </li>
  );
}

const relicName = (id: string) =>
  QUESTS.flatMap((q) => q.relics).find((r) => r.id === id)?.name ?? id;

export function ResultPanel({
  outcome,
  progress,
  onNext,
  onAgain,
  onCamp,
}: {
  outcome: Outcome;
  progress: Progress;
  onNext: () => void;
  onAgain: () => void;
  onCamp: () => void;
}) {
  const { quest, tally, news, daily } = outcome;
  const hunt = quest.kind === "hunt";
  const best = progress.best[quest.id];
  const heading = daily
    ? `Day ${daily.day}`
    : quest.kind === "sleeper"
      ? "It's awake"
      : hunt
        ? `${quest.title} is free`
        : "Across";
  const nextUp = QUESTS[QUESTS.findIndex((q) => q.id === quest.id) + 1];
  return (
    <Sheet title={heading}>
      <p className="mt-1 text-muted">
        {daily
          ? `${quest.title}, in ${clock(tally.time)}.${daily.streak > 1 ? ` ${daily.streak} days running.` : ""}`
          : quest.builds
            ? `The iron becomes ${quest.builds}.`
            : nextUp
              ? `${nextUp.title} is out here somewhere.`
              : ""}
      </p>
      <dl className="mt-4 grid grid-cols-3 gap-2 border-y border-line py-3">
        {(
          [
            ["Time", clock(tally.time)],
            ["Style", String(tally.style)],
            ["Top speed", `${Math.round(tally.topSpeed * 3.6)} km/h`],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="text-xl font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {daily ? (
        <p className="mt-3 text-sm text-muted">
          {daily.faster ? "Your best today." : `Your best today is ${clock(progress.daily.time)}.`}{" "}
          New sand tomorrow.
        </p>
      ) : (
        best && (
          <ul className="mt-1 divide-y divide-line">
            <Mark on={best.marks[0]} name="Swift" note={`under ${clock(quest.par)}`} />
            <Mark on={best.marks[1]} name="Clean" note={`at most ${CLEAN} falls or lost ropes`} />
            <Mark on={best.marks[2]} name="Found" note="what somebody left out there" />
          </ul>
        )
      )}
      {!!outcome.relics?.length && (
        <p className="mt-3 font-medium">
          You brought home a {outcome.relics.map((r) => relicName(r).toLowerCase()).join(" and a ")}
          .
        </p>
      )}
      {!!news?.boards.length && (
        <p className="mt-1 font-medium">
          There's a new board on the rack: {news.boards.map((b) => b.name).join(", ")}.
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          className={`${lobbyUi.button} flex-1`}
          onClick={daily ? onCamp : onNext}
        >
          {news?.ending
            ? "Look back"
            : quest.kind === "crossing" && nextUp
              ? `Ride on: ${nextUp.title}`
              : "To the camp"}
        </button>
        <button type="button" className={lobbyUi.secondaryButton} onClick={onAgain}>
          Again
        </button>
        {quest.kind === "crossing" && (
          <button type="button" className={lobbyUi.secondaryButton} onClick={onCamp}>
            Camp
          </button>
        )}
      </div>
    </Sheet>
  );
}

export function RidesPanel({
  progress,
  open,
  onRide,
  onEnding,
  onClose,
}: {
  progress: Progress;
  open: number;
  onRide: (q: Quest) => void;
  onEnding: (() => void) | null;
  onClose: () => void;
}) {
  return (
    <Sheet title="Rides" onClose={onClose}>
      <ol className="mt-3 divide-y divide-line border-y border-line">
        {QUESTS.map((q, i) => {
          const b = progress.best[q.id];
          const can = i < open;
          return (
            <li key={q.id}>
              <button
                type="button"
                disabled={!can}
                onClick={() => onRide(q)}
                className="flex min-h-14 w-full items-center gap-3 px-1 py-2 text-left hover:bg-surface-2 disabled:opacity-45 disabled:hover:bg-transparent"
              >
                <span className="w-6 text-right text-sm text-muted tabular-nums">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{can ? q.title : "Further out"}</span>
                  <span className="block truncate text-sm text-muted">
                    {b ? `Best ${clock(b.time)}` : can ? q.line : "Finish the ride before it"}
                  </span>
                </span>
                {b && (
                  <span className="text-sm text-muted">
                    {b.marks.filter(Boolean).length} of 3 marks
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      {onEnding && (
        <button type="button" className={`mt-4 ${lobbyUi.secondaryButton}`} onClick={onEnding}>
          See the ending again
        </button>
      )}
    </Sheet>
  );
}

const FEEL: Record<string, string> = {
  plank: "Honest wood. Does everything, forgives most of it.",
  keel: "Iron under the tail. Holds its edge, so it whips harder. Lands heavy.",
  feather: "Light and loose. Jumps highest and turns quickest.",
  runner: "Armoured like Grindle. The fastest, and it even holds on glass.",
};

export function BoardsPanel({
  progress,
  onPick,
  onClose,
}: {
  progress: Progress;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const now = boardOf(progress).id;
  return (
    <Sheet title="Boards" onClose={onClose}>
      <p className="mt-1 text-sm text-muted">
        Things you find out there buy new ones. You've found {progress.relics.length} of 10.
      </p>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {BOARDS.map((b) => {
          const have = hasBoard(progress, b.id);
          return (
            <li key={b.id}>
              <button
                type="button"
                disabled={!have}
                aria-pressed={now === b.id}
                onClick={() => onPick(b.id)}
                className="flex min-h-14 w-full items-center gap-3 px-1 py-2.5 text-left hover:bg-surface-2 disabled:opacity-50 disabled:hover:bg-transparent"
              >
                <span className="flex-1">
                  <span className="block font-semibold">{b.name}</span>
                  <span className="block text-sm text-muted">
                    {have ? FEEL[b.id] : `Bring home ${BOARD_COST[b.id]} finds`}
                  </span>
                </span>
                <span className="text-sm font-semibold">{now === b.id ? "Riding" : ""}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

export function FindsPanel({ progress, onClose }: { progress: Progress; onClose: () => void }) {
  return (
    <Sheet title="Finds" onClose={onClose}>
      <p className="mt-1 text-sm text-muted">
        One waits on a pile of stones somewhere in every ride, under a thin light.
      </p>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {QUESTS.map((q) =>
          q.relics.map((r) => {
            const have = progress.relics.includes(r.id);
            return (
              <li
                key={r.id}
                className={`flex justify-between gap-4 py-2 ${have ? "" : "text-muted"}`}
              >
                <span className="font-medium">{have ? r.name : "Not found"}</span>
                <span className="text-sm text-muted">{q.title}</span>
              </li>
            );
          }),
        )}
      </ul>
    </Sheet>
  );
}

function Choices({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  return (
    <div className="mt-4 space-y-4">
      <fieldset>
        <legend className={lobbyUi.label}>Picture</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {(["auto", ...LEVELS] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={settings.picture === l}
              className={lobbyUi.chip(settings.picture === l)}
              onClick={() => onChange({ ...settings, picture: l })}
            >
              {l === "auto" ? "Automatic" : l[0].toUpperCase() + l.slice(1)}
            </button>
          ))}
        </div>
      </fieldset>
      {(
        [
          ["gentle", "Gentler beasts", "Longer warnings and a stronger rope, from the next ride"],
          ["calm", "Calmer camera", "Less shake, lean and widening"],
        ] as const
      ).map(([key, name, note]) => (
        <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-accent"
            checked={settings[key]}
            onChange={(e) => onChange({ ...settings, [key]: e.target.checked })}
          />
          <span>
            <span className="block font-medium">{name}</span>
            <span className="block text-sm text-muted">{note}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

export function SettingsPanel({
  settings,
  onChange,
  onClose,
  onForget,
}: {
  settings: Settings;
  onChange: (s: Settings) => void;
  onClose: () => void;
  onForget: () => void;
}) {
  const [sure, setSure] = useState(false);
  return (
    <Sheet title="Settings" onClose={onClose}>
      <Choices settings={settings} onChange={onChange} />
      <Keys />
      <div className="mt-5 border-t border-line pt-4">
        {sure ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="w-full text-sm">
              Every ride, find and board is forgotten. The beasts get their iron back.
            </p>
            <button type="button" className={lobbyUi.secondaryButton} onClick={onForget}>
              Start over
            </button>
            <button type="button" className={lobbyUi.quietButton} onClick={() => setSure(false)}>
              Keep it all
            </button>
          </div>
        ) : (
          <button type="button" className={lobbyUi.quietButton} onClick={() => setSure(true)}>
            Start over
          </button>
        )}
      </div>
    </Sheet>
  );
}

function Keys() {
  return (
    <p className="mt-4 border-t border-line pt-4 text-sm text-muted">
      Touch: press anywhere to hold on, slide to lean, slide down to haul, let go to let go. Keys: A
      and D lean, Space holds, S hauls, P pauses.
    </p>
  );
}

export function PausePanel({
  quest,
  onResume,
  onAgain,
  onCamp,
  canCamp,
  settings,
  onSettings,
  onExit,
}: {
  quest: Quest | null;
  onResume: () => void;
  onAgain: () => void;
  onCamp: () => void;
  canCamp: boolean;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onExit: (() => void) | null;
}) {
  return (
    <Sheet title={quest?.title ?? "Paused"} onClose={onResume}>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className={`${lobbyUi.button} w-full`} onClick={onResume}>
          Ride on
        </button>
        <button type="button" className={`${lobbyUi.secondaryButton} flex-1`} onClick={onAgain}>
          Start again
        </button>
        {canCamp && (
          <button type="button" className={`${lobbyUi.secondaryButton} flex-1`} onClick={onCamp}>
            To the camp
          </button>
        )}
      </div>
      <Choices settings={settings} onChange={onSettings} />
      <Keys />
      {onExit && (
        <button type="button" className={`mt-4 ${lobbyUi.quietButton}`} onClick={onExit}>
          Exit full screen
        </button>
      )}
    </Sheet>
  );
}
