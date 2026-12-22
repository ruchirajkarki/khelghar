import "server-only";
/**
 * Who may play which game. One place decides it; the proxy (game pages), the
 * home page (which games are listed), /api/seat-ticket (online tables) and
 * the admin pages all ask here.
 *
 *   staff (admin, moderator)  every game, always
 *   blocked for this player   hidden
 *   mode "off"                switched off (players see a short note)
 *   mode "groups"             members of the game's groups; hidden for everyone else
 *   mode "on" / no row        everyone, guests included
 *
 * The rules are a handful of small tables, kept in memory for a few seconds
 * and dropped at once when an admin changes them (forgetGameAccess()).
 */
import { eq } from "drizzle-orm";
import { db } from "./db";
import {
  type GameMode,
  gameGroupAccess,
  gamePlayerBlock,
  gameSetting,
  playerGroupMember,
} from "./db/schema";
import { isStaff } from "./permissions";

export type Access =
  { ok: true } | { ok: false; why: "hidden" } | { ok: false; why: "off"; note: string | null };

interface Rules {
  /** Only games that aren't "on". */
  games: Map<string, { mode: GameMode; note: string | null; groups: Set<number> }>;
}

const TTL_MS = 5_000;

/**
 * Next bundles the proxy, route handlers and server actions separately, each
 * with its own copy of this module, so the cache lives on globalThis: one per
 * process, and forgetGameAccess() reaches all of them. performance.now(), not
 * Date.now(): it is only a timer, and prerendering refuses the clock.
 */
const store = globalThis as unknown as {
  __khelgharGameAccess?: { at: number; rules: Promise<Rules> } | null;
};

async function readRules(): Promise<Rules> {
  const [settings, grants] = await Promise.all([
    db.select().from(gameSetting),
    db.select().from(gameGroupAccess),
  ]);
  const games: Rules["games"] = new Map();
  for (const s of settings) {
    if (s.mode !== "on") games.set(s.slug, { mode: s.mode, note: s.note, groups: new Set() });
  }
  for (const g of grants) games.get(g.slug)?.groups.add(g.groupId);
  return { games };
}

function rules(): Promise<Rules> {
  const cached = store.__khelgharGameAccess;
  if (cached && performance.now() - cached.at <= TTL_MS) return cached.rules;
  const p = readRules();
  store.__khelgharGameAccess = { at: performance.now(), rules: p };
  p.catch(() => {
    if (store.__khelgharGameAccess?.rules === p) store.__khelgharGameAccess = null;
  });
  return p;
}

/** Call after changing modes or group grants, so the next request reads them fresh. */
export function forgetGameAccess() {
  store.__khelgharGameAccess = null;
}

/** Modes of the games that aren't open to everyone (for the game server). */
export async function restrictedModes(): Promise<Record<string, GameMode>> {
  const { games } = await rules();
  return Object.fromEntries([...games].map(([slug, g]) => [slug, g.mode]));
}

export interface Viewer {
  id: string;
  role?: string | null;
}

/** Everything one viewer may or may not play. Two small queries for a signed-in player. */
export async function accessFor(viewer: Viewer | null) {
  const r = await rules();
  if (viewer && isStaff(viewer.role)) {
    return { staff: true, check: (_slug: string): Access => ({ ok: true }) };
  }
  let groups = new Set<number>();
  let blocked = new Set<string>();
  if (viewer) {
    const [g, b] = await Promise.all([
      db
        .select({ id: playerGroupMember.groupId })
        .from(playerGroupMember)
        .where(eq(playerGroupMember.userId, viewer.id)),
      db
        .select({ slug: gamePlayerBlock.slug })
        .from(gamePlayerBlock)
        .where(eq(gamePlayerBlock.userId, viewer.id)),
    ]);
    groups = new Set(g.map((x) => x.id));
    blocked = new Set(b.map((x) => x.slug));
  }
  const check = (slug: string): Access => {
    if (blocked.has(slug)) return { ok: false, why: "hidden" };
    const game = r.games.get(slug);
    if (!game) return { ok: true };
    if (game.mode === "off") return { ok: false, why: "off", note: game.note };
    for (const id of game.groups) if (groups.has(id)) return { ok: true };
    return { ok: false, why: "hidden" };
  };
  return { staff: false, check };
}

/** For staff lists: how each restricted game is set, so they can see what players don't. */
export async function gameModes(): Promise<Map<string, GameMode>> {
  const { games } = await rules();
  return new Map([...games].map(([slug, g]) => [slug, g.mode]));
}
