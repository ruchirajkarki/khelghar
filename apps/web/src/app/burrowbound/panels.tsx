"use client";

/** The menus and cards laid over the picture. */
import { CHAPTERS, dailyKind, KINDS, type Speaker } from "@khelghar/burrowbound";
import type { ReactNode } from "react";
import { lobbyUi } from "@/components/lobby/ui";
import { clock, type DayScore, LAMPS, lampFor, type Save } from "./progress";
import { LEVELS, type Level } from "./quality";

export const NAMES: Record<Speaker, string> = {
  odo: "Odo",
  bryn: "Bryn",
  sela: "Sela",
  iven: "Iven",
  tamsin: "Tamsin",
  maro: "Captain Maro",
  ship: "The ship",
};
const FACE: Record<Speaker, number> = {
  odo: 0,
  bryn: 1,
  sela: 2,
  iven: 3,
  tamsin: 4,
  maro: 5,
  ship: 6,
};

export function Face({ who, size = 44 }: { who: Speaker; size?: number }) {
  return (
    <span
      aria-hidden
      className="block shrink-0 rounded-[5px] bg-[#1b140d]"
      style={{
        width: size,
        height: size,
        backgroundImage: "url(/art/burrowbound/faces.webp)",
        backgroundSize: `${size * 7}px ${size}px`,
        backgroundPosition: `${-FACE[who] * size}px 0`,
      }}
    />
  );
}

export function Sheet({
  title,
  children,
  onClose,
  wide,
}: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
  wide?: boolean;
}) {
  return (
    <div className="absolute inset-0 z-30 flex items-end justify-center bg-black/55 p-2 sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-label={title}
        className={`max-h-full w-full overflow-y-auto rounded-md bg-surface p-4 text-fg ring-1 ring-line sm:p-5 ${wide ? "max-w-2xl" : "max-w-md"}`}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-heading text-2xl">{title}</h2>
          {onClose && (
            <button type="button" className={`${lobbyUi.quietButton} min-h-11`} onClick={onClose}>
              Close
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

export function ChapterList({ save, onPick }: { save: Save; onPick: (n: number) => void }) {
  return (
    <ol className="divide-y divide-line border-y border-line">
      {CHAPTERS.map((c) => {
        const open = c.no <= save.chapter;
        const best = save.best[c.no];
        return (
          <li key={c.no}>
            <button
              type="button"
              disabled={!open}
              onClick={() => onPick(c.no)}
              className="flex min-h-12 w-full items-baseline gap-3 px-1 py-2.5 text-left transition-colors enabled:hover:bg-surface-2 disabled:text-muted/60"
            >
              <span className="w-5 text-muted tabular-nums">{c.no}</span>
              <span className="flex-1 font-semibold">{open ? c.name : "Not reached yet"}</span>
              {best !== undefined && (
                <span className="text-sm text-muted tabular-nums">
                  {clock(best)}, {LAMPS[lampFor(best, c.par)].toLowerCase()}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function Settings({
  level,
  calm,
  flip,
  onLevel,
  onCalm,
  onFlip,
}: {
  level: Level;
  calm: boolean;
  flip: boolean;
  onLevel: (l: Level) => void;
  onCalm: (on: boolean) => void;
  onFlip: (on: boolean) => void;
}) {
  const row = "flex flex-wrap items-center justify-between gap-2 py-2.5";
  return (
    <div className="divide-y divide-line border-y border-line">
      <div className={row}>
        <span className={lobbyUi.label}>Picture</span>
        <span className="flex gap-1.5">
          {LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={level === l}
              className={`${lobbyUi.chip(level === l)} min-h-10`}
              onClick={() => onLevel(l)}
            >
              {l[0].toUpperCase() + l.slice(1)}
            </button>
          ))}
        </span>
      </div>
      <Toggle label="Steady camera (less shake and swing)" on={calm} set={onCalm} row={row} />
      <Toggle label="Pull down to point the nose up" on={flip} set={onFlip} row={row} />
    </div>
  );
}
function Toggle({
  label,
  on,
  set,
  row,
}: {
  label: string;
  on: boolean;
  set: (on: boolean) => void;
  row: string;
}) {
  return (
    <div className={row}>
      <span className={lobbyUi.label}>{label}</span>
      <span className="flex gap-1.5">
        <button
          type="button"
          aria-pressed={!on}
          className={`${lobbyUi.chip(!on)} min-h-10`}
          onClick={() => set(false)}
        >
          Off
        </button>
        <button
          type="button"
          aria-pressed={on}
          className={`${lobbyUi.chip(on)} min-h-10`}
          onClick={() => set(true)}
        >
          On
        </button>
      </span>
    </div>
  );
}

export function Keys() {
  const rows: [string, string][] = [
    ["Drive", "Hold the mouse button, or W"],
    ["Steer", "Move the mouse, or the arrow keys"],
    ["Drill hard", "Space"],
    ["Back out", "S"],
    ["Use the tool", "E, or right mouse button"],
    ["Pick a tool", "1 to 4, or Q"],
    ["Pause", "Esc or P"],
  ];
  return (
    <dl className="mt-3 hidden grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm sm:grid">
      {rows.map(([a, b]) => (
        <div key={a} className="contents">
          <dt className="text-muted">{a}</dt>
          <dd>{b}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DailyCard({
  n,
  score,
  onStart,
}: {
  n: number;
  score?: DayScore;
  onStart: () => void;
}) {
  const k = KINDS[dailyKind(n)];
  return (
    <div>
      <p className="mb-1 font-semibold">
        Dig {n}: {k.name.toLowerCase()}
      </p>
      <p className="text-muted">
        {k.line} Three pods are lost in a small planet. Bring all three back to daylight, quick as
        you can. Everyone gets the same one until midnight in Kathmandu.
      </p>
      {score && (
        <p className="mt-2 tabular-nums">
          Your best today: {clock(score.seconds)}, {LAMPS[score.lamp].toLowerCase()}.
        </p>
      )}
      <button type="button" className={`${lobbyUi.button} mt-4 min-h-12 w-full`} onClick={onStart}>
        {score ? "Dig it again" : "Start today's dig"}
      </button>
    </div>
  );
}
