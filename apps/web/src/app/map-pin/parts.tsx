"use client";

import {
  BORDER_CHOICES,
  CATEGORIES,
  type Category,
  COUNT_CHOICES,
  SECONDS_CHOICES,
  type Settings,
} from "@khelghar/map-pin";
/** Pieces shared by the solo and online screens. */
import { useEffect, useState } from "react";
import { ChoiceRow } from "@/components/lobby/play-modes";
import { CATEGORY_ICON, categoryLabel, ui } from "./look";

/** Seconds left until a time (ms since epoch), updated 10 times a second. */
export function useMsLeft(until: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [until]);
  return until ? Math.max(0, until - now) : 0;
}

/** "Find: Rara Lake" with the clock. */
export function PlacePrompt({
  name,
  category,
  round,
  rounds,
  msLeft,
  totalMs,
}: {
  name: string;
  category: Category;
  round: number;
  rounds: number;
  msLeft: number | null;
  totalMs: number;
}) {
  const frac = msLeft === null ? 1 : Math.max(0, Math.min(1, msLeft / totalMs));
  return (
    <div className={`${ui.panel} space-y-2`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className={ui.label}>
          Place {round + 1} of {rounds} · {CATEGORY_ICON[category]} {categoryLabel(category)}
        </p>
        {msLeft !== null && (
          <p
            className={`text-lg font-bold ${msLeft < 4000 ? "text-danger" : "text-fg"}`}
            aria-live="off"
          >
            {Math.ceil(msLeft / 1000)}s
          </p>
        )}
      </div>
      <p className={ui.big}>
        Where is <span className="text-accent">{name}</span>?
      </p>
      {msLeft !== null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div
            className="h-full bg-accent transition-[width] duration-100"
            style={{ width: `${frac * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}

/** The rules a host (or a solo player) can change. */
export function SettingsForm({
  value,
  onChange,
}: {
  value: Settings;
  onChange: (s: Settings) => void;
}) {
  const toggle = (c: Category) => {
    const has = value.categories.includes(c);
    const next = has ? value.categories.filter((x) => x !== c) : [...value.categories, c];
    if (next.length)
      onChange({
        ...value,
        categories: CATEGORIES.map((x) => x.id).filter((id) => next.includes(id)),
      });
  };
  return (
    <div className="space-y-3">
      <div>
        <p className={ui.label}>Places to find</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              type="button"
              key={c.id}
              className={ui.chip(value.categories.includes(c.id))}
              aria-pressed={value.categories.includes(c.id)}
              onClick={() => toggle(c.id)}
            >
              {CATEGORY_ICON[c.id]} {c.plural}
            </button>
          ))}
        </div>
      </div>
      <ChoiceRow
        label="How many places"
        value={value.count}
        choices={COUNT_CHOICES.map((n) => ({ id: n, label: String(n) }))}
        onChange={(count) => onChange({ ...value, count })}
      />
      <ChoiceRow
        label="Seconds per place"
        value={value.seconds}
        choices={SECONDS_CHOICES.map((n) => ({ id: n, label: `${n}s` }))}
        onChange={(seconds) => onChange({ ...value, seconds })}
      />
      <ChoiceRow
        label="Borders on the map"
        value={value.borders}
        choices={BORDER_CHOICES}
        onChange={(borders) => onChange({ ...value, borders })}
      />
    </div>
  );
}

export function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm text-fg`}>
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>
          The game names a district, peak, lake or temple. Tap where it is on the blank map, then
          drop your pin.
        </li>
        <li>
          You can move your pin until you drop it. Zoom with + and −, the mouse wheel or a double
          tap, and drag to look around.
        </li>
        <li>
          A district counts anywhere inside it. For a peak, lake or temple, within 3 km is perfect.
        </li>
        <li>
          1000 points for a perfect pin, half that 50 km further away, half again after another 50
          km.
        </li>
        <li>
          With friends, everyone gets the same places at the same time. Most points wins; a tie goes
          to the smaller total miss.
        </li>
      </ul>
    </details>
  );
}
