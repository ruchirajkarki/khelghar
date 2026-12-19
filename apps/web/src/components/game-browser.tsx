"use client";

import Link from "next/link";
import { useState } from "react";
import { CATEGORIES, playsSolo, type GameInfo, type GameTag } from "@/lib/games";

const LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<GameTag, string>;

/** Game cards with category chips to filter them. */
export function GameBrowser({ games }: { games: GameInfo[] }) {
  const [category, setCategory] = useState<GameTag | "all">("all");
  const playable = games.filter((g) => g.status === "playable");
  const counts = Object.fromEntries(
    CATEGORIES.map((c) => [c.id, playable.filter((g) => g.tags?.includes(c.id)).length]),
  ) as Record<GameTag, number>;
  const shown =
    category === "all" ? games : playable.filter((g) => g.tags?.includes(category));

  return (
    <>
      <nav aria-label="Game categories" className="mb-6 flex flex-wrap gap-2">
        <Chip active={category === "all"} onClick={() => setCategory("all")}>
          All games <Count n={playable.length} />
        </Chip>
        {CATEGORIES.filter((c) => counts[c.id] > 0).map((c) => (
          <Chip key={c.id} active={category === c.id} onClick={() => setCategory(c.id)}>
            {c.label} <Count n={counts[c.id]} />
          </Chip>
        ))}
      </nav>

      <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((game) => (
          <GameCard key={game.slug} game={game} />
        ))}
      </section>
    </>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition ${
        active ? "bg-accent text-accent-fg ring-accent" : "bg-surface ring-line hover:brightness-110"
      }`}
    >
      {children}
    </button>
  );
}

function Count({ n }: { n: number }) {
  return <span className="ml-1 font-normal opacity-70">{n}</span>;
}

function GameCard({ game }: { game: GameInfo }) {
  const playable = game.status === "playable";
  const card = (
    <div
      className={`flex h-full flex-col rounded-2xl p-6 ring-1 transition ${
        playable ? "bg-surface ring-accent/40 hover:ring-accent" : "bg-surface ring-line"
      }`}
    >
      <div className="flex items-start justify-between">
        <span className="text-5xl">{game.emoji}</span>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            playable ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted"
          }`}
        >
          {playable ? "Play now" : "Coming soon"}
        </span>
      </div>
      <h2 className="mt-4 text-xl font-semibold">{game.name}</h2>
      <p className="mt-1 text-sm text-muted">{game.tagline}</p>
      <p className="mt-4 text-xs text-muted">{game.players}</p>
      {playable && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {playsSolo(game) && (
            <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent">
              Plays solo
            </span>
          )}
          {game.tags
            ?.filter((t) => t !== "solo")
            .map((t) => (
              <span key={t} className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted ring-1 ring-line">
                {LABEL[t]}
              </span>
            ))}
        </div>
      )}
    </div>
  );
  return playable ? <Link href={`/${game.slug}`}>{card}</Link> : card;
}
