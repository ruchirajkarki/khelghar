"use client";

import dynamic from "next/dynamic";

/**
 * The game reads the date in Nepal and your bests from this device, so it
 * only renders in the browser.
 */
export const SafariLoader = dynamic(() => import("./safari-game").then((m) => m.SafariGame), {
  ssr: false,
  loading: () => <div className="aspect-[5/3] w-full animate-pulse rounded-2xl bg-surface" />,
});
