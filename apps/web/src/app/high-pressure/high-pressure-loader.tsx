"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads the saved town from this device, so it only renders in the browser. */
export const HighPressureLoader = dynamic(
  () => import("./high-pressure-game").then((m) => m.HighPressureGame),
  {
    ssr: false,
    loading: () => <div className="h-[78svh] min-h-[480px] w-full rounded-md bg-surface" />,
  },
);
