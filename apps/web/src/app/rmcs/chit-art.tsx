/**
 * The four role chits, drawn as small slips of handmade lokta paper with an
 * ink symbol and a coloured seal. The painted chit pictures are used once they
 * load; the SVG ones below stay as the fallback, sharp at any size. The seal colours tell the roles apart and are the same
 * in every theme (see look.ts).
 */
import type { Role } from "@khelghar/rmcs";
import { fluidFrameStyle, useAtlas } from "@/lib/art/dom";
import { ROLE_LOOK } from "./look";

const INK = "#2b2118";

/** Ink symbols on a 100x100 grid. */
function RoleSymbol({ role }: { role: Role }) {
  switch (role) {
    case "raja": // Crown with three points and jewels.
      return (
        <g fill={INK}>
          <path d="M18 70 L22 34 L38 52 L50 26 L62 52 L78 34 L82 70 Z" />
          <rect x="16" y="74" width="68" height="9" rx="2" />
          <circle cx="22" cy="30" r="5" />
          <circle cx="50" cy="21" r="5" />
          <circle cx="78" cy="30" r="5" />
          <circle cx="50" cy="60" r="5" fill="#f4e7cf" />
        </g>
      );
    case "mantri": // Rolled scroll with a tie.
      return (
        <g fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M28 22 H70 a8 8 0 0 1 0 16 H36" />
          <path d="M28 22 a8 8 0 0 0 0 16 V78 a8 8 0 0 0 8 0 V38" />
          <path d="M36 78 H72 a8 8 0 0 0 0 -16 H64" />
          <path d="M46 50 H64 M46 60 H58" strokeWidth="4" />
        </g>
      );
    case "sipahi": // Upright spear behind a round shield.
      return (
        <g>
          <path d="M50 8 L57 24 L50 21 L43 24 Z" fill={INK} />
          <path d="M50 22 V94" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          <circle cx="50" cy="60" r="24" fill="#f4e7cf" stroke={INK} strokeWidth="5" />
          <circle cx="50" cy="60" r="7" fill={INK} />
          <circle cx="36" cy="60" r="3" fill={INK} />
          <circle cx="64" cy="60" r="3" fill={INK} />
          <circle cx="50" cy="46" r="3" fill={INK} />
          <circle cx="50" cy="74" r="3" fill={INK} />
        </g>
      );
    case "chor": // A tied cloth bag (the thief's bundle).
      return (
        <g fill={INK}>
          <path d="M30 44 C16 58 18 86 50 86 C82 86 84 58 70 44 Z" />
          <path d="M36 44 L30 26 L42 34 L50 22 L58 34 L70 26 L64 44 Z" />
          <rect x="34" y="40" width="32" height="7" rx="3" fill="#f4e7cf" />
        </g>
      );
  }
}

/**
 * A role chit: the painted chit picture (lib/art) when it has loaded, or the
 * chit drawn here in SVG. It fills the width its className gives it.
 */
export function ChitArt({ role, className }: { role: Role; className?: string }) {
  const pic = fluidFrameStyle(useAtlas("rmcs"), role);
  if (pic) {
    return (
      <div className={className}>
        <div role="img" aria-label={`${ROLE_LOOK[role].name} chit`} style={pic} />
      </div>
    );
  }
  return <DrawnChit role={role} className={className} />;
}

/** The chit drawn in SVG; height is 4/3 of its width. */
function DrawnChit({ role, className }: { role: Role; className?: string }) {
  const look = ROLE_LOOK[role];
  const id = `chit-${role}`;
  return (
    <svg viewBox="0 0 120 160" className={className} role="img" aria-label={`${look.name} chit`}>
      <defs>
        <linearGradient id={`${id}-paper`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7ecd6" />
          <stop offset="1" stopColor="#e6d3b0" />
        </linearGradient>
      </defs>
      {/* Paper with torn-looking edges and a fold across the middle. */}
      <path
        d="M6 8 L22 5 L40 8 L58 4 L76 7 L94 4 L114 8 L116 40 L113 80 L116 120 L113 154 L94 157 L74 154 L56 157 L38 154 L20 157 L5 153 L8 120 L5 80 L8 40 Z"
        fill={`url(#${id}-paper)`}
        stroke="#b79b70"
        strokeWidth="1.2"
      />
      <path d="M8 80 L113 80" stroke="#b79b70" strokeWidth="1" opacity="0.6" />
      <path d="M8 81.5 L113 81.5" stroke="#fffaf0" strokeWidth="1" opacity="0.7" />
      {/* Fibres in the paper. */}
      <g stroke="#c9b08a" strokeWidth="0.8" opacity="0.55" strokeLinecap="round">
        <path d="M18 24 q6 2 10 -1" />
        <path d="M82 34 q5 -3 11 0" />
        <path d="M28 120 q7 3 12 0" />
        <path d="M78 132 q4 2 9 -2" />
        <path d="M60 18 q3 2 7 0" />
        <path d="M20 96 q4 -2 8 1" />
      </g>
      <g transform="translate(20 22) scale(0.8)">
        <RoleSymbol role={role} />
      </g>
      {/* Seal with the role's colour. */}
      <circle cx="60" cy="128" r="17" fill={look.seal} />
      <circle
        cx="60"
        cy="128"
        r="13"
        fill="none"
        stroke="#fff6e6"
        strokeWidth="1.2"
        opacity="0.6"
      />
      <text
        x="60"
        y="133"
        textAnchor="middle"
        fontSize="13"
        fontWeight="700"
        fill="#fff6e6"
        fontFamily="inherit"
      >
        {look.short}
      </text>
    </svg>
  );
}

/** A small coloured tag with the role name, for seats and results. */
export function RoleTag({ role }: { role: Role }) {
  const look = ROLE_LOOK[role];
  return (
    <span
      className="rounded-[3px] px-2 py-0.5 text-xs font-semibold text-[#fff6e6]"
      style={{ background: look.seal }}
    >
      {look.name}
    </span>
  );
}
