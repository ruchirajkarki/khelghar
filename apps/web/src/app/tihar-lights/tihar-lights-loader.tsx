"use client";

import dynamic from "next/dynamic";

/**
 * The game reads the date in Nepal and saved progress from this device, so
 * it only renders in the browser.
 */
export const TiharLightsLoader = dynamic(
  () => import("./tihar-lights-game").then((m) => m.TiharLightsGame),
  {
    ssr: false,
    loading: () => (
      <div className="aspect-square w-full max-w-[640px] animate-pulse rounded-2xl bg-surface" />
    ),
  },
);
