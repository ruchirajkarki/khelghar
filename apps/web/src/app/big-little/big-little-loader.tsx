"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads the save from this device, so it only renders in the browser. */
export const BigLittleLoader = dynamic(
  () => import("./big-little-game").then((m) => m.BigLittleGame),
  {
    ssr: false,
    loading: () => <div className="h-[82svh] min-h-[460px] w-full rounded-md bg-surface" />,
  },
);
