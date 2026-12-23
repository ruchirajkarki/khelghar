"use client";

import dynamic from "next/dynamic";

/** Draws with WebGL and reads progress from this device, so it only renders in the browser. */
export const FiveOfMeLoader = dynamic(
  () => import("./five-of-me-game").then((m) => m.FiveOfMeGame),
  {
    ssr: false,
    loading: () => (
      <div className="h-[82vh] max-h-[820px] min-h-[520px] w-full rounded-md bg-[#131b1c]" />
    ),
  },
);
