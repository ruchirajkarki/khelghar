import { type Genome, girth, makeBody, traitsOf } from "@khelghar/wobblekin";
import { useId, useMemo } from "react";
import { coatOf, hex } from "./palette";

/** A creature standing still, drawn from its genes. For lists and the family tree. */
export function Portrait({
  genome,
  className,
  title,
}: {
  genome: Genome;
  className?: string;
  title?: string;
}) {
  const id = useId();
  const art = useMemo(() => {
    const b = makeBody(genome);
    const t = traitsOf(genome);
    const coat = coatOf(t);
    const pts: [number, number][] = [];
    const n = 12;
    const mid = b.hip;
    const at = (u: number) => ({
      x: (u - 0.5) * t.length,
      low: mid - 0.06,
      high: mid + girth(t, u) + 0.06,
    });
    for (let i = 0; i <= n; i++) pts.push([at(i / n).x, at(i / n).high]);
    const f = at(1);
    const r = at(0);
    const fh = (f.high - f.low) / 2;
    const rh = (r.high - r.low) / 2;
    const top = pts
      .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(3)} ${(-y).toFixed(3)}`)
      .join("");
    const body = `${top}A${(fh * 0.7).toFixed(3)} ${fh.toFixed(3)} 0 0 1 ${f.x.toFixed(3)} ${(-f.low).toFixed(3)}L${r.x.toFixed(3)} ${(-r.low).toFixed(3)}A${(rh * 0.6).toFixed(3)} ${rh.toFixed(3)} 0 0 1 ${r.x.toFixed(3)} ${(-r.high).toFixed(3)}Z`;
    const eye = 0.085 + fh * 0.2;
    const left = r.x - rh * 0.6 - (b.tail >= 0 ? t.tail : 0) - 0.08;
    const right = f.x + fh * 0.75 + 0.1;
    const high = f.high > r.high ? f.high : r.high;
    return { b, t, coat, body, f, fh, eye, left, right, high: high + 0.32 };
  }, [genome]);
  const { b, t, coat, body, f, fh, eye } = art;
  const side = Math.max(art.right - art.left, art.high + 0.12);
  const cx = (art.left + art.right) / 2;
  const kind = Math.min(5, Math.floor(t.pattern * 6));
  const ears = Math.min(4, Math.floor(t.ears * 5));
  return (
    <svg
      viewBox={`${cx - side / 2} ${-side + 0.1} ${side} ${side}`}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <clipPath id={id}>
        <path d={body} />
      </clipPath>
      <ellipse cx={0} cy={0} rx={t.length * 0.6} ry={0.05} fill="#000" opacity={0.16} />
      {b.legs.map((leg) => {
        const u = 0.5 + (t.legSets === 1 ? 0 : (leg.set / (t.legSets - 1) - 0.5) * t.spread);
        const x = (u - 0.5) * t.length;
        const off = leg.side ? 0.07 : -0.07;
        const thick = Math.min(0.24, 0.12 + (leg.thigh + leg.shin) * 0.12);
        return (
          <g key={`${leg.set}-${leg.side}`} opacity={leg.side ? 1 : 0.72}>
            <path
              d={`M${x} ${-(b.hip + 0.12)}L${x + off} ${-b.r[leg.foot]}`}
              stroke={hex(coat.back)}
              strokeWidth={thick}
              strokeLinecap="round"
            />
            <ellipse
              cx={x + off + b.r[leg.foot] * 0.4}
              cy={-b.r[leg.foot] * 0.6}
              rx={b.r[leg.foot] * 1.36}
              ry={b.r[leg.foot] * 0.7}
              fill={hex(coat.dark)}
            />
          </g>
        );
      })}
      {b.tail >= 0 && (
        <path
          d={`M${b.x[0] + 0.05} ${-(b.y[0] - 0.1)}Q${b.x[b.tail]} ${-b.y[b.tail] - 0.06} ${b.x[b.tail + 1]} ${-b.y[b.tail + 1]}`}
          stroke={hex(coat.back)}
          strokeWidth={0.13}
          strokeLinecap="round"
          fill="none"
        />
      )}
      {ears === 4
        ? [0.75, 0.5, 0.25].map((u) => (
            <circle
              key={u}
              cx={(u - 0.5) * t.length}
              cy={-(b.hip + girth(t, u) + 0.09)}
              r={0.1}
              fill={hex(coat.mark)}
            />
          ))
        : [-0.09, 0.09].map((o) => (
            <path
              key={o}
              d={`M${f.x + o} ${-f.high + 0.06}l${ears === 1 ? o * 2.2 : o * 0.6} ${ears === 1 ? 0.05 : -0.2}`}
              stroke={hex(ears === 3 ? 0xfff0d6 : coat.mark)}
              strokeWidth={ears === 2 ? 0.17 : ears === 0 ? 0.05 : 0.1}
              strokeLinecap="round"
            />
          ))}
      <path d={body} fill={hex(coat.back)} />
      <g clipPath={`url(#${CSS.escape(id)})`} fill={hex(coat.mark)}>
        {kind <= 1 || kind === 4 ? (
          [0.05, 0.22, 0.4, 0.57, 0.74].map((u, i) =>
            kind === 1 ? (
              <rect
                key={u}
                x={(u - 0.5) * t.length}
                y={-art.high}
                width={t.length * 0.07}
                height={(f.high - b.hip) * 1.1}
              />
            ) : (
              <circle
                key={u}
                cx={(u - 0.46) * t.length}
                cy={-(b.hip + girth(t, u) * (i % 2 ? 0.86 : 0.6))}
                r={kind === 4 ? 0.05 : 0.1}
              />
            ),
          )
        ) : kind === 2 ? (
          <rect x={-2} y={-art.high} width={4} height={art.high - b.hip - fh * 1.15} />
        ) : kind === 3 ? (
          <rect x={-0.22 * t.length} y={-art.high} width={0.4 * t.length} height={art.high} />
        ) : (
          <rect x={-2} y={-(b.hip + fh * 1.1)} width={4} height={0.09} />
        )}
        <rect
          x={-2}
          y={-(b.hip + fh * 0.45)}
          width={4}
          height={2}
          fill={hex(coat.belly)}
          opacity={0.75}
        />
      </g>
      <circle cx={f.x + fh * 0.2} cy={-(f.low + fh * 1.6)} r={eye * 1.1} fill="#fffaf0" />
      <circle
        cx={f.x + fh * 0.2 + eye * 0.35}
        cy={-(f.low + fh * 1.6)}
        r={eye * 0.66}
        fill="#231a22"
      />
      <circle
        cx={f.x + fh * 0.2 + eye * 0.55}
        cy={-(f.low + fh * 1.6 + eye * 0.3)}
        r={eye * 0.2}
        fill="#fff"
      />
      <path
        d={`M${f.x + fh * 0.32} ${-(f.low + fh * 0.72)}q${fh * 0.14} 0.05 ${fh * 0.26} -0.03`}
        stroke="#231a22"
        strokeWidth={0.035}
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
