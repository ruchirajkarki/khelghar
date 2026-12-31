"use client";

import { VERBS, type Verb } from "@khelghar/first-contact";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type BayState, BayView, THINGS, type ThingId } from "./bay-view";
import { voiceOf } from "./sounds";

const DO: Record<Verb, string> = { give: "Give it", open: "Open it", light: "Light it up" };

/**
 * The docking bay with its controls: tap a thing, then choose what to do to
 * it. The names are real buttons, so keyboards and screen readers work, and
 * the game can still be played where 3D can't be drawn.
 */
export function Bay({
  seed,
  state,
  speaking,
  label,
  canAct,
  timed,
  hold,
  onSelect,
  onAct,
  onLand,
  className,
  children,
}: {
  seed: string;
  state: BayState;
  speaking: boolean;
  /** The scene in words, for screen readers. */
  label: string;
  canAct: boolean;
  /** The arm is on its way down. */
  timed: boolean;
  /** Stop the clock for now. */
  hold: boolean;
  onSelect: (id: ThingId | null) => void;
  onAct: (id: ThingId, verb: Verb) => void;
  onLand: () => void;
  className: string;
  children?: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<BayView | null>(null);
  const labels = useRef(new Map<ThingId, HTMLElement>());
  const menu = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const { selected } = state;
  const latest = useRef({ selected, state, canAct, onSelect, onLand });
  latest.current = { selected, state, canAct, onSelect, onLand };

  useEffect(() => {
    if (!host.current) return;
    let v: BayView;
    try {
      v = new BayView(host.current);
    } catch {
      // No WebGL. The buttons and the text still carry the game.
      setStatus("failed");
      return;
    }
    view.current = v;
    setStatus("loading");
    v.onPick = (id) => {
      const now = latest.current;
      if (now.canAct) now.onSelect(now.selected === id ? null : id);
    };
    v.onLand = () => latest.current.onLand();
    v.onThreat = (n) => {
      if (bar.current) bar.current.style.transform = `scaleX(${1 - n})`;
    };
    v.onLayout = (spots) => {
      for (const [id, el] of labels.current) {
        el.style.left = `${spots[id].x}px`;
        el.style.top = `${spots[id].y}px`;
      }
      const at = latest.current.selected && spots[latest.current.selected];
      if (menu.current && at && host.current) {
        const { offsetWidth: w, offsetHeight: h } = menu.current;
        const x = Math.min(host.current.clientWidth - w - 8, Math.max(8, at.x - w / 2));
        menu.current.style.transform = `translate(${x}px, ${Math.max(8, at.top - h)}px)`;
      }
    };
    v.show(latest.current.state);
    v.load(seed, voiceOf(seed).voice).then(
      () => setStatus((s) => (view.current === v ? "ready" : s)),
      (e) => {
        console.warn("First Contact models failed to load", e);
        setStatus((s) => (view.current === v ? "failed" : s));
      },
    );
    return () => {
      view.current = null;
      v.dispose();
    };
  }, [seed]);

  useEffect(() => view.current?.show(state), [state]);
  useEffect(() => view.current?.speak(speaking), [speaking]);
  useEffect(() => {
    if (view.current) view.current.hold = hold;
  }, [hold]);

  return (
    <div role="group" aria-label={label} className={`relative overflow-hidden ${className}`}>
      <div ref={host} className="absolute inset-0" />
      {status === "loading" && (
        <p className="absolute inset-x-0 top-1/2 text-center text-[#cfc3ad]">Opening the bay</p>
      )}
      {THINGS.map(({ id }, i) => (
        <button
          key={id}
          ref={(el) => {
            if (el) labels.current.set(id, el);
            else labels.current.delete(id);
          }}
          type="button"
          disabled={!canAct}
          aria-expanded={canAct ? selected === id : undefined}
          onClick={() => onSelect(selected === id ? null : id)}
          style={{ left: `${12.5 + 25 * i}%`, top: "82%" }}
          className={`absolute -translate-x-1/2 rounded-[4px] px-1.5 py-2.5 text-sm leading-none font-medium whitespace-nowrap sm:text-base ${
            selected === id
              ? "bg-[#ffe0a0] text-[#15120f]"
              : canAct
                ? "bg-[#15120f]/70 text-[#f1e6d0] underline underline-offset-4 hover:text-[#ffe0a0]"
                : "bg-[#15120f]/70 text-[#cfc3ad]"
          }`}
        >
          {id}
        </button>
      ))}
      {canAct && selected && (
        <div
          ref={menu}
          role="group"
          aria-label={`Do something to the ${selected}`}
          className="absolute top-0 left-0 flex flex-col overflow-hidden rounded-[5px] bg-[#f1e6d0] text-[#15120f]"
        >
          {VERBS.map((verb) => (
            <button
              key={verb}
              type="button"
              className="border-b border-[#15120f]/15 px-4 py-2.5 text-left font-semibold last:border-0 hover:bg-[#ffe0a0]"
              onClick={() => onAct(selected, verb)}
            >
              {DO[verb]}
            </button>
          ))}
        </div>
      )}
      {timed && status === "ready" && (
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-1.5 bg-[#3b332a] motion-reduce:hidden"
        >
          <span ref={bar} className="block h-full origin-left bg-[#d9673f]" />
        </span>
      )}
      {children}
    </div>
  );
}
