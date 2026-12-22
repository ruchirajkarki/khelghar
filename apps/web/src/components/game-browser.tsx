"use client";

import { CATEGORIES, type GameInfo, type GameTag, playsSolo } from "@khelghar/platform/games";
import Link from "next/link";
import { Fragment, useState } from "react";
import { GameThumb } from "@/components/game-thumb";

const LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<GameTag, string>;

/**
 * The game index on the home page: category tabs, then every game as a row on
 * a hairline list: its thumbnail, name, what it is and how you can play. Rows,
 * not boxed cards; see docs/design.md.
 */
/** For staff: how games players can't all see are set, shown beside the name. */
export type StaffMarks = Record<string, "groups" | "off">;

export function GameBrowser({ games, marks }: { games: GameInfo[]; marks?: StaffMarks }) {
  const [category, setCategory] = useState<GameTag | "all">("all");
  const playable = games.filter((g) => g.status === "playable");
  const comingSoon = games.some((g) => g.status !== "playable");
  const counts = Object.fromEntries(
    CATEGORIES.map((c) => [c.id, playable.filter((g) => g.tags?.includes(c.id)).length]),
  ) as Record<GameTag, number>;
  const shown = category === "all" ? playable : playable.filter((g) => g.tags?.includes(category));

  return (
    <section aria-labelledby="all-games">
      <h2 id="all-games" className="scroll-mt-6 text-2xl">
        All games
      </h2>
      <div className="mt-2 border-b border-line">
        <nav
          aria-label="Game categories"
          className="-mb-px flex gap-x-5 overflow-x-auto whitespace-nowrap text-sm sm:flex-wrap sm:overflow-visible"
        >
          <Tab active={category === "all"} onClick={() => setCategory("all")} n={playable.length}>
            Everything
          </Tab>
          {CATEGORIES.filter((c) => counts[c.id] > 0).map((c) => (
            <Tab
              key={c.id}
              active={category === c.id}
              onClick={() => setCategory(c.id)}
              n={counts[c.id]}
            >
              {c.label}
            </Tab>
          ))}
        </nav>
      </div>

      <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((game) => (
          <GameEntry key={game.slug} game={game} mark={marks?.[game.slug]} />
        ))}
      </ul>

      {comingSoon && category === "all" && (
        <p className="mt-8 text-sm text-muted">
          More games are being built. They show up here when they&apos;re ready.
        </p>
      )}
    </section>
  );
}

function Tab({
  active,
  onClick,
  n,
  children,
}: {
  active: boolean;
  onClick: () => void;
  n: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`border-b-2 py-3 transition-colors ${
        active ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
      }`}
    >
      {children}
      <span className="ml-1 text-muted tabular-nums">{n}</span>
    </button>
  );
}

function GameEntry({ game, mark }: { game: GameInfo; mark?: "groups" | "off" }) {
  const ways = [
    playsSolo(game) ? "Plays solo" : null,
    ...(game.tags?.filter((t) => t !== "solo").map((t) => LABEL[t]) ?? []),
  ].filter((w): w is string => Boolean(w));
  return (
    <li className="min-w-0 border-b border-line">
      <Link href={`/${game.slug}`} className="group flex items-start gap-4 py-4">
        <GameThumb game={game} />
        <div className="min-w-0 pt-0.5">
          <h3 className="text-xl decoration-accent decoration-2 underline-offset-4 group-hover:underline">
            {game.name}
            {mark && (
              <span className="ml-2 align-middle text-sm font-medium text-muted">
                {mark === "off" ? "switched off" : "beta groups only"}
              </span>
            )}
          </h3>
          <p className="mt-1 line-clamp-2 text-sm text-muted">{game.tagline}</p>
          <p className="mt-1.5 text-sm text-muted">
            {ways.map((w, i) => (
              <Fragment key={w}>
                {i > 0 && " · "}
                <span className="whitespace-nowrap">{w}</span>
              </Fragment>
            ))}
          </p>
        </div>
      </Link>
    </li>
  );
}
