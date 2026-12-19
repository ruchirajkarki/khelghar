"use client";

import dynamic from "next/dynamic";

/**
 * The game reads the date in Nepal and saved daily results from this device,
 * so it only renders in the browser.
 */
export const MapPinLoader = dynamic(() => import("./map-pin-game").then((m) => m.MapPinGame), {
  ssr: false,
  loading: () => <div className="h-96 w-full animate-pulse rounded-2xl bg-surface" />,
});
