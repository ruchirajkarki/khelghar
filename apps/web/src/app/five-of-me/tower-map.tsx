"use client";

import {
  allMarks,
  MARKS_IN_ALL,
  type Marks,
  marksOf,
  type Progress,
  type RoomDef,
  STOREYS,
} from "@khelghar/five-of-me";
import { useEffect, useRef } from "react";
import { LOOKS } from "./look";

const INK = "#1d1a17";
/** Courses of stone, faintly. */
const COURSES =
  "repeating-linear-gradient(0deg, rgb(0 0 0 / 0.13) 0 1.5px, transparent 1.5px 17px), linear-gradient(90deg, rgb(255 255 255 / 0.1), transparent 30%, transparent 65%, rgb(0 0 0 / 0.22))";

/** The whole tower: a window for each room, and the clock you are winding on. */
export function TowerMap({
  progress,
  open,
  onEnter,
}: {
  progress: Progress;
  open: Set<string>;
  onEnter: (def: RoomDef) => void;
}) {
  const minutes = allMarks(progress);
  const here = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Start at the room you are up to. (Only this box scrolls, not the page.)
    const box = here.current;
    const at = box?.querySelector("[data-next]");
    if (!box || !at) return;
    const gap = at.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTop += gap - box.clientHeight * 0.55;
  }, []);
  const next = STOREYS.flatMap((s) => s.rooms).find((d) => open.has(d.id) && !progress.rooms[d.id]);
  return (
    <div
      ref={here}
      className="absolute inset-0 overflow-y-auto bg-linear-to-b from-[#1b2a38] via-[#32505c] to-[#c98f62]"
    >
      <div className="mx-auto flex min-h-full max-w-5xl flex-col justify-end sm:flex-row sm:items-end sm:gap-10 sm:px-8">
        <div className="px-5 pt-5 pb-3 sm:w-64 sm:shrink-0 sm:self-start sm:pt-10">
          <p className="font-heading text-4xl leading-tight sm:text-5xl">
            {minutes >= MARKS_IN_ALL ? "12:00" : `11:${String(minutes).padStart(2, "0")}`}
          </p>
          <p className="mt-2 text-[15px] leading-snug text-[#f2ead6]">
            {minutes >= MARKS_IN_ALL
              ? "Every minute is yours, and the tower strikes the hour."
              : minutes
                ? "Each room is worth three minutes: one for getting out, one for using as few of you as it takes, one for being quick."
                : "The clock has stopped. Every room you solve moves it on."}
          </p>
        </div>
        <div className="mx-auto w-full max-w-[560px] px-2 sm:px-0">
          <Spire minutes={minutes} />
          {[...STOREYS].reverse().map((s, i) => (
            <section
              key={s.id}
              aria-label={s.name}
              style={{
                backgroundColor: LOOKS[s.id].finishes.stone.color,
                backgroundImage: COURSES,
                width: `${84 + 4 * i}%`,
                color: INK,
              }}
              className="relative mx-auto border-t-[7px] border-[#1d1a17]/35 px-1 pt-1.5 pb-2 sm:pt-2.5"
            >
              <h3 className="mb-1 text-center font-sans text-xs font-bold sm:sr-only">{s.name}</h3>
              <div className="flex justify-center gap-1 sm:gap-2">
                {s.rooms.map((def) => (
                  <Window
                    key={def.id}
                    def={def}
                    marks={marksOf(def, progress.rooms[def.id])}
                    open={open.has(def.id)}
                    next={def === next}
                    pane={LOOKS[s.id].wall}
                    wide={s.rooms.length < 5}
                    onEnter={onEnter}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function Window({
  def,
  marks,
  open,
  next,
  pane,
  wide,
  onEnter,
}: {
  def: RoomDef;
  marks: Marks;
  open: boolean;
  next: boolean;
  pane: string;
  /** Fewer windows on this storey, so more room for each name. */
  wide: boolean;
  onEnter: (def: RoomDef) => void;
}) {
  const got = [marks.done, marks.few, marks.quick];
  return (
    <button
      type="button"
      disabled={!open}
      onClick={() => onEnter(def)}
      data-next={next || undefined}
      className={`group flex ${wide ? "w-[76px]" : "w-[61px]"} flex-col items-center sm:w-[92px]`}
    >
      <svg viewBox="0 0 48 58" className="h-[52px] w-[43px] sm:h-[48px] sm:w-10" aria-hidden>
        <path d="M3 57V25a21 21 0 0142 0v32z" fill={INK} />
        <path
          d="M6.5 54V25a17.5 17.5 0 0135 0v29z"
          fill={marks.done ? "#ffd884" : open ? pane : "#2f2b28"}
          className={open ? "group-hover:brightness-110" : ""}
        />
        {open ? (
          <>
            <path d="M24 7.5V54M6.5 28h35" stroke={INK} strokeWidth="2.5" />
            {next && (
              <path d="M3 57V25a21 21 0 0142 0v32z" fill="none" stroke="#fff6df" strokeWidth="3" />
            )}
          </>
        ) : (
          <path d="M5 22l38 8M5 44l38-8" stroke="#8a6a48" strokeWidth="7" />
        )}
      </svg>
      <span
        role="img"
        aria-label={`${got.filter(Boolean).length} of 3 minutes`}
        className={`mt-1 flex gap-[3px] ${open ? "" : "invisible"}`}
      >
        {got.map((on, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: always the same three, in order
            key={i}
            style={{ background: on ? "#ffd884" : "transparent", borderColor: INK }}
            className="h-[9px] w-[9px] rounded-full border-[1.5px]"
          />
        ))}
      </span>
      <span
        className={`mt-0.5 min-h-[26px] text-center text-xs leading-[13px] sm:min-h-0 ${
          open ? "font-semibold" : "opacity-65"
        }`}
      >
        {def.name}
      </span>
    </button>
  );
}

/** The roof and the clock. It stopped at eleven; sixty minutes make it strike. */
function Spire({ minutes }: { minutes: number }) {
  const minute = minutes * 6;
  const hour = 330 + minutes / 2;
  return (
    <svg
      viewBox="-100 -92 200 158"
      className="mx-auto block w-[60%] max-w-[205px]"
      role="img"
      aria-label={`The tower clock: ${minutes} of ${MARKS_IN_ALL} minutes to twelve`}
    >
      <path d="M-1.5-92h3v20h-3z" fill={INK} />
      <path d="M-62 67V-10h124v77z" fill={LOOKS.belfry.finishes.stone.color} />
      <path d="M22 67V-10h40v77z" fill="#000" opacity="0.12" />
      <path d="M0-80L78-4H-78z" fill="#a4452f" />
      <path d="M0-80L78-4H22z" fill="#000" opacity="0.18" />
      <path d="M-82-6H82v7H-82z" fill="#6d2c20" />
      <circle r="38" cy="30" fill={INK} />
      <circle r="34.5" cy="30" fill="#f6ecd2" />
      {/* The minutes won so far. */}
      <circle
        r="31"
        cy="30"
        fill="none"
        stroke="#e0912f"
        strokeWidth="4.5"
        pathLength={60}
        strokeDasharray={`${minutes} 60`}
        transform="rotate(-90 0 30)"
      />
      {Array.from({ length: 12 }, (_, i) => (
        <path
          // biome-ignore lint/suspicious/noArrayIndexKey: twelve hours, always in order
          key={i}
          d={i % 3 ? "M0-26.5v3.5" : "M0-26.5v6.5"}
          transform={`translate(0 30) rotate(${i * 30})`}
          stroke={INK}
          strokeWidth={i % 3 ? 1.8 : 2.8}
        />
      ))}
      <path
        d="M0 4L-2.4-10 0-17 2.4-10z"
        transform={`translate(0 30) rotate(${hour})`}
        fill={INK}
        stroke={INK}
        strokeWidth="1.4"
      />
      <path
        d="M0 6L-1.7-17 0-27.5 1.7-17z"
        transform={`translate(0 30) rotate(${minute})`}
        fill={INK}
        stroke={INK}
        strokeWidth="1"
      />
      <circle cy="30" r="3" fill="#c9973f" />
    </svg>
  );
}
