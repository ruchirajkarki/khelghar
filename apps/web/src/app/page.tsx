import Link from "next/link";
import { BaghchalBoardArt } from "@/components/baghchal-board-art";
import { GameBrowser } from "@/components/game-browser";
import { GAMES } from "@/lib/games";

export default function Home() {
  const playable = GAMES.filter((g) => g.status === "playable");
  const daily = playable.filter((g) => g.tags?.includes("daily"));
  const more = playable.length - 3;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-10 pb-16 sm:pt-14">
      <section className="grid gap-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-16">
        <div>
          <h1 className="max-w-[17ch] text-4xl sm:text-6xl">
            Baghchal, carrom, chungi and {more} more Nepali games.
          </h1>
          <p className="mt-5 max-w-[52ch] text-lg text-muted">
            Play the computer, friends with a room code, or whoever is online. Nothing to install.
            An account only keeps your progress.
          </p>

          <Link
            href="/baghchal"
            className="group mt-10 flex max-w-xl items-center gap-6 border-y border-line py-5"
          >
            <BaghchalBoardArt className="h-24 w-24 shrink-0 sm:h-28 sm:w-28" />
            <span>
              <span className="block text-sm text-muted">New here? Start with the classic</span>
              <span className="mt-1 block font-heading text-2xl decoration-accent decoration-2 underline-offset-4 group-hover:underline">
                Baghchal
              </span>
              <span className="mt-1 block text-muted">
                Four tigers hunt, twenty goats try to box them in. Against the computer or a friend.
              </span>
            </span>
          </Link>
        </div>

        {daily.length > 0 && (
          <aside aria-labelledby="daily" className="lg:pt-3">
            <h2 id="daily" className="text-2xl">
              New every day
            </h2>
            <ol className="mt-4 border-t border-line">
              {daily.map((g) => (
                <li key={g.slug} className="border-b border-line">
                  <Link
                    href={`/${g.slug}`}
                    className="flex items-baseline justify-between gap-4 py-3 hover:text-accent"
                  >
                    <span className="font-medium">{g.name}</span>
                    <span aria-hidden className="text-muted">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </section>

      <div className="mt-16">
        <GameBrowser games={GAMES} />
      </div>
    </main>
  );
}
