"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads the saved journey from this device, so it only renders in the browser. */
export const SwingbackLoader = dynamic(
  () => import("./swingback-game").then((m) => m.SwingbackGame),
  {
    ssr: false,
    loading: () => <div className="h-[78svh] min-h-[480px] w-full rounded-md bg-surface" />,
  },
);
