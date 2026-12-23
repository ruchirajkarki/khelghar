/** Small drawings for the things you count: pups, breaths, moths, and each cave's three marks. */
import type { Result } from "@khelghar/echolight";

interface Size {
  size?: number;
}

export function PupMark({ on }: { on: boolean }) {
  return (
    <svg aria-hidden width="20" height="24" viewBox="0 0 20 24" className={on ? "" : "opacity-60"}>
      <path
        d="M8 1v3M12 1v3M10 4c4 0 5.6 3.4 5.4 7.4-.1 2.4-1.3 4-2.6 5l1.5 5.6-3-2.6H8.7l-3 2.6 1.5-5.6c-1.3-1-2.5-2.6-2.6-5C4.400 7.400 6 4 10 4Z"
        fill={on ? "#ffb48f" : "none"}
        stroke={on ? "#ffb48f" : "#f2e6d0"}
        strokeWidth="1.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BreathMark({ on }: { on: boolean }) {
  return (
    <svg aria-hidden width="20" height="20" viewBox="0 0 20 20" className={on ? "" : "opacity-35"}>
      <g fill="none" stroke="#ffe0b0" strokeLinecap="round" strokeWidth={on ? 2.4 : 1.2}>
        <path d="M5 7.500a4 4 0 0 1 0 5" />
        <path d="M9 4.500a8 8 0 0 1 0 11" />
        <path d="M13 1.800a12 12 0 0 1 0 16.400" />
      </g>
    </svg>
  );
}

export function MothMark({ size = 20 }: Size) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M11 8C8 4 3 4 2 6c-.8 2 1 6 4 7-2 1-2 4 0 5s4-1 5-4V8ZM13 8c3-4 8-4 9-2 .8 2-1 6-4 7 2 1 2 4 0 5s-4-1-5-4V8ZM12 7.500c.6 0 1 .8 1 2v7c0 1.300-.4 2-1 2s-1-.7-1-2v-7c0-1.200.4-2 1-2Z" />
      <path
        d="M11.500 7C11 5 9.500 3.800 8.500 3.500M12.500 7c.5-2 2-3.200 3-3.500"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ClosedEye({ size = 20 }: Size) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M2.500 9.500c5 6 14 6 19 0M5 13l-2 3M9.500 14.700l-.8 3.500M14.500 14.700l.8 3.500M19 13l2 3" />
    </svg>
  );
}

function SoftVoice({ size = 20 }: Size) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="6" cy="12" r="2.500" fill="currentColor" stroke="none" />
      <path d="M11 8.500a5 5 0 0 1 0 7" />
      <path d="M15 5.500a9.500 9.500 0 0 1 0 13" strokeDasharray="1.500 4" />
    </svg>
  );
}

export const MARKS: {
  id: keyof Result["marks"];
  name: string;
  how: (r: Result, par: number) => string;
  Icon: (p: Size) => React.ReactNode;
}[] = [
  {
    id: "fed",
    name: "Well fed",
    how: (r) => `${r.moths} of ${r.allMoths} moths eaten`,
    Icon: MothMark,
  },
  {
    id: "unseen",
    name: "Never caught",
    how: (r) =>
      r.caught === 0
        ? "Nothing got hold of you"
        : `Caught ${r.caught} ${r.caught === 1 ? "time" : "times"}`,
    Icon: ClosedEye,
  },
  {
    id: "soft",
    name: "Soft voice",
    how: (r, par) => `${r.calls} loud ${r.calls === 1 ? "call" : "calls"}, ${par} or fewer wanted`,
    Icon: SoftVoice,
  },
];
