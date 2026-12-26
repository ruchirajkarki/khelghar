/** Small drawn marks: leaves for how well a place was crossed, and the sun figs. */
export function Leaf({ on, size = 20 }: { on: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden
      className={on ? "text-accent" : "text-muted opacity-45"}
    >
      <path
        d="M4 20C4 11 9 4.5 20.5 3.5 21 14 15 20 7.5 18.5"
        fill={on ? "currentColor" : "none"}
        fillOpacity={0.9}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M4 21C7 15.5 10.5 11.5 16 8"
        fill="none"
        stroke={on ? "var(--color-bg)" : "currentColor"}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Leaves({ n, size }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3].map((i) => (
        <Leaf key={i} on={n >= i} size={size} />
      ))}
      <span className="sr-only">{`${n} of 3 leaves`}</span>
    </span>
  );
}

export function SunFig({ on, size = 18 }: { on: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden
      className={on ? "text-accent" : "text-muted opacity-45"}
    >
      <path
        d="M12 6.5C6.5 9 4.5 13 5.2 16.2 6 19.6 9 21.2 12 21.2s6-1.6 6.8-5C19.5 13 17.5 9 12 6.5Z"
        fill={on ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M12 6.5V2.8M12 4.5c2-1.7 4-1.7 5.5-.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function SunFigs({ got, of = 3 }: { got: number[]; of?: number }) {
  return (
    <span className="inline-flex gap-0.5">
      {Array.from({ length: of }, (_, i) => i).map((i) => (
        <SunFig key={i} on={got.includes(i)} />
      ))}
      <span className="sr-only">{`${got.length} of ${of} sun figs`}</span>
    </span>
  );
}
