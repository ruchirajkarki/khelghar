/**
 * How draw and guess looks. Page colours come from the site theme's tokens.
 * The pen colours are part of the drawing itself (everyone must see the
 * same red), so they stay the same in every theme; they can move under the
 * Theme type's games later. Slot 0 is the eraser and paints the paper colour.
 */
import { COLOR_SLOTS } from "@khelghar/draw-guess";

export const PAPER = "#fbf6ea";

export const PEN_COLORS: readonly { name: string; css: string }[] = [
  { name: "Eraser", css: PAPER },
  { name: "Black", css: "#1f1a17" },
  { name: "Grey", css: "#8a8178" },
  { name: "Red", css: "#c8342b" },
  { name: "Orange", css: "#e07b24" },
  { name: "Yellow", css: "#f1c232" },
  { name: "Green", css: "#3f8f3a" },
  { name: "Sky", css: "#5bb6e6" },
  { name: "Blue", css: "#2d4fa3" },
  { name: "Purple", css: "#7a3fa0" },
  { name: "Brown", css: "#7b4a26" },
  { name: "Pink", css: "#e889b5" },
];

if (PEN_COLORS.length !== COLOR_SLOTS) throw new Error("PEN_COLORS must match COLOR_SLOTS");

/** Page pieces, built from the site theme's tokens (see AGENTS.md). */
export const ui = {
  panel: "rounded-2xl bg-surface p-4 ring-1 ring-line",
  button:
    "rounded-full bg-accent px-5 py-2.5 font-semibold text-accent-fg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40",
  quietButton:
    "rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold text-fg transition hover:opacity-80 disabled:opacity-40",
  input:
    "w-full rounded-xl bg-bg px-3 py-2.5 text-fg ring-1 ring-line outline-none placeholder:text-muted/60 focus:ring-accent",
  chip: (on: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-semibold ring-1 transition ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: "text-xs font-semibold uppercase tracking-wider text-muted",
  notice: "rounded-xl bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: "rounded-xl bg-danger/10 px-4 py-2 text-sm text-danger ring-1 ring-danger/40",
};
