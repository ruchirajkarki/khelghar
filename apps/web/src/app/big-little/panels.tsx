import { CHAPTERS, type Chapter, dayKey, dayNumber } from "@khelghar/big-little";
import type { ReactNode } from "react";
import { type Best, buttonCount, clock, type Medal, medal, type Progress } from "./progress";

const main =
  "inline-flex min-h-11 items-center justify-center rounded-[5px] bg-[#ffd36b] px-6 py-2.5 text-lg font-semibold text-[#2a1b05] shadow-[inset_0_-2px_0_rgb(0_0_0/0.22)] transition-[filter] hover:brightness-110 disabled:opacity-60";
const quiet =
  "inline-flex min-h-11 items-center justify-center rounded-[5px] bg-[#10181c]/55 px-4 py-2 font-semibold text-[#fff8ea] ring-1 ring-inset ring-[#fff8ea]/40 transition-colors hover:bg-[#10181c]/80";
const sheet =
  "absolute inset-0 z-30 overflow-y-auto overscroll-contain bg-[#131c21]/88 touch-pan-y";

const MEDAL: Record<Medal, [string, string]> = {
  gold: ["Gold", "#ffcf5a"],
  silver: ["Silver", "#d3dce2"],
  bronze: ["Bronze", "#d99a63"],
};

function Coin({ of }: { of: Medal }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="-11 -11 22 22"
      role="img"
      aria-label={`${MEDAL[of][0]} time`}
    >
      <circle r="9.5" fill={MEDAL[of][1]} stroke="#1a1208" strokeOpacity="0.5" />
      <circle r="6.6" fill="none" stroke="#1a1208" strokeOpacity="0.35" />
      <text textAnchor="middle" y="3.6" fontSize="10" fontWeight="700" fill="#2a1b05">
        {MEDAL[of][0][0]}
      </text>
    </svg>
  );
}

export function Title({
  progress,
  onPlay,
  onMap,
  onDaily,
  busy,
}: {
  progress: Progress;
  onPlay: () => void;
  onMap: () => void;
  onDaily: () => void;
  busy: boolean;
}) {
  const begun = progress.at || Object.keys(progress.best).length > 0;
  const today = progress.days[dayKey(new Date())];
  return (
    <div
      data-ui
      className="absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-b from-[#0f1a20]/55 via-transparent to-[#0f1a20]/75 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-10"
    >
      <div className="drop-shadow-[0_3px_8px_rgb(0_0_0/0.55)]">
        <h2 className="flex items-end leading-none">
          <span className="font-heading text-[7.2rem] leading-[0.78] text-[#fff3d6] sm:text-[12rem]">
            Big
          </span>
          <span className="mb-1 ml-2 font-heading text-[1.55rem] leading-none text-[#ffd36b] sm:mb-2 sm:ml-4 sm:text-[2.3rem]">
            Little
          </span>
        </h2>
        <p className="mt-4 max-w-[30ch] text-lg leading-snug sm:mt-6 sm:max-w-[40ch] sm:text-xl">
          Be as small as a beetle or as big as a house. Keep your speed when you change.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={main} onClick={onPlay} disabled={busy}>
          {busy ? "One moment" : begun ? "Carry on" : "Play"}
        </button>
        <button type="button" className={quiet} onClick={onDaily} disabled={busy}>
          Today's parcels{today ? `, ${clock(today.time)}` : ""}
        </button>
        <button type="button" className={quiet} onClick={onMap}>
          Chapters
        </button>
      </div>
    </div>
  );
}

function Row({
  c,
  best,
  open,
  now,
  busy,
  onPick,
}: {
  c: Chapter;
  best?: Best;
  open: boolean;
  now: boolean;
  busy: boolean;
  onPick: () => void;
}) {
  return (
    <li className="border-t border-[#fff8ea]/20 last:border-b">
      <button
        type="button"
        disabled={!open || busy}
        onClick={onPick}
        className="flex w-full items-center gap-4 py-3 text-left transition-colors enabled:hover:bg-[#fff8ea]/8 disabled:opacity-45"
      >
        <span className="w-9 shrink-0 text-center font-heading text-3xl text-[#ffd36b]">
          {c.number}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold leading-tight">
            {c.title}
            {now && <span className="ml-2 text-sm font-medium text-[#ffd36b]">next</span>}
          </span>
          <span className="block text-[15px] leading-snug text-[#fff8ea]/80">
            {open ? c.about : "Finish the one before it first."}
          </span>
        </span>
        {best && (
          <span className="flex shrink-0 items-center gap-2 tabular-nums">
            {clock(best.time)} <Coin of={medal(c, best.time)} />
          </span>
        )}
      </button>
    </li>
  );
}

export function ChapterMap({
  progress: p,
  busy,
  onBack,
  onPick,
  onResume,
  onDaily,
  onWander,
  onEnding,
}: {
  progress: Progress;
  busy: boolean;
  onBack: () => void;
  onPick: (c: Chapter) => void;
  onResume: () => void;
  onDaily: () => void;
  onWander: () => void;
  onEnding: () => void;
}) {
  const next = CHAPTERS.findIndex((c) => !p.best[c.id]);
  const day = dayKey(new Date());
  const today = p.days[day];
  const at = p.at && CHAPTERS.find((c) => c.id === p.at?.chapter);
  return (
    <div data-ui className={sheet}>
      <div className="mx-auto max-w-2xl p-5 pb-12 sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-3xl">Chapters</h2>
          <button type="button" className={quiet} onClick={onBack}>
            Back
          </button>
        </div>
        <p className="mt-2 text-[#fff8ea]/85">
          {p.buttons.length} of {buttonCount()} brass buttons found
        </p>
        {at && (
          <button type="button" className={`${main} mt-4`} onClick={onResume} disabled={busy}>
            Carry on with {at.title}
          </button>
        )}
        <ol className="mt-5">
          {CHAPTERS.map((c, i) => (
            <Row
              key={c.id}
              c={c}
              best={p.best[c.id]}
              open={next < 0 || i <= next}
              now={i === next && !at}
              busy={busy}
              onPick={() => onPick(c)}
            />
          ))}
        </ol>
        <h3 className="mt-8 font-heading text-2xl">Every day</h3>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-y border-[#fff8ea]/20 py-3">
          <div className="min-w-0">
            <p className="text-lg font-semibold">Parcel round {dayNumber(day)}</p>
            <p className="text-[15px] text-[#fff8ea]/80">
              Eight parcels, eight doors, each at its own size.
              {today ? ` Today: ${clock(today.time)}.` : ""}
              {p.streak > 1 ? ` ${p.streak} days running.` : ""}
            </p>
          </div>
          <button type="button" className={quiet} onClick={onDaily} disabled={busy}>
            {today ? "Beat it" : "Deliver"}
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#fff8ea]/20 py-3">
          <div className="min-w-0">
            <p className="text-lg font-semibold">Wander</p>
            <p className="text-[15px] text-[#fff8ea]/80">
              The whole town, no hurry. Look for the Constable's buttons.
            </p>
          </div>
          <button
            type="button"
            className={quiet}
            onClick={onWander}
            disabled={busy || !p.best.whistle}
          >
            {p.best.whistle ? "Go for a walk" : "After chapter 1"}
          </button>
        </div>
        {p.best.model && (
          <div className="flex items-center justify-between gap-3 border-b border-[#fff8ea]/20 py-3">
            <p className="text-lg font-semibold">The ending</p>
            <button type="button" className={quiet} onClick={onEnding} disabled={busy}>
              Watch again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function Pause({
  chapter,
  time,
  onBack,
  onAgain,
  onLeave,
  children,
}: {
  chapter: Chapter;
  time: string;
  onBack: () => void;
  onAgain: () => void;
  onLeave: () => void;
  children: ReactNode;
}) {
  return (
    <div data-ui className={sheet}>
      <div className="mx-auto grid min-h-full max-w-md content-center gap-5 p-6">
        <div>
          <h2 className="font-heading text-3xl">{chapter.title}</h2>
          <p className="mt-1 tabular-nums text-[#fff8ea]/80">{time} so far</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={main} onClick={onBack}>
            Carry on
          </button>
          <button type="button" className={quiet} onClick={onAgain}>
            Start over
          </button>
          <button type="button" className={quiet} onClick={onLeave}>
            Chapters
          </button>
        </div>
        {children}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-[#fff8ea]/20 pt-4 text-[15px]">
          <dt className="font-semibold">Move</dt>
          <dd className="text-[#fff8ea]/85">Left thumb, or WASD</dd>
          <dt className="font-semibold">Jump</dt>
          <dd className="text-[#fff8ea]/85">
            Tap on the right, or Space. Hold it to float when tiny
          </dd>
          <dt className="font-semibold">Grow, shrink</dt>
          <dd className="text-[#fff8ea]/85">
            Swipe up or down on the right, or E and Q, or the wheel
          </dd>
          <dt className="font-semibold">Look</dt>
          <dd className="text-[#fff8ea]/85">Slide sideways on the right, or drag the mouse</dd>
        </dl>
      </div>
    </div>
  );
}

export function Choice<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onPick: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-[#fff8ea]/80">{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            onClick={() => onPick(v)}
            className={`min-h-10 rounded-[4px] px-3.5 py-2 text-sm font-medium ring-1 ring-inset ${v === value ? "bg-[#fff8ea] text-[#131c21] ring-[#fff8ea]" : "text-[#fff8ea] ring-[#fff8ea]/35 hover:bg-[#fff8ea]/10"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const AFTER: Record<string, string> = {
  whistle:
    "The bell is back where the ships can hear it. The whistle, you'll return tomorrow. Probably.",
  bakery: "Twelve stone of wedding cake, and one bite out of the back that nobody will admit to.",
  clock: "It's ten past four again, for the first time in two days.",
  harbour: "Three boats afloat, one duck deflated.",
  fair: "The last train to anywhere has been cancelled, by hand.",
  model: "He'd like to help put things back, if somebody would carry him.",
  daily: "All delivered. The next round is tomorrow.",
};

export function EndCard({
  chapter,
  time,
  falls,
  found,
  record,
  medal: m,
  next,
  busy,
  onNext,
  onAgain,
  onMap,
}: {
  chapter: Chapter;
  time: number;
  falls: number;
  found: number;
  record: boolean;
  medal: Medal;
  next: Chapter | null;
  busy: boolean;
  onNext: () => void;
  onAgain: () => void;
  onMap: () => void;
}) {
  const last = chapter.id === "model";
  return (
    <div
      data-ui
      className="absolute inset-0 z-30 flex items-end overflow-y-auto bg-gradient-to-t from-[#0f1a20]/95 via-[#0f1a20]/60 to-transparent touch-pan-y sm:items-center sm:bg-gradient-to-r"
    >
      <div className="w-full max-w-lg p-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:p-12">
        <p className="text-[#ffd36b]">
          {chapter.id === "daily" ? "Round done" : `Chapter ${chapter.number} done`}
        </p>
        <h2 className="mt-1 font-heading text-4xl leading-tight sm:text-5xl">{chapter.title}</h2>
        <p className="mt-3 max-w-[42ch] text-lg leading-snug">{AFTER[chapter.id]}</p>
        <dl className="mt-5 flex flex-wrap gap-x-7 gap-y-2 text-lg">
          <div className="flex items-center gap-2">
            <dt className="text-[#fff8ea]/75">Time</dt>
            <dd className="flex items-center gap-2 font-semibold tabular-nums">
              {clock(time)} <Coin of={m} />
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-[#fff8ea]/75">Tumbles</dt>
            <dd className="font-semibold tabular-nums">{falls}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-[#fff8ea]/75">Buttons</dt>
            <dd className="font-semibold tabular-nums">
              {found} of {buttonCount()}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-[15px] text-[#fff8ea]/80">
          {record ? "Your best yet. " : ""}
          {m === "gold"
            ? ""
            : `${m === "silver" ? "Gold" : "Silver"} is ${clock(m === "silver" ? chapter.gold : chapter.silver)}.`}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {(next || last) && (
            <button type="button" className={main} onClick={onNext} disabled={busy}>
              {busy ? "One moment" : last ? "See how it ended" : `Next: ${next?.title}`}
            </button>
          )}
          <button
            type="button"
            className={next || last ? quiet : main}
            onClick={onAgain}
            disabled={busy}
          >
            Again
          </button>
          <button type="button" className={quiet} onClick={onMap}>
            Chapters
          </button>
        </div>
      </div>
    </div>
  );
}

export function Finale({ progress: p, onSkip }: { progress: Progress; onSkip: () => void }) {
  const total = CHAPTERS.reduce((s, c) => s + (p.best[c.id]?.time ?? 0), 0);
  return (
    <div
      data-ui
      className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-4 p-4 pt-[max(2.5rem,env(safe-area-inset-top))] sm:p-8 sm:pt-12"
    >
      <div className="drop-shadow-[0_2px_5px_rgb(0_0_0/0.8)]">
        <p className="font-heading text-3xl sm:text-4xl">Big Little</p>
        <p className="mt-1 text-[15px] tabular-nums">
          Six chapters in {clock(total)}, {p.buttons.length} of {buttonCount()} buttons
        </p>
      </div>
      <button type="button" className={`${quiet} pointer-events-auto`} onClick={onSkip}>
        Finish
      </button>
    </div>
  );
}
