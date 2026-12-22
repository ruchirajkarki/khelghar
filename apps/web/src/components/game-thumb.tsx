import { type GameInfo, gameThumb } from "@khelghar/platform/games";

/**
 * A game's picture on a small tile with a ledge along the bottom, the same
 * shelf the home page hero stands its pieces on. Tile and ledge come from the
 * theme, so the transparent picture works on every theme. Decorative: the
 * game's name always sits next to it.
 */
export function GameThumb({
  game,
  size = "md",
  className = "",
}: {
  game: Pick<GameInfo, "slug">;
  size?: "sm" | "md";
  className?: string;
}) {
  const box = size === "sm" ? "h-12 w-16" : "h-[84px] w-28";
  return (
    <span
      className={`relative block shrink-0 overflow-hidden rounded-md bg-surface-2 ring-1 ring-line ring-inset transition-colors group-hover:bg-surface ${box} ${className}`}
    >
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-1.5 bg-line" />
      {/* biome-ignore lint/performance/noImgElement: tiny static webp, no resizing needed */}
      <img
        src={gameThumb(game)}
        alt=""
        width={320}
        height={240}
        loading="lazy"
        decoding="async"
        className="relative h-full w-full object-contain"
      />
    </span>
  );
}
