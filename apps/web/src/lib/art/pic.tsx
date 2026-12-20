"use client";
/**
 * A picture from a game's atlas as an inline element, sized to fit a box of
 * `size` px. Renders nothing until the atlas has loaded or when the frame is
 * missing, so it can sit beside text that stands on its own.
 */
import { useArtFrame } from "./dom";

export function ArtPic({
  game,
  name,
  size,
  className,
  label,
}: {
  game: string;
  name: string;
  size: number;
  className?: string;
  label?: string;
}) {
  const style = useArtFrame(game, name, size);
  if (!style) return null;
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`inline-block shrink-0 ${className ?? ""}`}
      style={style}
    />
  );
}
