"use client";
import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { useOpenPanel } from "@/components/side-panel";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import type { GameState } from "@/lib/live";
import { MODE_LABEL } from "@/lib/managed-games";
import { useLive } from "@/lib/use-live";

export function GamesTable({
  hidden,
  plays,
}: {
  hidden: Record<string, number>;
  /** Plays in the last 30 days. */
  plays: Record<string, number>;
}) {
  const { live } = useLive();
  const open = useOpenPanel();
  const groupName = new Map(live.groups.map((g) => [g.id, g.name]));
  const rooms = new Map<string, number>();
  if (live.rooms.ok)
    for (const r of live.rooms.rooms) rooms.set(r.game, (rooms.get(r.game) ?? 0) + 1);

  const who = (g: GameState) => (
    <span
      className={
        g.mode === "off" ? "text-destructive" : g.mode === "on" ? "text-muted-foreground" : ""
      }
    >
      {MODE_LABEL[g.mode]}
      {g.mode === "groups" && (
        <span className="text-muted-foreground">
          : {g.groupIds.map((id) => groupName.get(id)).join(", ") || "no group left"}
        </span>
      )}
    </span>
  );
  const quick = (g: GameState) => (
    <Button variant="outline" size="sm" onClick={() => open({ kind: "game", id: g.slug })}>
      Change
      <span className="sr-only"> who can play {g.name}</span>
    </Button>
  );

  const columns: ColumnDef<GameState>[] = [
    {
      accessorKey: "name",
      header: "Game",
      cell: ({ row: { original: g } }) => (
        <Link href={`/games/${g.slug}`} className="font-medium underline-offset-4 hover:underline">
          {g.name}
        </Link>
      ),
    },
    { accessorKey: "mode", header: "Who can play", cell: ({ row }) => who(row.original) },
    {
      id: "plays",
      header: "Plays in 30 days",
      accessorFn: (g) => plays[g.slug] ?? 0,
      sortDescFirst: true,
      cell: ({ getValue }) => <span className="tabular-nums">{String(getValue())}</span>,
    },
    {
      id: "rooms",
      header: "Live rooms",
      accessorFn: (g) => rooms.get(g.slug) ?? 0,
      sortDescFirst: true,
      cell: ({ getValue }) => (
        <span className="text-muted-foreground tabular-nums">{String(getValue())}</span>
      ),
    },
    {
      id: "hidden",
      header: "Hidden from",
      accessorFn: (g) => hidden[g.slug] ?? 0,
      sortDescFirst: true,
      cell: ({ row: { original: g } }) => (
        <span className="text-muted-foreground">
          {hidden[g.slug] ? plural(hidden[g.slug]!, "player") : "nobody"}
        </span>
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      cell: ({ row }) => quick(row.original),
    },
  ];
  return (
    <div className="mt-6">
      <DataTable
        data={live.games}
        columns={columns}
        rowId={(g) => g.slug}
        sort={[{ id: "name", desc: false }]}
        filterLabel="Find a game"
        filterText={(g) => `${g.name} ${g.slug} ${MODE_LABEL[g.mode]}`}
        empty="No games."
        card={(g) => (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/games/${g.slug}`} className="font-medium">
                {g.name}
              </Link>
              <div className="text-sm">
                {who(g)}
                <span className="text-muted-foreground">
                  , {plural(plays[g.slug] ?? 0, "play")} in 30 days
                </span>
              </div>
            </div>
            {quick(g)}
          </div>
        )}
      />
    </div>
  );
}
