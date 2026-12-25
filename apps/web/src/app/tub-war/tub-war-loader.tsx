"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads the saved voyage from this device, so it only renders in the browser. */
export const TubWarLoader = dynamic(() => import("./tub-war-game").then((m) => m.TubWarGame), {
  ssr: false,
  loading: () => <div className="h-[78svh] min-h-[480px] w-full rounded-md bg-surface" />,
});
