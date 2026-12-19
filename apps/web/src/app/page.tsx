import { GameBrowser } from "@/components/game-browser";
import { GAMES } from "@/lib/games";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12">
      <section className="mb-8">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Pick a game and play.
        </h1>
        <p className="mt-3 max-w-xl text-muted">
          Quick mini games that run right in your browser. Play alone against
          bots or with friends, and sign up to keep your progress.
        </p>
      </section>
      <GameBrowser games={GAMES} />
    </main>
  );
}
