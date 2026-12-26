"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads the saved valley from this device, so it only renders in the browser. */
export const SkyherdLoader = dynamic(() => import("./skyherd-game").then((m) => m.SkyherdGame), {
  ssr: false,
  loading: () => <div className="h-[76svh] min-h-[460px] w-full rounded-md bg-surface" />,
});
