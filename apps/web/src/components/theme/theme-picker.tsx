"use client";

import { useEffect, useRef, useState } from "react";
import { THEMES, toHex, type Theme } from "@khelghar/themes";
import { useTheme } from "./theme-provider";

function Swatch({ theme }: { theme: Theme }) {
  const b = theme.games.baghchal;
  return (
    <span className="relative inline-flex h-6 w-9 shrink-0 overflow-hidden rounded-md ring-1 ring-black/20">
      <span className="flex-1" style={{ background: toHex(theme.board.base) }} />
      <span className="flex-1" style={{ background: toHex(b.tiger.token[1]) }} />
      <span className="flex-1" style={{ background: toHex(b.goat.token[1]) }} />
    </span>
  );
}

/** Header menu for picking a theme. */
export function ThemePicker() {
  const { theme, setThemeId } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-sm ring-1 ring-line hover:brightness-110"
      >
        <Swatch theme={theme} />
        <span className="hidden sm:inline">{theme.name}</span>
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute right-0 z-20 mt-2 w-72 overflow-hidden rounded-2xl bg-surface p-1.5 shadow-2xl ring-1 ring-line"
        >
          {THEMES.map((t) => (
            <li key={t.id}>
              <button
                role="option"
                aria-selected={t.id === theme.id}
                onClick={() => {
                  setThemeId(t.id);
                  setOpen(false);
                }}
                className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-surface-2 ${
                  t.id === theme.id ? "bg-surface-2" : ""
                }`}
              >
                <Swatch theme={t} />
                <span>
                  <span className="block text-sm font-semibold">{t.name}</span>
                  <span className="block text-xs text-muted">{t.description}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A row of theme buttons, for use next to a game. */
export function ThemeRow() {
  const { theme, setThemeId } = useTheme();
  return (
    <div className="flex flex-wrap gap-2">
      {THEMES.map((t) => (
        <button
          key={t.id}
          onClick={() => setThemeId(t.id)}
          title={t.name}
          aria-pressed={t.id === theme.id}
          className={`flex items-center gap-2 rounded-full px-2.5 py-1 text-xs ring-1 ${
            t.id === theme.id ? "bg-accent text-accent-fg ring-accent" : "bg-surface-2 ring-line hover:brightness-110"
          }`}
        >
          <Swatch theme={t} />
          {t.name}
        </button>
      ))}
    </div>
  );
}
