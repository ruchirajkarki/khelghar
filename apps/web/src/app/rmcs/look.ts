/**
 * How Raja Mantri Chor Sipahi looks. Page colours come from the site theme's
 * tokens. The seal colours (earth pigments: ochre, malachite, indigo,
 * sindoor-brown) tell the four roles apart and stay the same in every theme;
 * they can move under the Theme type's games.rmcs later. Chit art: chit-art.tsx.
 */
import type { Role } from "@khelghar/rmcs";
import { lobbyUi } from "@/components/lobby/ui";

export const ROLE_LOOK: Record<
  Role,
  { name: string; short: string; nepali: string; seal: string }
> = {
  raja: { name: "Raja", short: "रा", nepali: "राजा", seal: "#b07a1f" },
  mantri: { name: "Mantri", short: "म", nepali: "मन्त्री", seal: "#4d7346" },
  sipahi: { name: "Sipahi", short: "सि", nepali: "सिपाही", seal: "#3e5d86" },
  chor: { name: "Chor", short: "चो", nepali: "चोर", seal: "#9c3a2c" },
};

/** Page pieces, built from the site theme's tokens (see AGENTS.md). */
export const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  chip: lobbyUi.chip,
  label: lobbyUi.label,
  seat: (highlight: boolean) =>
    `relative border-l-2 py-2 pl-3 transition-colors ${highlight ? "border-accent" : "border-line"}`,
  notice: "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-inset ring-accent/50",
  error: lobbyUi.error,
};
