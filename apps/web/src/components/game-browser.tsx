"use client";

import Link from "next/link";
import { useState } from "react";
import { CATEGORIES, type GameInfo, type GameTag, playsSolo } from "@/lib/games";

const LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<GameTag, string>;

/**
 * The game index on the home page: category tabs, then every game as a line of
 * text (name, what it is, how you can play). No icons or boxes; see docs/design.md.
 */
export function GameBrowser({ games }: { games: GameInfo[] }) {
  const [category, setCategory] = useState<GameTag | "all">("all");
  const playable = games.filter((g) => g.status === "playable");
  const comingSoon = games.some((g) => g.status !== "playable");
  const counts = Object.fromEntries(
    CATEGORIES.map((c) => [c.id, playable.filter((g) => g.tags?.includes(c.id)).length]),
  ) as Record<GameTag, number>;
  const shown = category === "all" ? playable : playable.filter((g) => g.tags?.includes(category));

  return (
    <section aria-labelledby="all-games">
      <h2 id="all-games" className="text-2xl">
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

      <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((game) => (
          <GameEntry key={game.slug} game={game} />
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
      onClick={onClick}
      aria-pressed={active}
      className={`border-b-2 py-3 transition-colors ${
        active ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
      }`}
    >
      {children}
      <span className="ml-1 tabular-nums opacity-60">{n}</span>
    </button>
  );
}

function GameEntry({ game }: { game: GameInfo }) {
  const ways = [
    playsSolo(game) ? "Plays solo" : null,
    ...(game.tags?.filter((t) => t !== "solo").map((t) => LABEL[t]) ?? []),
  ].filter(Boolean);
  return (
    <li className="border-b border-line">
      <Link href={`/${game.slug}`} className="group block py-5">
        <h3 className="text-xl decoration-accent decoration-2 underline-offset-4 group-hover:underline">
          {game.name}
        </h3>
        <p className="mt-1 text-muted">{game.tagline}</p>
        <p className="mt-2 text-sm text-muted/80">{ways.join(" · ")}</p>
      </Link>
    </li>
  );
}
