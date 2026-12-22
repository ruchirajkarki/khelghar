"use client";
import { useEffect, useState } from "react";
import { ago, fmtTime } from "@/lib/format";

/** "4 min ago" that keeps counting, with the exact Kathmandu time on hover. */
export function Ago({
  at,
  className,
}: {
  at: Date | string | null | undefined;
  className?: string;
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <time
      dateTime={at ? new Date(at).toISOString() : undefined}
      title={fmtTime(at)}
      className={className}
      suppressHydrationWarning
    >
      {ago(at)}
    </time>
  );
}
