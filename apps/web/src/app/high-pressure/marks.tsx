/** Small drawings for the screen: no emoji, no icon font. */
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;
const box = (p: P) => ({ viewBox: "0 0 24 24", "aria-hidden": true, ...p }) as const;

/** A brass helmet: the mark for a call well done. */
export function Helmet({ on, ...p }: P & { on: boolean }) {
  return (
    <svg {...box(p)}>
      <path
        d="M3 16.5c0-6.2 3.9-10 9-10s9 3.8 9 10l1.6 1.2c.6.5.3 1.3-.5 1.3H1.9c-.8 0-1.1-.8-.5-1.3z"
        fill={on ? "#d8a848" : "none"}
        stroke={on ? "#8a6420" : "currentColor"}
        strokeOpacity={on ? 1 : 0.45}
        strokeWidth="1.4"
      />
      <path
        d="M12 3.6c-1 0-1.6.9-1.6 2v8.8h3.2V5.6c0-1.1-.6-2-1.6-2z"
        fill={on ? "#f0cd7c" : "none"}
        stroke={on ? "#8a6420" : "currentColor"}
        strokeOpacity={on ? 1 : 0.45}
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function Tortoise({ on, ...p }: P & { on: boolean }) {
  return (
    <svg {...box(p)}>
      <path
        d="M3.5 15.5c0-4.6 3.3-7.5 7.5-7.5s7 2.9 7 7.5z"
        fill={on ? "#8a9a4a" : "none"}
        stroke="currentColor"
        strokeOpacity={on ? 0.9 : 0.4}
        strokeWidth="1.4"
      />
      <path
        d="M18 13.5c.6-1.7 1.6-2.6 2.8-2.4 1.1.2 1.5 1.4 1 2.4-.5 1.1-1.8 2-3.8 2M6 15.7v2.2h2.4v-2.2M13 15.7v2.2h2.4v-2.2M8 8.8l1.5 6.5M14 8.8l-1.5 6.5"
        fill="none"
        stroke="currentColor"
        strokeOpacity={on ? 0.9 : 0.4}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Pause(p: P) {
  return (
    <svg {...box(p)}>
      <path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Speaker({ on, ...p }: P & { on: boolean }) {
  return (
    <svg
      {...box(p)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z" fill="currentColor" />
      {on ? (
        <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />
      ) : (
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      )}
    </svg>
  );
}

/** The two grips of the hose. */
export function FlyMark(p: P) {
  return (
    <svg
      {...box(p)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 11V3M8.4 6.4 12 2.8l3.6 3.6" />
      <path d="M12 14l-3.5 7M12 14v7.4M12 14l3.5 7" strokeOpacity=".75" />
    </svg>
  );
}
export function SprayMark(p: P) {
  return (
    <svg
      {...box(p)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 13.6 9 11.2v4.6z" fill="currentColor" />
      <path d="M11.5 12.4 21 8M11.8 13.8l9.6.4M11.5 15.2l8.6 5" strokeOpacity=".85" />
    </svg>
  );
}
export function WhirlMark(p: P) {
  return (
    <svg {...box(p)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M12 12c0-1.6 2.4-1.8 3-.2.9 2.4-1.6 4.7-4.2 4.2C7.300 15.300 6 11.700 7.500 8.700 9.300 5.300 14 4.300 17.300 6.500 20.300 8.500 21.200 12 20.300 15" />
    </svg>
  );
}
export function TossMark(p: P) {
  return (
    <svg
      {...box(p)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 18C6 8 13 5 19 10.500M19.800 5.800 19.400 11l-5.200-.6" />
      <path d="M15 20h7" strokeWidth="2.600" />
    </svg>
  );
}
