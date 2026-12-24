"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads progress from this device, so it only renders in the browser. */
export const BurrowboundLoader = dynamic(
  () => import("./burrowbound-game").then((m) => m.BurrowboundGame),
  {
    ssr: false,
    loading: () => <div className="h-[78svh] min-h-[480px] w-full rounded-md bg-surface" />,
  },
);
