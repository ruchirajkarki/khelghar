/**
 * A small line drawing of a Baghchal board: 5 by 5 points, with diagonals
 * through every other point, tigers on the corners and a few goats placed.
 * Original art for Khelghar; colours come from the theme.
 */
const P = [10, 30, 50, 70, 90];

export function BaghchalBoardArt({ className }: { className?: string }) {
  const lines: [number, number, number, number][] = [];
  for (const v of P) {
    lines.push([10, v, 90, v], [v, 10, v, 90]);
  }
  // The two long diagonals and the diamond through the edge midpoints.
  lines.push(
    [10, 10, 90, 90],
    [90, 10, 10, 90],
    [50, 10, 90, 50],
    [90, 50, 50, 90],
    [50, 90, 10, 50],
    [10, 50, 50, 10],
  );
  const tigers = [
    [10, 10],
    [90, 10],
    [10, 90],
    [90, 90],
  ];
  const goats = [
    [30, 30],
    [50, 50],
    [70, 30],
    [50, 70],
  ];
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g stroke="var(--k-muted)" strokeWidth="1.4" strokeLinecap="round">
        {lines.map(([x1, y1, x2, y2], i) => (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />
        ))}
      </g>
      {tigers.map(([x, y]) => (
        <circle key={`t${x}${y}`} cx={x} cy={y} r="6.5" fill="var(--k-accent)" />
      ))}
      {goats.map(([x, y]) => (
        <circle
          key={`g${x}${y}`}
          cx={x}
          cy={y}
          r="5.5"
          fill="var(--k-bg)"
          stroke="var(--k-text)"
          strokeWidth="1.6"
        />
      ))}
    </svg>
  );
}
