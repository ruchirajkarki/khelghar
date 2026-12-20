import Link from "next/link";
import type { ReactNode } from "react";
import { GameStage } from "./game-stage";

const WIDTHS = {
  xl: "max-w-xl",
  "3xl": "max-w-3xl",
  "5xl": "max-w-5xl",
  "6xl": "max-w-6xl",
} as const;

/**
 * The frame every game page uses: back link, title, one line about the game,
 * a full-screen button, and the game itself on a stage that can fill the
 * screen. New games use this instead of writing their own header (AGENTS.md).
 */
export function GamePage({
  title,
  native,
  blurb,
  width = "6xl",
  landscape = false,
  after,
  children,
}: {
  title: string;
  /** The name in Devanagari, shown beside the title (e.g. "अक्षर"). */
  native?: string;
  blurb: ReactNode;
  width?: keyof typeof WIDTHS;
  /** Ask phones to turn sideways in full screen. Only for games that can't be played upright. */
  landscape?: boolean;
  /** A note under the game, like a licence line. */
  after?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className={`mx-auto w-full ${WIDTHS[width]} flex-1 px-2 py-6 sm:px-4 sm:py-8`}>
      <GameStage
        title={title}
        landscape={landscape}
        width={WIDTHS[width]}
        header={
          <div>
            <Link href="/" className="text-sm text-muted hover:text-fg">
              ← All games
            </Link>
            <h1 className="mt-2 text-3xl sm:text-4xl">
              {title}
              {native && (
                <span lang="ne" className="ml-3 align-baseline font-sans text-xl text-muted">
                  {native}
                </span>
              )}
            </h1>
            <p className="mt-2 max-w-[68ch] text-muted">{blurb}</p>
          </div>
        }
      >
        {children}
      </GameStage>
      {after}
    </main>
  );
}
