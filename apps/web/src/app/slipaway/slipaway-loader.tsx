"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads the saved night from this device, so it only renders in the browser. */
export const SlipawayLoader = dynamic(() => import("./slipaway-game").then((m) => m.SlipawayGame), {
  ssr: false,
  loading: () => (
    <div className="h-[82svh] min-h-[min(480px,96svh)] w-full rounded-md bg-[#04121b]" />
  ),
});
