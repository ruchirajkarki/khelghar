"use client";
import type { LiveRoom } from "@khelghar/platform/internal";
import type { ColumnDef } from "@tanstack/react-table";
import { Ago } from "@/components/ago";
import { Empty } from "@/components/bits";
import { DataTable } from "@/components/data-table";
import { useOpenPanel } from "@/components/side-panel";
import { Button } from "@/components/ui/button";
import { gameLabel, plural, tableMode } from "@/lib/format";
import { useLive } from "@/lib/use-live";

const names = (r: LiveRoom) => r.players.map((p) => p.name).join(", ");

export function RoomsTable() {
  const { live } = useLive();
  const open = useOpenPanel();
  if (!live.rooms.ok) {
    return (
      <div className="mt-6 max-w-2xl">
        <p className="text-destructive">{live.rooms.message}</p>
        {live.rooms.reason === "not-configured" && (
          <Empty>
            Put the same KHELGHAR_INTERNAL_SECRET in the settings of the site, the game server and
            this app, then restart them. The same secret links reports to accounts.
          </Empty>
        )}
      </div>
    );
  }

  const show = (r: LiveRoom) => open({ kind: "room", id: r.roomId });
  const columns: ColumnDef<LiveRoom>[] = [
    {
      id: "game",
      header: "Game",
      accessorFn: (r) => gameLabel(r.game),
      cell: ({ row: { original: r } }) => (
        <button
          type="button"
          onClick={() => show(r)}
          className="font-medium underline-offset-4 hover:underline"
        >
          {gameLabel(r.game)}
        </button>
      ),
    },
    {
      accessorKey: "roomId",
      header: "Code",
      enableSorting: false,
      cell: ({ row: { original: r } }) => <span className="font-mono">{r.roomId}</span>,
    },
    {
      accessorKey: "mode",
      header: "Kind",
      cell: ({ row: { original: r } }) => (
        <>
          {tableMode(r.mode)}
          {r.locked && <span className="text-muted-foreground">, playing</span>}
        </>
      ),
    },
    {
      accessorKey: "clients",
      header: "People",
      cell: ({ row: { original: r } }) => (
        <>
          <span className="tabular-nums">{r.clients}</span>
          {names(r) && <span className="text-muted-foreground"> {names(r)}</span>}
        </>
      ),
    },
    {
      id: "opened",
      header: "Opened",
      accessorFn: (r) => r.createdAt ?? "",
      cell: ({ row: { original: r } }) => (
        <Ago at={r.createdAt} className="text-muted-foreground" />
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      cell: ({ row: { original: r } }) => (
        <Button variant="outline" size="sm" onClick={() => show(r)}>
          Look
        </Button>
      ),
    },
  ];

  return (
    <div className="mt-6">
      <DataTable
        data={live.rooms.rooms}
        columns={columns}
        rowId={(r) => r.roomId}
        sort={[{ id: "clients", desc: true }]}
        filterLabel="Game, code or name"
        filterText={(r) => `${gameLabel(r.game)} ${r.roomId} ${names(r)}`}
        empty="Nobody is at an online table right now."
        card={(r) => (
          <button type="button" onClick={() => show(r)} className="block w-full text-left">
            <span className="flex justify-between gap-3">
              <span className="font-medium">
                {gameLabel(r.game)}{" "}
                <span className="font-mono text-xs text-muted-foreground">{r.roomId}</span>
              </span>
              <span className="text-sm text-muted-foreground">
                {plural(r.clients, "person", "people")}
              </span>
            </span>
            <span className="flex justify-between gap-3 text-sm text-muted-foreground">
              <span className="truncate">{names(r) || tableMode(r.mode)}</span>
              <Ago at={r.createdAt} className="shrink-0" />
            </span>
          </button>
        )}
      />
    </div>
  );
}
