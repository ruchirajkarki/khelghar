import {
  COLOURS,
  type Colour,
  type Command,
  NOUNS,
  type Noun,
  type Statement,
} from "@khelghar/first-contact";

export type Mood = "calm" | "pleased" | "recoil" | "puzzled" | "gone";

/**
 * The docking bay. It keeps its own dark palette in every site theme: it is a
 * window onto a dark room, and the visitor's writing is made of light.
 */
const INK = "#15120f";
const BONE = "#d8ccb6";
const LAMP = "#e9b85c";
const PAINT: Record<Colour, { face: string; edge: string; mark: string }> = {
  red: { face: "#a9452f", edge: "#6d2a1c", mark: "#e6b59c" },
  blue: { face: "#4a7390", edge: "#2a4558", mark: "#bcd3df" },
};

const THINGS = COLOURS.flatMap((colour) => NOUNS.map((noun) => ({ colour, noun })));
const X: Record<string, number> = {
  "red crate": 110,
  "blue jar": 250,
  "red jar": 390,
  "blue crate": 530,
};
const xOf = (t: { colour: Colour; noun: Noun }) => X[`${t.colour} ${t.noun}`];

const MOODS: Record<Mood, string> = {
  calm: "none",
  pleased: "translateY(-10px)",
  recoil: "translateY(14px) scale(0.9)",
  puzzled: "rotate(9deg)",
  gone: "translateY(60px) scale(0.6)",
};

const move = { transition: "transform 600ms ease-out, opacity 600ms ease-out" };

function Visitor({ mood, speaking }: { mood: Mood; speaking: boolean }) {
  const eye = mood === "recoil" ? 3 : mood === "pleased" ? 11 : 8;
  return (
    <g
      style={{
        ...move,
        transform: MOODS[mood],
        transformOrigin: "320px 250px",
        opacity: mood === "gone" ? 0 : 1,
      }}
    >
      {/* arms */}
      <path
        d="M262 210C228 224 214 250 216 282M378 210C412 224 426 250 424 282"
        fill="none"
        stroke={BONE}
        strokeWidth="7"
        strokeLinecap="round"
      />
      {/* a folded, hooded body, like a paper lantern */}
      <path
        d="M320 58C286 74 262 132 252 288H388C378 132 354 74 320 58Z"
        fill={BONE}
        stroke="#8f8370"
        strokeWidth="2"
      />
      <path
        d="M320 58C306 110 294 190 290 288M320 58C334 110 346 190 350 288"
        fill="none"
        stroke="#a99c86"
        strokeWidth="2"
      />
      {/* face: one tall opening with a light in it */}
      <ellipse cx="320" cy="138" rx="19" ry="34" fill={INK} />
      <ellipse
        cx="320"
        cy="138"
        rx="7"
        ry={eye * 2}
        fill={speaking ? "#fff0c4" : LAMP}
        style={{
          transition: "transform 140ms ease-out, fill 140ms ease-out",
          transformOrigin: "320px 138px",
          transform: speaking ? "scale(1.7, 1.25)" : "none",
        }}
      />
    </g>
  );
}

/** Red things carry a slash and blue things a ring, so colour is never the only clue. */
function Mark({ colour, y }: { colour: Colour; y: number }) {
  const { mark } = PAINT[colour];
  return colour === "red" ? (
    <path d={`M-9 ${y + 9}L9 ${y - 9}`} stroke={mark} strokeWidth="4" strokeLinecap="round" />
  ) : (
    <circle cy={y} r="8" fill="none" stroke={mark} strokeWidth="4" />
  );
}

function Thing({ colour, noun, event }: { colour: Colour; noun: Noun; event: Statement | null }) {
  const { face, edge } = PAINT[colour];
  // A refused action starts, then stops part way.
  const amount = event ? (event.not ? 0.3 : 1) : 0;
  const lift = event?.verb === "give" ? amount : 0;
  const lid = event?.verb === "open" ? amount : 0;
  const top = noun === "crate" ? -52 : -60;
  return (
    <g transform={`translate(${xOf({ colour, noun })} 330)`}>
      <g style={{ ...move, transform: `translateY(${-46 * lift}px)` }}>
        {noun === "crate" ? (
          <>
            <rect x="-36" y="-52" width="72" height="52" rx="2" fill={face} />
            <path d="M-36 -17H36" stroke={edge} strokeWidth="3" />
            <Mark colour={colour} y={-34} />
          </>
        ) : (
          <>
            <path
              d="M-17 -60H17V-50C30 -44 31 -34 31 -24C31 -8 24 0 14 0H-14C-24 0 -31 -8 -31 -24C-31 -34 -30 -44 -17 -50Z"
              fill={face}
            />
            <Mark colour={colour} y={-24} />
          </>
        )}
        <rect
          x={noun === "crate" ? -40 : -21}
          y={top - 9}
          width={noun === "crate" ? 80 : 42}
          height="11"
          rx="2"
          fill={edge}
          style={{
            ...move,
            transformBox: "fill-box",
            transformOrigin: "100% 100%",
            transform: `rotate(${62 * lid}deg)`,
          }}
        />
      </g>
      {event?.not && (
        <g stroke={BONE} strokeWidth="9" strokeLinecap="round" fill="none">
          <path d="M-30 -48L-24 -20M-10 -54L-8 -20M10 -54L8 -20M30 -48L24 -20" />
          <path d="M-26 -52C-10 -66 10 -66 26 -52" strokeWidth="13" />
        </g>
      )}
      <text
        y="26"
        textAnchor="middle"
        fontSize="17"
        fill="#cfc3ad"
        style={{ fontFamily: "var(--k-font-body)" }}
      >
        {colour} {noun}
      </text>
    </g>
  );
}

export function Scene({
  event,
  arm,
  mood,
  speaking,
  label,
}: {
  /** What is happening to one of the things. */
  event: Statement | null;
  /** What the station arm is about to do. */
  arm: Command | null;
  mood: Mood;
  /** Its light flares with each word it says. */
  speaking: boolean;
  /** The scene in words, for screen readers. */
  label: string;
}) {
  const lit = event?.verb === "light" ? event : null;
  return (
    <svg viewBox="0 0 640 372" role="img" aria-label={label} className="block w-full">
      <rect width="640" height="372" fill={INK} />
      {/* window */}
      <circle cx="320" cy="162" r="150" fill="#090807" stroke="#3b332a" strokeWidth="12" />
      <path d="M196 234A160 160 0 0 1 444 234A146 146 0 0 1 196 234Z" fill="#2b2520" />
      <g fill="#b9ad97">
        <circle cx="222" cy="104" r="1.8" />
        <circle cx="256" cy="62" r="1.2" />
        <circle cx="398" cy="80" r="1.8" />
        <circle cx="432" cy="140" r="1.3" />
        <circle cx="206" cy="166" r="1.3" />
        <circle cx="372" cy="44" r="1.2" />
      </g>
      <Visitor mood={mood} speaking={speaking} />
      {/* counter */}
      <rect y="280" width="640" height="92" fill="#2a231d" />
      <rect y="280" width="640" height="4" fill="#4a3f33" />
      {lit && (
        <path
          d={`M${xOf(lit) - 8} 0H${xOf(lit) + 8}L${xOf(lit) + 58} 336H${xOf(lit) - 58}Z`}
          fill={LAMP}
          opacity={lit.not ? 0.12 : 0.34}
        />
      )}
      {THINGS.map((t) => (
        <Thing
          key={`${t.colour} ${t.noun}`}
          {...t}
          event={event && event.colour === t.colour && event.noun === t.noun ? event : null}
        />
      ))}
      {arm && (
        <g transform={`translate(${xOf(arm)} 0)`} stroke="#8c8375" fill="none">
          <path d="M0 0V212" strokeWidth="9" />
          <path d="M-24 250V230L0 212L24 230V250" strokeWidth="7" strokeLinejoin="round" />
          <circle cy="212" r="8" fill="#8c8375" />
        </g>
      )}
    </svg>
  );
}
