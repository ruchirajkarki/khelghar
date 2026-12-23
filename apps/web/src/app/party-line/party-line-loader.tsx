"use client";

import dynamic from "next/dynamic";

/** Reads the saved winter from this device, so it only renders in the browser. */
export const PartyLineLoader = dynamic(
  () => import("./party-line-game").then((m) => m.PartyLineGame),
  {
    ssr: false,
    loading: () => <div className="h-[min(80dvh,46rem)] w-full rounded-md bg-[#0b0a09]" />,
  },
);
