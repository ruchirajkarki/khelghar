/**
 * How Raja Mantri Chor Sipahi looks. Page colours come from the site theme's
 * tokens. The chit colours tell the four roles apart and stay the same in
 * every theme; they can move under the Theme type's games.rmcs later.
 */
import type { Role } from "@khelghar/rmcs";

export const ROLE_LOOK: Record<Role, { emoji: string; name: string; chit: string; tag: string }> = {
  raja: {
    emoji: "👑",
    name: "Raja",
    chit: "from-amber-300 to-amber-600 text-amber-950",
    tag: "bg-amber-500 text-amber-950",
  },
  mantri: {
    emoji: "📜",
    name: "Mantri",
    chit: "from-emerald-300 to-emerald-700 text-emerald-950",
    tag: "bg-emerald-500 text-emerald-950",
  },
  sipahi: {
    emoji: "🛡️",
    name: "Sipahi",
    chit: "from-sky-300 to-sky-700 text-sky-950",
    tag: "bg-sky-500 text-sky-950",
  },
  chor: {
    emoji: "🥷",
    name: "Chor",
    chit: "from-rose-300 to-rose-700 text-rose-950",
    tag: "bg-rose-500 text-rose-950",
  },
};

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
      on ? "bg-accent text-accent-fg ring-accent" : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: "text-xs font-semibold uppercase tracking-wider text-muted",
  seat: (highlight: boolean) =>
    `relative rounded-2xl p-3 ring-1 transition ${
      highlight ? "bg-accent/15 ring-accent/70" : "bg-surface ring-line"
    }`,
  notice: "rounded-xl bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: "rounded-xl bg-danger/10 px-4 py-2 text-sm text-danger ring-1 ring-danger/40",
};
