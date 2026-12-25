"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { lobbyUi } from "@/components/lobby/ui";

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
