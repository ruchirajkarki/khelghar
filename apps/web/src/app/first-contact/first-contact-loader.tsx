"use client";

import dynamic from "next/dynamic";

/** Reads today's date and the saved visit from this device, so it only renders in the browser. */
export const FirstContactLoader = dynamic(
  () => import("./first-contact-game").then((m) => m.FirstContactGame),
  {
    ssr: false,
    loading: () => <div className="aspect-[8/5] w-full max-w-3xl rounded-md bg-surface" />,
  },
);
