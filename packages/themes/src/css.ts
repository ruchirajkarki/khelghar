import type { Theme } from "./types";

export const toHex = (c: number) => "#" + c.toString(16).padStart(6, "0");

/** CSS variables for the page around the game. */
export function themeCssVars(theme: Theme): Record<string, string> {
  const u = theme.ui;
  return {
    "--k-bg": toHex(u.background),
    "--k-surface": toHex(u.surface),
    "--k-surface-2": toHex(u.surfaceRaised),
    "--k-text": toHex(u.text),
    "--k-muted": toHex(u.textMuted),
    "--k-accent": toHex(u.accent),
    "--k-accent-text": toHex(u.accentText),
    "--k-border": toHex(u.border),
    "--k-danger": toHex(u.danger),
    "--k-font-heading": theme.fonts.heading,
    "--k-font-body": theme.fonts.body,
  };
}
