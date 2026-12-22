"use client";

import dynamic from "next/dynamic";

/** Echolight draws with WebGL and reads progress from this device, so it only renders in the browser. */
export const EcholightLoader = dynamic(
  () => import("./echolight-game").then((m) => m.EcholightGame),
  {
    ssr: false,
    loading: () => <div className="h-[74vh] min-h-[480px] w-full rounded-md bg-black" />,
  },
);
