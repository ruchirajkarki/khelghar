/** Shared look for the map pin screens, from the theme's tokens (see AGENTS.md). */

import { CATEGORIES, type Category } from "@khelghar/map-pin";
import { lobbyUi } from "@/components/lobby/ui";

export const ui = {
  ...lobbyUi,
  notice: "rounded-xl bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-line",
  big: "font-heading text-2xl font-bold sm:text-3xl",
};

export const CATEGORY_ICON: Record<Category, string> = {
  district: "🗺️",
  peak: "🏔️",
  lake: "💧",
  temple: "🛕",
};

export function categoryLabel(c: Category) {
  return CATEGORIES.find((x) => x.id === c)?.label ?? c;
}

export function kmText(km: number | null) {
  if (km === null) return "No pin";
  if (km === 0) return "Inside!";
  return km < 10 ? `${km.toFixed(1)} km off` : `${Math.round(km)} km off`;
}
