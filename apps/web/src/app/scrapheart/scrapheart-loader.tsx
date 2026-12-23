"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads the saved run from this device, so it only renders in the browser. */
export const ScrapheartLoader = dynamic(
  () => import("./scrapheart-game").then((m) => m.ScrapheartGame),
  {
    ssr: false,
    loading: () => <div className="h-[78svh] min-h-[480px] w-full rounded-md bg-surface" />,
  },
);
