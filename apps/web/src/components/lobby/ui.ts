/**
 * Shared control styles, built from the site theme's tokens. Rules in
 * docs/design.md: one primary button per screen, small corner radius (no
 * pills), sentence-case labels, no emoji as icons.
 */
export const lobbyUi = {
  /** A plain surface. Use it only when the content really is a separate object; prefer spacing and rules. */
  panel: "rounded-md bg-surface p-4 ring-1 ring-line",
  /** The one main action on a screen. */
  button:
    "inline-flex items-center justify-center rounded-[5px] bg-accent px-5 py-2.5 font-semibold text-accent-fg shadow-[inset_0_-2px_0_rgb(0_0_0/0.22)] transition-[filter,transform] hover:brightness-110 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40",
  /** A real action that isn't the main one. */
  secondaryButton:
    "inline-flex items-center justify-center rounded-[5px] px-5 py-2.5 font-semibold text-fg ring-1 ring-inset ring-fg/35 transition-colors hover:bg-surface-2 hover:ring-fg/60 disabled:cursor-not-allowed disabled:opacity-40",
  /** Small, low-key actions (copy link, leave, start with bots). */
  quietButton:
    "inline-flex items-center justify-center rounded-[5px] px-3 py-2 text-sm font-semibold text-fg ring-1 ring-inset ring-line transition-colors hover:bg-surface-2 disabled:opacity-40",
  input:
    "w-full rounded-[5px] bg-bg px-3 py-2.5 text-fg ring-1 ring-inset ring-line outline-none placeholder:text-muted/70 focus:ring-2 focus:ring-accent",
  /** One option in a segmented choice (see ChoiceRow). */
  chip: (on: boolean) =>
    `rounded-[4px] px-3.5 py-2 text-sm font-medium ring-1 ring-inset transition-colors ${
      on ? "bg-fg text-bg ring-fg" : "text-fg ring-line hover:bg-surface-2"
    }`,
  label: "text-sm font-medium text-muted",
  error: "rounded-[5px] bg-danger/10 px-4 py-2 text-sm text-danger",
};
