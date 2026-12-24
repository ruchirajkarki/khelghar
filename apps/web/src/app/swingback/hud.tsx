"use client";
/** What shows while you swing. Written to straight from the game's frame, so React isn't asked sixty times a second. */
import type { Game } from "@khelghar/swingback";
import { STEP } from "@khelghar/swingback";
import { forwardRef, useImperativeHandle, useRef } from "react";
import type { Controls } from "./controls";

export interface HudHandle {
  frame(game: Game, controls: Controls): void;
  say(text: string, seconds?: number): void;
  pop(text: string): void;
  hint(which: "hold" | "let-go" | null): void;
}

export const Hud = forwardRef<HudHandle, { onPause: () => void }>(function Hud({ onPause }, ref) {
  const score = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const way = useRef<HTMLDivElement>(null);
  const step = useRef<SVGCircleElement>(null);
  const stepBox = useRef<HTMLDivElement>(null);
  const leaves = useRef<HTMLSpanElement>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const popped = useRef<HTMLSpanElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const nub = useRef<HTMLDivElement>(null);
  const hintBox = useRef<HTMLDivElement>(null);
  const shown = useRef({ score: -1, line: "", leaves: -1, sayUntil: 0, popUntil: 0 });

  useImperativeHandle(ref, () => ({
    frame(game, controls) {
      const s = shown.current;
      const now = performance.now();
      if (s.score !== game.score && score.current) {
        s.score = game.score;
        score.current.textContent = game.score.toLocaleString("en");
      }
      const text = game.chain > 1 ? `${game.chain} in a line` : "";
      if (s.line !== text && line.current) {
        s.line = text;
        line.current.textContent = text;
      }
      if (flow.current) flow.current.style.transform = `scaleX(${game.flow.toFixed(3)})`;
      if (way.current)
        way.current.style.transform = `scaleX(${Math.min(1, Math.max(0, game.s / game.course.end)).toFixed(3)})`;
      if (s.leaves !== game.leaves && leaves.current) {
        s.leaves = game.leaves;
        leaves.current.textContent = game.leaves === 1 ? "1 leaf" : `${game.leaves} leaves`;
      }
      // The next footfall: a ring that closes, and opens wide while letting go throws you.
      const { every, heave } = game.gait;
      if (stepBox.current && step.current) {
        const on = every > 0;
        stepBox.current.style.opacity = on ? "1" : "0";
        if (on) {
          const t = game.sinceStep;
          const now_ = t > STEP.press && t < STEP.fall - 0.42 && heave > 0.4;
          step.current.style.strokeDashoffset = String(100 - Math.min(1, t / every) * 100);
          stepBox.current.dataset.now = now_ ? "yes" : "no";
          stepBox.current.style.transform = `scale(${now_ ? 1.28 : 1})`;
        }
      }
      if (said.current && now > s.sayUntil) said.current.style.opacity = "0";
      if (popped.current && now > s.popUntil) popped.current.style.opacity = "0";
      if (thumb.current && nub.current) {
        const t = controls.thumb;
        thumb.current.style.opacity = t ? "1" : "0";
        if (t) {
          thumb.current.style.transform = `translate(${t.x}px, ${t.y}px)`;
          nub.current.style.transform = `translate(${t.dx * 0.5}px, ${t.dy * 0.5}px)`;
        }
      }
    },
    say(text, seconds = 3.2) {
      if (!said.current) return;
      said.current.textContent = text;
      said.current.style.opacity = "1";
      shown.current.sayUntil = performance.now() + seconds * 1000;
    },
    pop(text) {
      if (!popped.current) return;
      popped.current.textContent = text;
      popped.current.style.opacity = "1";
      shown.current.popUntil = performance.now() + 1100;
    },
    hint(which) {
      if (!hintBox.current) return;
      hintBox.current.style.opacity = which ? "1" : "0";
      if (which) hintBox.current.dataset.which = which;
      const t = hintBox.current.querySelector("p");
      if (which && t) t.textContent = which === "hold" ? "Hold to swing" : "Let go to fly";
    },
  }));

  const shade = "[text-shadow:0_1px_3px_rgb(0_0_0/0.75),0_0_14px_rgb(0_0_0/0.35)]";
  return (
    <div className={`pointer-events-none absolute inset-0 text-[#fdf6e6] select-none ${shade}`}>
      <div className="absolute inset-x-0 top-0 h-[3px] bg-black/25">
        <div
          ref={way}
          className="h-full origin-left bg-[#f3d79a]"
          style={{ transform: "scaleX(0)" }}
        />
      </div>
      <div className="absolute top-[calc(12px+env(safe-area-inset-top))] left-[calc(14px+env(safe-area-inset-left))]">
        <span ref={score} className="block text-3xl leading-none font-semibold tabular-nums">
          0
        </span>
        <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-[2px] bg-black/35">
          <div
            ref={flow}
            className="h-full origin-left bg-[#f3d79a]"
            style={{ transform: "scaleX(0)" }}
          />
        </div>
        <span ref={line} className="mt-1 block h-5 text-sm font-medium" />
        <span
          ref={popped}
          className="block text-sm font-semibold text-[#ffe2a0] transition-opacity duration-300"
          style={{ opacity: 0 }}
        />
      </div>
      <div className="absolute top-[calc(10px+env(safe-area-inset-top))] right-[calc(12px+env(safe-area-inset-right))] flex items-center gap-3">
        <span ref={leaves} className="text-sm font-medium" />
        <div
          ref={stepBox}
          className="group size-9 transition-transform duration-150"
          data-now="no"
          title="The giant's next step"
        >
          <svg viewBox="0 0 36 36" className="size-full -rotate-90" aria-hidden>
            <circle
              cx="18"
              cy="18"
              r="15"
              fill="rgb(0 0 0 / 0.3)"
              stroke="rgb(253 246 230 / 0.3)"
              strokeWidth="3"
            />
            <circle
              ref={step}
              cx="18"
              cy="18"
              r="15"
              fill="none"
              stroke="#fdf6e6"
              strokeWidth="3"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset="100"
            />
            {/* A foot, solid while its step will throw you. */}
            <g
              transform="rotate(90 18 18)"
              className="fill-[#fdf6e6] opacity-40 group-data-[now=yes]:fill-[#ffd77a] group-data-[now=yes]:opacity-100"
            >
              <path d="M11.5 20c0-4 2.8-6.5 6.5-6.5s6.5 2.5 6.5 6.5-2.5 5.5-6.5 5.5-6.5-1.5-6.5-5.5Z" />
              <circle cx="12.4" cy="12.4" r="1.9" />
              <circle cx="18" cy="10.4" r="2" />
              <circle cx="23.600" cy="12.4" r="1.9" />
            </g>
          </svg>
        </div>
        <button
          type="button"
          aria-label="Pause"
          onClick={onPause}
          className="pointer-events-auto grid size-11 place-items-center rounded-[5px] bg-black/30 hover:bg-black/45"
        >
          <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
            <path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <p
        ref={said}
        aria-live="polite"
        className="absolute inset-x-6 top-[22%] text-center font-heading text-xl leading-snug transition-opacity duration-500 sm:text-2xl"
        style={{ opacity: 0 }}
      />
      <div
        ref={hintBox}
        data-which="hold"
        className="group absolute inset-x-0 bottom-[14%] flex flex-col items-center gap-2 transition-opacity duration-300"
        style={{ opacity: 0 }}
      >
        <svg viewBox="0 0 64 64" className="size-16" aria-hidden>
          <circle
            cx="32"
            cy="32"
            r="25"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            className="opacity-80 group-data-[which=let-go]:opacity-25"
          />
          <circle
            cx="32"
            cy="32"
            r="13"
            fill="currentColor"
            className="transition-transform duration-300 [transform-origin:32px_32px] group-data-[which=let-go]:-translate-y-3 group-data-[which=let-go]:scale-75 group-data-[which=let-go]:opacity-60"
          />
        </svg>
        <p className="text-lg font-semibold">Hold to swing</p>
      </div>
      <div ref={thumb} className="absolute top-0 left-0" style={{ opacity: 0 }}>
        <div className="absolute -top-10 -left-10 size-20 rounded-full border-2 border-[#fdf6e6]/25" />
        <div
          ref={nub}
          className="absolute -top-3.5 -left-3.5 size-7 rounded-full bg-[#fdf6e6]/35"
        />
      </div>
    </div>
  );
});
