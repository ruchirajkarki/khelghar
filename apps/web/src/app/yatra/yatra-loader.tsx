"use client";

import dynamic from "next/dynamic";

/** Yatra draws with WebGL and reads saves from this device, so it only renders in the browser. */
export const YatraLoader = dynamic(() => import("./yatra-game").then((m) => m.YatraGame), {
  ssr: false,
  loading: () => (
    <div className="h-[72vh] min-h-[440px] w-full animate-pulse rounded-2xl bg-surface" />
  ),
});
