"use client";
/**
 * The side panel: look at a room, report, player or game and act on it without
 * leaving the page. Rooms, reports and games come from the live copy, so the
 * panel keeps up; a player is fetched when opened.
 */
import type { ReportStatus } from "@khelghar/platform/db/schema";
import type { Role } from "@khelghar/platform/permissions";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import {
  fmtDate,
  fmtTime,
  gameLabel,
  plural,
  REPORT_STATUS,
  ROLE_LABEL,
  tableMode,
} from "@/lib/format";
import { MODE_LABEL } from "@/lib/managed-games";
import { closeRoom, unbanPlayer } from "@/lib/player-actions";
import { getJson, useLive } from "@/lib/use-live";
import { ActionForm } from "./action-form";
import { Ago } from "./ago";
import { BanForm, GameAccessForm, HandleReport } from "./forms";
import { useDesk } from "./staff-context";
import { Button } from "./ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "./ui/sheet";
import { Skeleton } from "./ui/skeleton";

export type Panel =
  | { kind: "room"; id: string }
  | { kind: "report"; id: number }
  | { kind: "player"; id: string }
  | { kind: "game"; id: string };

const Context = createContext<(p: Panel | null) => void>(() => {});
/** Opens the side panel on something. */
export const useOpenPanel = () => useContext(Context);

export function SidePanelProvider({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  // Kept while the panel slides out, so it doesn't empty itself first.
  const [shown, setShown] = useState<Panel | null>(null);
  const open = (p: Panel | null) => {
    if (p) setShown(p);
    setPanel(p);
  };
  const path = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: close it when the page changes
  useEffect(() => setPanel(null), [path]);

  return (
    <Context value={open}>
      {children}
      <Sheet open={panel !== null} onOpenChange={(o) => !o && setPanel(null)}>
        <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
          {shown?.kind === "room" && <RoomPanel id={shown.id} />}
          {shown?.kind === "report" && <ReportPanel key={shown.id} id={shown.id} />}
          {shown?.kind === "player" && <PlayerPanel key={shown.id} id={shown.id} />}
          {shown?.kind === "game" && <GamePanel key={shown.id} slug={shown.id} />}
        </SheetContent>
      </Sheet>
    </Context>
  );
}

function Head({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <SheetHeader className="border-b pr-12">
      <SheetTitle className="text-lg">{title}</SheetTitle>
      <SheetDescription>{children}</SheetDescription>
    </SheetHeader>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b p-4 last:border-b-0">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function PlayerLink({ id, name }: { id: string | null; name: string }) {
  const open = useOpenPanel();
  if (!id)
    return (
      <span>
        {name} <span className="text-muted-foreground">(guest)</span>
      </span>
    );
  return (
    <button
      type="button"
      onClick={() => open({ kind: "player", id })}
      className="font-medium underline-offset-4 hover:underline"
    >
      {name}
    </button>
  );
}

function RoomPanel({ id }: { id: string }) {
  const { live } = useLive();
  const { can } = useDesk();
  const room = live.rooms.ok ? live.rooms.rooms.find((r) => r.roomId === id) : undefined;
  if (!room)
    return (
      <Head title={`Room ${id}`}>
        {live.rooms.ok ? "This room has closed." : live.rooms.message}
      </Head>
    );
  return (
    <>
      <Head title={gameLabel(room.game)}>
        {tableMode(room.mode)} <span className="font-mono">{room.roomId}</span>, opened{" "}
        <Ago at={room.createdAt} />
        {room.locked ? ", game under way" : ""}
      </Head>
      <Block title="At the table">
        {room.players.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {room.clients
              ? `${room.clients} connected. This game doesn't share names.`
              : "Nobody is connected."}
          </p>
        ) : (
          <ul className="space-y-2 text-sm">
            {room.players.map((p, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: names can repeat across guests
              <li key={`${p.name}-${i}`}>
                <PlayerLink id={p.userId} name={p.name} />
              </li>
            ))}
          </ul>
        )}
      </Block>
      {can({ room: ["close"] }) && (
        <Block title="Close the room">
          <p className="mb-3 text-sm text-muted-foreground">
            Disconnects everyone and ends their game. For a table that is abusive or stuck.
          </p>
          <ActionForm
            action={closeRoom}
            hidden={{ roomId: room.roomId, game: room.game }}
            submit="Close room"
            confirm="Yes, close it"
          />
        </Block>
      )}
    </>
  );
}

function ReportPanel({ id }: { id: number }) {
  const { live } = useLive();
  const { can } = useDesk();
  const open = useOpenPanel();
  const r = live.reports.find((x) => x.id === id);
  if (!r) return <Head title={`Report #${id}`}>This report has been handled.</Head>;
  const mayBan = r.reportedUserId && !r.reportedBanned && can({ user: ["ban"] });
  return (
    <>
      <Head title={`Report #${r.id}`}>
        {gameLabel(r.game)}, {tableMode(r.mode).toLowerCase()}{" "}
        <span className="font-mono">{r.roomCode}</span>, <Ago at={r.createdAt} />
      </Head>
      <Block title="What happened">
        <p className="text-sm">
          {r.reason || <span className="text-muted-foreground">No reason given.</span>}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          About{" "}
          <span className="text-foreground">
            <PlayerLink id={r.reportedUserId} name={r.reportedName} />
          </span>
          {r.reportedBanned && <span className="text-destructive"> (banned)</span>}, reported by{" "}
          <span className="text-foreground">
            <PlayerLink id={r.reporterUserId} name={r.reporterName ?? "A guest"} />
          </span>
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link href={`/reports?report=${r.id}`} onClick={() => open(null)}>
            Open with their history
          </Link>
        </Button>
      </Block>
      {can({ report: ["resolve"] }) && (
        <Block title="Close the report">
          <HandleReport id={r.id} onDone={() => open(null)} />
        </Block>
      )}
      {mayBan && r.reportedUserId && (
        <Block title={`Ban ${r.reportedName}`}>
          <BanForm
            userId={r.reportedUserId}
            name={r.reportedName}
            reportId={r.id}
            onDone={() => open(null)}
          />
        </Block>
      )}
    </>
  );
}

interface PlayerSummary {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
  lastSeen: string | null;
  banned: boolean;
  banReason: string | null;
  banExpires: string | null;
  reportCount: number;
  reports: {
    id: number;
    game: string;
    reason: string;
    status: ReportStatus;
    createdAt: string;
  }[];
  mayAct: boolean;
}

function PlayerPanel({ id }: { id: string }) {
  const open = useOpenPanel();
  const {
    data: p,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["player", id],
    queryFn: ({ signal }) =>
      getJson<PlayerSummary>(`/api/players/${encodeURIComponent(id)}`, signal),
  });
  if (isError && !p)
    return (
      <>
        <Head title="Player">Couldn't load this player. The account may be gone.</Head>
        <div className="p-4">
          <Button variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      </>
    );
  if (!p)
    return (
      <>
        <Head title="Player">Loading…</Head>
        <div className="space-y-3 p-4">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </>
    );
  return (
    <>
      <Head title={p.name}>
        {p.email}, {ROLE_LABEL[p.role]?.toLowerCase()}
      </Head>
      <div className="border-b p-4 text-sm">
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-muted-foreground">Joined</dt>
            <dd>{fmtDate(p.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Last seen</dt>
            <dd>{p.lastSeen ? <Ago at={p.lastSeen} /> : "never"}</dd>
          </div>
        </dl>
        <Button asChild variant="outline" className="mt-4">
          <Link href={`/players/${p.id}`}>Open the full page</Link>
        </Button>
      </div>
      <Block title={`Reports about them (${p.reportCount})`}>
        {p.reports.length === 0 ? (
          <p className="text-sm text-muted-foreground">None linked to this account.</p>
        ) : (
          <ul className="space-y-3 text-sm">
            {p.reports.map((r) => (
              <li key={r.id} className="break-words">
                <Link
                  href={`/reports?report=${r.id}`}
                  onClick={() => open(null)}
                  className="underline-offset-4 hover:underline"
                >
                  {r.reason || "No reason given"}
                </Link>
                <span className="block text-muted-foreground">
                  {gameLabel(r.game)}, {REPORT_STATUS[r.status].toLowerCase()},{" "}
                  <Ago at={r.createdAt} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Block>
      {p.banned ? (
        <Block title="Banned">
          <p className="mb-3 text-sm">
            {p.banReason || "No reason given"}
            <span className="block text-muted-foreground">
              {p.banExpires ? `Ends ${fmtTime(p.banExpires)}` : "Until someone lifts it"}
            </span>
          </p>
          {p.mayAct && (
            <ActionForm action={unbanPlayer} hidden={{ userId: p.id }} submit="Lift ban" />
          )}
        </Block>
      ) : (
        p.mayAct && (
          <Block title="Ban">
            <BanForm userId={p.id} name={p.name} />
          </Block>
        )
      )}
    </>
  );
}

function GamePanel({ slug }: { slug: string }) {
  const { live } = useLive();
  const { can, siteUrl } = useDesk();
  const g = live.games.find((x) => x.slug === slug);
  if (!g) return <Head title="Game">No such game.</Head>;
  const rooms = live.rooms.ok ? live.rooms.rooms.filter((r) => r.game === slug).length : null;
  return (
    <>
      <Head title={g.name}>
        {MODE_LABEL[g.mode]}
        {rooms !== null && `, ${plural(rooms, "live room")}`}
      </Head>
      <div className="flex flex-wrap gap-2 border-b p-4">
        <Button asChild variant="outline">
          <Link href={`/games/${slug}`}>Open the full page</Link>
        </Button>
        <Button asChild variant="ghost">
          <a href={`${siteUrl}/${slug}`} target="_blank" rel="noreferrer">
            Play it on the site
          </a>
        </Button>
      </div>
      <Block title="Who can play">
        {can({ game: ["manage"] }) ? (
          // Another admin may change it meanwhile: start the form over from the new setting.
          <GameAccessForm key={`${g.mode}|${g.note}|${g.groupIds}`} {...g} groups={live.groups} />
        ) : (
          <p className="text-sm text-muted-foreground">Only admins change who can play a game.</p>
        )}
      </Block>
    </>
  );
}
