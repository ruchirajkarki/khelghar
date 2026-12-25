import type { GlyphShape } from "@khelghar/first-contact";

/** One word of the visitor's writing, drawn in the current text colour. */
export function GlyphMark({ shape, className }: { shape: GlyphShape; className?: string }) {
  return (
    <svg viewBox="-0.3 -0.3 2.6 3.6" aria-hidden className={className}>
      <path
        d={shape.path}
        fill="none"
        stroke="currentColor"
        strokeWidth="0.22"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {shape.dots.map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r="0.2" fill="currentColor" />
      ))}
    </svg>
  );
}
