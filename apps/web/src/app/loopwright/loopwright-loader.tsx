"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads saved rides from this device, so it only renders in the browser. */
export const LoopwrightLoader = dynamic(
  () => import("./loopwright-game").then((m) => m.LoopwrightGame),
  {
    ssr: false,
    loading: () => <div className="h-[76svh] min-h-[500px] w-full rounded-md bg-surface" />,
  },
);
