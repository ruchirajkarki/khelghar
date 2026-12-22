import { accessFor, gameModes } from "@khelghar/platform/game-access";
import { GAMES, type GameInfo } from "@khelghar/platform/games";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { GameBrowser, type StaffMarks } from "@/components/game-browser";
import { GameThumb } from "@/components/game-thumb";
import { lobbyUi } from "@/components/lobby/ui";
import { auth } from "@/lib/auth";

/**
 * Home: a split hero (headline and the one main action beside a shelf of game
 * pieces), today's daily games, then the full game index. Design rules:
 * docs/design.md ("Home page").
 */
export default function Home() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16" />}>
      <HomeFor />
    </Suspense>
  );
}

/**
 * The games this viewer may play: hidden games (beta groups, switched off,
 * blocked for them) are left out. Staff see every game, marked.
 * Rules: lib/game-access.ts.
 */
async function HomeFor() {
  const session = await auth.api.getSession({ headers: await headers() });
  const access = await accessFor(session?.user ?? null);
  const games: GameInfo[] = GAMES.filter((g) => access.check(g.slug).ok);
  const marks: StaffMarks | undefined = access.staff
    ? (Object.fromEntries((await gameModes()).entries()) as StaffMarks)
    : undefined;
  return <HomeView games={games} marks={marks} />;
}

function HomeView({ games, marks }: { games: GameInfo[]; marks?: StaffMarks }) {
  const playable = games.filter((g) => g.status === "playable");
  const daily = playable.filter((g) => g.tags?.includes("daily"));
  const more = playable.length - 3;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16">
      <section className="grid items-center gap-10 pt-10 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-12 lg:pt-20">
        <div>
          <h1 className="max-w-[18ch] text-4xl sm:text-5xl lg:text-[3.5rem]">
            Baghchal, carrom, chungi and {more} more games from Nepal
          </h1>
          <p className="mt-5 max-w-[46ch] text-lg text-muted">
            Play the computer, friends with a room code, or whoever is online. Nothing to install;
            an account only keeps your progress.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <Link href="/baghchal" className={`${lobbyUi.button} h-12 px-6`}>
              Play Baghchal
            </Link>
            <a
              href="#all-games"
              className="font-medium underline decoration-line decoration-2 underline-offset-4 transition-colors hover:decoration-accent"
            >
              See all {playable.length} games
            </a>
          </div>
          <p className="mt-4 max-w-[46ch] text-sm text-muted">
            New here? Baghchal is the classic: four tigers hunt, twenty goats try to box them in.
          </p>
        </div>

        <figure className="relative">
          {/* biome-ignore lint/performance/noImgElement: one static webp, already sized for 2x screens */}
          <img
            src="/art/home-shelf.webp"
            width={1120}
            height={440}
            fetchPriority="high"
            alt="Game pieces on a shelf: a Langur Burja die, a brass Baghchal tiger, a clay pot from Mato, a madal and a diyo, with a red Newari mask hanging above"
            className="relative z-10 -mb-1 block h-auto w-full"
          />
          <div aria-hidden className="h-3 rounded-[3px] bg-surface-2 ring-1 ring-line ring-inset" />
          <div aria-hidden className="mx-2 h-2 rounded-b-[3px] bg-line" />
        </figure>
      </section>

      {daily.length > 0 && (
        <section aria-labelledby="daily" className="mt-16 sm:mt-20">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="daily" className="text-2xl">
              New every day
            </h2>
            <p className="text-sm text-muted">
              The same for everyone, changing with the Kathmandu date
            </p>
          </div>
          <ul className="mt-4 grid grid-cols-1 border-t border-line sm:grid-cols-2 sm:gap-x-8 lg:grid-cols-3">
            {daily.map((g) => (
              <li key={g.slug} className="min-w-0 border-b border-line">
                <Link href={`/${g.slug}`} className="group flex items-center gap-4 py-3">
                  <GameThumb game={g} size="sm" />
                  <span className="min-w-0">
                    <span className="block font-medium decoration-accent decoration-2 underline-offset-4 group-hover:underline">
                      {g.name}
                    </span>
                    <span className="block truncate text-sm text-muted">{g.tagline}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-16 sm:mt-20">
        <GameBrowser games={games} marks={marks} />
      </div>
    </main>
  );
}
