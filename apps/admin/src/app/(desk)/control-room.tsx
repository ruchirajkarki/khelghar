"use client";
/** The live part of the home screen: figures, tables being played, what needs a decision. */
import Link from "next/link";
import type { ReactNode } from "react";
import { Ago } from "@/components/ago";
import { Empty, Section } from "@/components/bits";
import { useOpenPanel } from "@/components/side-panel";
import { gameLabel, plural, tableMode } from "@/lib/format";
import { MODE_LABEL } from "@/lib/managed-games";
import { useLive } from "@/lib/use-live";

const ROOMS_SHOWN = 8;
const REPORTS_SHOWN = 5;

export function ControlRoom({
  players,
  newPlayers,
  activePlayers,
  banned,
  staffCount,
}: {
  players: number;
  newPlayers: number;
  activePlayers: number;
  banned: number;
  staffCount: number;
}) {
  const { live } = useLive();
  const open = useOpenPanel();
  const rooms = live.rooms.ok
    ? [...live.rooms.rooms].sort((a, b) => b.clients - a.clients || a.game.localeCompare(b.game))
    : [];
  const online = rooms.reduce((n, r) => n + r.clients, 0);
  const restricted = live.games.filter((g) => g.mode !== "on");
  const groupName = new Map(live.groups.map((g) => [g.id, g.name]));

  const figures = [
    {
      label: "Playing online now",
      value: live.rooms.ok ? online : "—",
      note: live.rooms.ok ? `in ${plural(rooms.length, "room")}` : "game server not linked",
      href: "/rooms",
    },
    {
      label: "Open reports",
      value: live.openReports,
      note: live.openReports ? "waiting for a decision" : "all looked at",
      href: "/reports",
    },
    { label: "Active this week", value: activePlayers, note: "signed-in players" },
    { label: "Players", value: players, note: `${newPlayers} new this week`, href: "/players" },
    { label: "Banned", value: banned, note: "accounts", href: "/players?show=banned" },
    {
      label: "Staff",
      value: staffCount,
      note: "admins and moderators",
      href: "/players?show=staff",
    },
  ];

  return (
    <>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 xl:grid-cols-6">
        {figures.map((f) => (
          <div key={f.label} className="flex flex-col border-l pl-3">
            <dt className="text-sm text-muted-foreground">{f.label}</dt>
            <dd className="text-3xl font-semibold tabular-nums">
              {f.href ? (
                <Link href={f.href} className="hover:text-primary">
                  {f.value}
                </Link>
              ) : (
                f.value
              )}
            </dd>
            <dd className="text-xs text-muted-foreground">{f.note}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <Section
          title="Being played now"
          aside={<More href="/rooms" show={rooms.length > ROOMS_SHOWN} n={rooms.length} />}
        >
          {!live.rooms.ok ? (
            <Empty>{live.rooms.message}</Empty>
          ) : rooms.length === 0 ? (
            <Empty>Nobody is at an online table. Rooms show up here as they open.</Empty>
          ) : (
            <ul>
              {rooms.slice(0, ROOMS_SHOWN).map((r) => (
                <Row key={r.roomId} onClick={() => open({ kind: "room", id: r.roomId })}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">
                      {gameLabel(r.game)}{" "}
                      <span className="font-mono text-xs font-normal text-muted-foreground">
                        {r.roomId}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                      {plural(r.clients, "person", "people")}
                    </span>
                  </span>
                  <span className="flex justify-between gap-3 text-sm text-muted-foreground">
                    <span className="truncate">
                      {r.players.map((p) => p.name).join(", ") || tableMode(r.mode)}
                    </span>
                    <Ago at={r.createdAt} className="shrink-0" />
                  </span>
                </Row>
              ))}
            </ul>
          )}
        </Section>

        <div className="space-y-10">
          <Section
            title="Waiting for a decision"
            aside={
              <More href="/reports" show={live.openReports > REPORTS_SHOWN} n={live.openReports} />
            }
          >
            {live.reports.length === 0 ? (
              <Empty>No open reports.</Empty>
            ) : (
              <ul>
                {live.reports.slice(0, REPORTS_SHOWN).map((r) => (
                  <Row key={r.id} onClick={() => open({ kind: "report", id: r.id })}>
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate font-medium">{r.reportedName}</span>
                      <Ago at={r.createdAt} className="shrink-0 text-sm text-muted-foreground" />
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {gameLabel(r.game)}: {r.reason || "no reason given"}
                    </span>
                  </Row>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Games not open to everyone">
            {restricted.length === 0 ? (
              <Empty>All {live.games.length} games are open to everyone.</Empty>
            ) : (
              <ul>
                {restricted.map((g) => (
                  <Row key={g.slug} onClick={() => open({ kind: "game", id: g.slug })}>
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="font-medium">{g.name}</span>
                      <span
                        className={`shrink-0 text-sm ${g.mode === "off" ? "text-destructive" : "text-muted-foreground"}`}
                      >
                        {MODE_LABEL[g.mode]}
                      </span>
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {g.mode === "groups"
                        ? g.groupIds.map((id) => groupName.get(id)).join(", ") ||
                          "No group left, so staff only"
                        : (g.note ?? "No note for players")}
                    </span>
                  </Row>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}

function Row({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <li className="border-b">
      <button
        type="button"
        onClick={onClick}
        className="block w-full rounded-sm px-2 py-2.5 text-left hover:bg-accent"
      >
        {children}
      </button>
    </li>
  );
}

function More({ href, show, n }: { href: string; show: boolean; n: number }) {
  if (!show) return null;
  return (
    <Link href={href} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
      All {n}
    </Link>
  );
}
