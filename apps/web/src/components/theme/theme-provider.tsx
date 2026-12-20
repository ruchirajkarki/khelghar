"use client";

import { DEFAULT_THEME_ID, getTheme, type Theme, themeCssVars } from "@khelghar/themes";
import type { ReactNode } from "react";
import { createContext, use, useCallback, useEffect, useMemo, useState } from "react";

export const THEME_STORAGE_KEY = "khelghar-theme";
const SOUND_STORAGE_KEY = "khelghar-sound";

type ThemeContextValue = {
  theme: Theme;
  setThemeId: (id: string) => void;
  soundOn: boolean;
  setSoundOn: (on: boolean) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyToPage(theme: Theme) {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(themeCssVars(theme))) root.style.setProperty(k, v);
  root.dataset.theme = theme.id;
  root.style.colorScheme = isLight(theme.ui.background) ? "light" : "dark";
}

function isLight(c: number) {
  const r = (c >> 16) & 255,
    g = (c >> 8) & 255,
    b = c & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

/**
 * Holds the chosen theme (saved in this browser). Later this can also be
 * saved on the user's account. The inline script in the layout applies the
 * saved theme before the page paints, so there's no flash.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeId, setThemeIdState] = useState(DEFAULT_THEME_ID);
  const [soundOn, setSoundOnState] = useState(true);

  useEffect(() => {
    // Read what the inline script already applied, and the sound setting.
    /* eslint-disable react-hooks/set-state-in-effect */
    setThemeIdState(getTheme(document.documentElement.dataset.theme).id);
    setSoundOnState(localStorage.getItem(SOUND_STORAGE_KEY) !== "off");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const setThemeId = useCallback((id: string) => {
    const theme = getTheme(id);
    setThemeIdState(theme.id);
    applyToPage(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme.id);
    } catch {}
  }, []);

  const setSoundOn = useCallback((on: boolean) => {
    setSoundOnState(on);
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, on ? "on" : "off");
    } catch {}
  }, []);

  const value = useMemo(
    () => ({ theme: getTheme(themeId), setThemeId, soundOn, setSoundOn }),
    [themeId, setThemeId, soundOn, setSoundOn],
  );
  return <ThemeContext value={value}>{children}</ThemeContext>;
}

export function useTheme() {
  const ctx = use(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
