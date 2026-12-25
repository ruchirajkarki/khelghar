"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads the saved ride from this device, so it only renders in the browser. */
export const SandhookLoader = dynamic(() => import("./sandhook-game").then((m) => m.SandhookGame), {
  ssr: false,
  loading: () => (
    <div className="h-[82svh] min-h-[min(520px,96svh)] w-full rounded-md bg-surface" />
  ),
});
