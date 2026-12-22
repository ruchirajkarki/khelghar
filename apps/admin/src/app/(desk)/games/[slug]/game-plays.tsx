import { Ago } from "@/components/ago";
import { DayBars } from "@/components/day-bars";
import { tableMode } from "@/lib/format";
import type { GamePlaysData } from "@/lib/plays";

/** How much a game is played: a column per day, and where people play it. */
export function GamePlays({
  plays,
  days,
  atStart,
}: {
  plays: GamePlaysData;
  days: number;
  atStart: boolean;
}) {
  return (
    <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
      <DayBars title="Plays" days={plays.perDay} />
      <div className="text-sm">
        <h2 className="text-base font-semibold">How they play it</h2>
        {plays.ways.length === 0 ? (
          <p className="mt-3 text-muted-foreground">
            {plays.total === 0 ? "No plays counted yet." : `None in the last ${days} days.`}
          </p>
        ) : (
          <ul className="mt-2 border-t">
            {plays.ways.map((w) => (
              <li
                key={`${w.place}-${w.mode}`}
                className="flex justify-between gap-4 border-b py-2.5"
              >
                <span>
                  {w.place === "device"
                    ? "On their own device"
                    : w.mode
                      ? tableMode(w.mode)
                      : "Online table"}
                  {w.place === "online" && w.mode !== "solo" && w.people !== null && (
                    <span className="block text-muted-foreground">
                      {w.people.toFixed(1)} people on average
                    </span>
                  )}
                </span>
                <span className="tabular-nums">{w.n}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-muted-foreground">
          {plays.total > 0 && (
            <>
              {plays.total} in all, the last one <Ago at={plays.last} />.{" "}
            </>
          )}
          {atStart
            ? "Counted when someone starts, or once per visit."
            : "Counted when a game is played to the end."}
        </p>
      </div>
    </div>
  );
}
