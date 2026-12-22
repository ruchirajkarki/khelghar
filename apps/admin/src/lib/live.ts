import "server-only";
import { db } from "@khelghar/platform/db";
import {
  type GameMode,
  gameGroupAccess,
  gameSetting,
  playerGroup,
  playerReport,
  user,
} from "@khelghar/platform/db/schema";
import { type LiveRoomsResult, listLiveRooms } from "@khelghar/platform/internal";
import { asc, count, eq } from "drizzle-orm";
import { MANAGED_GAMES } from "./managed-games";

export interface OpenReport {
  id: number;
  game: string;
  roomCode: string;
  mode: string;
  reason: string;
  createdAt: string;
  reportedName: string;
  reportedUserId: string | null;
  reportedBanned: boolean;
  reporterName: string | null;
  reporterUserId: string | null;
}

export interface GameState {
  slug: string;
  name: string;
  mode: GameMode;
  note: string | null;
  groupIds: number[];
}

/** Everything that changes while you watch: polled by every page (lib/use-live.ts). */
export interface Live {
  at: string;
  rooms: LiveRoomsResult;
  openReports: number;
  /** The oldest open reports. */
  reports: OpenReport[];
  games: GameState[];
  groups: { id: number; name: string }[];
}

export async function readLive(): Promise<Live> {
  const [rooms, [open], reports, settings, grants, groups] = await Promise.all([
    listLiveRooms(),
    db.select({ n: count() }).from(playerReport).where(eq(playerReport.status, "open")),
    db
      .select({ r: playerReport, banned: user.banned })
      .from(playerReport)
      .leftJoin(user, eq(user.id, playerReport.reportedUserId))
      .where(eq(playerReport.status, "open"))
      .orderBy(asc(playerReport.createdAt))
      .limit(20),
    db.select().from(gameSetting),
    db.select().from(gameGroupAccess),
    db
      .select({ id: playerGroup.id, name: playerGroup.name })
      .from(playerGroup)
      .orderBy(asc(playerGroup.name)),
  ]);
  const setting = new Map(settings.map((s) => [s.slug, s]));
  return {
    at: new Date().toISOString(),
    rooms,
    openReports: open?.n ?? 0,
    reports: reports.map(({ r, banned }) => ({
      id: r.id,
      game: r.game,
      roomCode: r.roomCode,
      mode: r.mode,
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
      reportedName: r.reportedName,
      reportedUserId: r.reportedUserId,
      reportedBanned: Boolean(banned),
      reporterName: r.reporterName,
      reporterUserId: r.reporterUserId,
    })),
    games: MANAGED_GAMES.map((g) => ({
      slug: g.slug,
      name: g.name,
      mode: setting.get(g.slug)?.mode ?? "on",
      note: setting.get(g.slug)?.note ?? null,
      groupIds: grants.filter((x) => x.slug === g.slug).map((x) => x.groupId),
    })),
    groups,
  };
}
