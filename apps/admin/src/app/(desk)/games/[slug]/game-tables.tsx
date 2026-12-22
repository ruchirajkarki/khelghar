"use client";
import { Ago } from "@/components/ago";
import { Empty } from "@/components/bits";
import { useOpenPanel } from "@/components/side-panel";
import { plural, tableMode } from "@/lib/format";
import { useLive } from "@/lib/use-live";

/** The game's open online tables, live. */
export function GameTables({ slug }: { slug: string }) {
  const { live } = useLive();
  const open = useOpenPanel();
  if (!live.rooms.ok) return <Empty>{live.rooms.message}</Empty>;
  const rooms = live.rooms.rooms.filter((r) => r.game === slug);
  if (rooms.length === 0) return <Empty>No online tables right now.</Empty>;
  return (
    <ul className="text-sm">
      {rooms.map((r) => (
        <li key={r.roomId} className="border-b">
          <button
            type="button"
            onClick={() => open({ kind: "room", id: r.roomId })}
            className="block w-full rounded-sm px-2 py-2.5 text-left hover:bg-accent"
          >
            <span className="flex justify-between gap-3">
              <span className="font-medium">
                {tableMode(r.mode)} <span className="font-mono text-xs">{r.roomId}</span>
              </span>
              <span className="text-muted-foreground">{plural(r.clients, "person", "people")}</span>
            </span>
            <span className="flex justify-between gap-3 text-muted-foreground">
              <span className="truncate">{r.players.map((p) => p.name).join(", ")}</span>
              <Ago at={r.createdAt} className="shrink-0" />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
