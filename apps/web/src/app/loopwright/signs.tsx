/** Small drawn signs: what a rider is asking for, and stars. */
import type { Want } from "@khelghar/loopwright";

export const WANT_WORDS: Record<Want, string> = {
  over: "to go upside down",
  air: "to float over a hill",
  close: "a near miss",
  fast: "to go faster",
  drop: "a big drop",
  low: "to skim the ground",
};

const PATHS: Record<Want, string> = {
  over: "M3 26h9c9 0 14-5 14-12a8 8 0 0 0-16 0c0 7 5 12 14 12h5m-4-4 4 4-4 4",
  air: "M3 26c6 0 8-13 13-13s7 13 13 13M10 8c2-3 4-4 6-4s4 1 6 4m-1-4 1 4-4 0",
  close: "M7 4v24M25 4v24M16 28V8m-4 4 4-4 4 4",
  fast: "M4 16h22m-7-7 7 7-7 7M4 9h8M4 23h8",
  drop: "M4 6h9c5 0 5 3 5 7v14m-5-5 5 5 5-5",
  low: "M4 14c8 0 6 8 12 8h12m-4-4 4 4-4 4M4 28h24",
};

export function WantSign({ want, className }: { want: Want; className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      role="img"
      aria-label={`Someone wants ${WANT_WORDS[want]}`}
    >
      <path
        d={PATHS[want]}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Stars({ n, className }: { n: number; className?: string }) {
  return (
    <span
      className={`inline-flex gap-1 ${className ?? ""}`}
      role="img"
      aria-label={`${n} of 3 stars`}
    >
      {[1, 2, 3].map((k) => (
        <svg key={k} viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
          <path
            d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"
            fill={k <= n ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  );
}
