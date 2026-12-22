"use client";

import dynamic from "next/dynamic";

/** Reads saved progress and the date in Nepal from this device, so it only renders in the browser. */
export const FoldlandsLoader = dynamic(
  () => import("./foldlands-game").then((m) => m.FoldlandsGame),
  {
    ssr: false,
    loading: () => <div className="h-[min(74dvh,46rem)] min-h-[26rem] rounded-md bg-surface-2" />,
  },
);
