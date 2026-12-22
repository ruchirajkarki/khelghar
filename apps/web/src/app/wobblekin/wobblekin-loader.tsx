"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads the saved voyage from this device, so it only renders in the browser. */
export const WobblekinLoader = dynamic(
  () => import("./wobblekin-game").then((m) => m.WobblekinGame),
  {
    ssr: false,
    loading: () => <div className="h-[76svh] min-h-[460px] w-full rounded-md bg-surface" />,
  },
);
