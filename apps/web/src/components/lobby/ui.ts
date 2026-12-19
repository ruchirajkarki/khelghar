/** Shared lobby look, built from the site theme's tokens (see AGENTS.md). */
export const lobbyUi = {
  panel: "rounded-2xl bg-surface p-4 ring-1 ring-line",
  button:
    "rounded-full bg-accent px-5 py-2.5 font-semibold text-accent-fg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40",
  quietButton:
    "rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold text-fg ring-1 ring-line transition hover:opacity-80 disabled:opacity-40",
  input:
    "w-full rounded-xl bg-bg px-3 py-2.5 text-fg ring-1 ring-line outline-none placeholder:text-muted/60 focus:ring-accent",
  chip: (on: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-semibold ring-1 transition ${
      on ? "bg-accent text-accent-fg ring-accent" : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: "text-xs font-semibold uppercase tracking-wider text-muted",
  error: "rounded-xl bg-danger/10 px-4 py-2 text-sm text-danger ring-1 ring-danger/40",
};
