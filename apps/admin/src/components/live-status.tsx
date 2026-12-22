"use client";
import { useLive } from "@/lib/use-live";

/** Says so when the numbers on screen are no longer fresh; quiet otherwise. */
export function LiveStatus() {
  const { live, stale } = useLive();
  const problem = stale
    ? "Not updating: can't reach the server"
    : live.rooms.ok
      ? null
      : "Game server not linked";
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <span
        aria-hidden
        className={`size-2 shrink-0 rounded-full ${problem ? "bg-destructive" : "bg-primary"}`}
      />
      <span className={problem ? "text-destructive max-sm:text-xs" : "max-sm:sr-only"}>
        {problem ?? "Live"}
      </span>
    </p>
  );
}
