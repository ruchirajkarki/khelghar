"use client";

import { meterAccuracy, meterPos, type Quality, qualityOf } from "@khelghar/dandi-biyo";
/**
 * The timing meter: a needle sweeps back and forth; tap (or press space)
 * when it's in the middle. Reports the tap as ms since the meter started,
 * which the table judges with meterAccuracy, the same on every device.
 */
import { useEffect, useRef, useState } from "react";

const QUALITY_TEXT: Record<Quality, string> = {
  perfect: "Perfect!",
  good: "Good",
  ok: "Weak",
  miss: "Missed",
};

export function Meter({
  period,
  label,
  hint,
  onTap,
  autoFocus = true,
}: {
  period: number;
  label: string;
  hint?: string;
  onTap: (ms: number, q: Quality) => void;
  autoFocus?: boolean;
}) {
  const start = useRef(0);
  const needle = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [done, setDone] = useState<Quality | null>(null);
  const tapped = useRef(false);
  const onTapRef = useRef(onTap);
  useEffect(() => {
    onTapRef.current = onTap;
  });

  useEffect(() => {
    start.current = performance.now();
    tapped.current = false;
    let raf = 0;
    const frame = () => {
      if (tapped.current) return;
      const pos = meterPos(performance.now() - start.current, period);
      if (needle.current) needle.current.style.left = `${pos * 100}%`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    if (autoFocus) button.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(raf);
  }, [period, autoFocus]);

  const tap = () => {
    if (tapped.current) return;
    tapped.current = true;
    const ms = Math.round(performance.now() - start.current);
    const q = qualityOf(meterAccuracy(ms, period));
    setDone(q);
    onTapRef.current(ms, q);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "Enter") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        tap();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-heading text-lg font-semibold">{label}</p>
        {done && (
          <p
            className={`text-sm font-semibold ${done === "miss" ? "text-danger" : "text-accent"}`}
            role="status"
          >
            {QUALITY_TEXT[done]}
          </p>
        )}
      </div>
      <button
        ref={button}
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          tap();
        }}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        className="relative block h-16 w-full touch-manipulation select-none overflow-hidden rounded-2xl bg-bg ring-1 ring-line focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label={`${label}: tap when the needle is in the middle`}
      >
        {/* ok, good and perfect bands, centred */}
        <span className="absolute inset-y-0 left-[22.5%] right-[22.5%] bg-surface-2" />
        <span className="absolute inset-y-0 left-[35%] right-[35%] bg-accent/30" />
        <span className="absolute inset-y-0 left-[45%] right-[45%] bg-accent/70" />
        <div
          ref={needle}
          className="absolute inset-y-1 w-1.5 -translate-x-1/2 rounded-full bg-fg shadow"
          style={{ left: "0%" }}
        />
      </button>
      <p className="text-sm text-muted">
        {hint ?? "Tap the bar (or press space) when the needle is in the middle."}
      </p>
    </div>
  );
}
