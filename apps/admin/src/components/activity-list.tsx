import Link from "next/link";
import type { ActivityRow } from "@/lib/activity";
import { actionLabel } from "@/lib/format";
import { Ago } from "./ago";
import { Empty } from "./bits";

export function ActivityList({
  rows,
  hideTarget = false,
}: {
  rows: ActivityRow[];
  /** On a player's own page the target is always that player. */
  hideTarget?: boolean;
}) {
  if (rows.length === 0) return <Empty>Nothing yet.</Empty>;
  return (
    <ul className="text-sm">
      {rows.map((r) => (
        <li key={r.id} className="border-b py-2.5 sm:flex sm:items-baseline sm:gap-4">
          <span className="min-w-0 flex-1">
            <span className="font-medium">{actionLabel(r.action)}</span>
            {!hideTarget && r.targetId && (
              <>
                {": "}
                <Link
                  href={`/players/${r.targetId}`}
                  className="underline-offset-4 hover:underline"
                >
                  {r.targetName}
                </Link>
              </>
            )}
            {r.detail && <span className="block text-muted-foreground">{r.detail}</span>}
          </span>
          <span className="text-muted-foreground">
            {r.actorName ?? "a deleted account"}, <Ago at={r.createdAt} />
          </span>
        </li>
      ))}
    </ul>
  );
}
