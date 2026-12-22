"use server";
// Server actions for game access: each game's mode, player groups, which
// groups unlock which games, and per-player blocks. Every change is logged and
// announced, so the site and the game server drop their cached rules.
import { db } from "@khelghar/platform/db";
import {
  GAME_MODES,
  type GameMode,
  gameGroupAccess,
  gamePlayerBlock,
  gameSetting,
  playerGroup,
  playerGroupMember,
  user,
} from "@khelghar/platform/db/schema";
import { announceAccessChange } from "@khelghar/platform/internal";
import { canActOn } from "@khelghar/platform/permissions";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "./action-state";
import { MANAGED_GAMES } from "./managed-games";
import { isPlayer } from "./players";
import { audit, requireStaff } from "./staff";

const field = (form: FormData, name: string, max = 300) =>
  String(form.get(name) ?? "")
    .trim()
    .slice(0, max);
const gameName = (slug: string) => MANAGED_GAMES.find((g) => g.slug === slug)?.name;

async function rulesChanged() {
  await announceAccessChange();
  revalidatePath("/", "layout");
}

/** A player by email (exact, any case) or account id. */
async function findPlayer(who: string) {
  if (!who) return null;
  const [row] = await db
    .select({ id: user.id, name: user.name, role: user.role })
    .from(user)
    .where(isPlayer(who))
    .limit(1);
  return row ?? null;
}

export async function setGameAccess(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ game: ["manage"] });
  const slug = field(form, "slug", 40);
  const name = gameName(slug);
  if (!name) return { ok: false, message: "No such game." };
  const mode = field(form, "mode", 10) as GameMode;
  if (!GAME_MODES.includes(mode)) return { ok: false, message: "Pick who can play." };
  const note = field(form, "note") || null;
  const groupIds = form
    .getAll("groups")
    .map((g) => Number(g))
    .filter((n) => Number.isInteger(n) && n > 0);
  // Only groups that still exist: one may have been deleted while the form was open.
  const groups = groupIds.length
    ? await db
        .select({ id: playerGroup.id, name: playerGroup.name })
        .from(playerGroup)
        .where(inArray(playerGroup.id, groupIds))
    : [];
  if (mode === "groups" && groups.length === 0) {
    return { ok: false, message: "Pick at least one group, or nobody but staff can play it." };
  }

  await db.transaction(async (tx) => {
    await tx
      .insert(gameSetting)
      .values({ slug, mode, note, updatedBy: staff.id, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: gameSetting.slug,
        set: { mode, note, updatedBy: staff.id, updatedAt: new Date() },
      });
    await tx.delete(gameGroupAccess).where(eq(gameGroupAccess.slug, slug));
    if (groups.length) {
      await tx.insert(gameGroupAccess).values(groups.map((g) => ({ slug, groupId: g.id })));
    }
  });
  const label = {
    on: "everyone",
    groups: `only ${groups.map((g) => g.name).join(", ")}`,
    off: "switched off",
  }[mode];
  await audit(
    staff.id,
    "game.mode",
    null,
    `${slug}: ${label}${mode === "off" && note ? ` (${note})` : ""}`,
  );
  await rulesChanged();
  return {
    ok: true,
    message:
      mode === "on"
        ? `${name} is open to everyone.`
        : mode === "off"
          ? `${name} is switched off. Only staff can open it.`
          : `${name} is open to the chosen groups and staff only.`,
  };
}

export async function createGroup(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ group: ["manage"] });
  const name = field(form, "name", 60);
  const description = field(form, "description", 200);
  if (!name) return { ok: false, message: "Give the group a name." };
  const [row] = await db
    .insert(playerGroup)
    .values({ name, description })
    .onConflictDoNothing()
    .returning({ id: playerGroup.id });
  if (!row) return { ok: false, message: `There is already a group called "${name}".` };
  await audit(staff.id, "group.create", null, name);
  revalidatePath("/", "layout");
  return { ok: true, message: `Made the group ${name}.`, goto: `/groups/${row.id}` };
}

export async function deleteGroup(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ group: ["manage"] });
  const id = Number(field(form, "groupId", 12));
  const [row] = await db
    .delete(playerGroup)
    .where(eq(playerGroup.id, id))
    .returning({ name: playerGroup.name });
  if (!row) return { ok: false, message: "No such group." };
  await audit(staff.id, "group.delete", null, row.name);
  await rulesChanged();
  return { ok: true, message: `Deleted the group ${row.name}.`, goto: "/groups" };
}

export async function addToGroup(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ group: ["manage"] });
  const groupId = Number(field(form, "groupId", 12));
  const [group] = await db.select().from(playerGroup).where(eq(playerGroup.id, groupId));
  if (!group) return { ok: false, message: "No such group." };
  const who = field(form, "who", 200);
  const p = await findPlayer(who);
  if (!p) return { ok: false, message: `No account with the email or id "${who}".` };
  const [added] = await db
    .insert(playerGroupMember)
    .values({ groupId, userId: p.id })
    .onConflictDoNothing()
    .returning({ userId: playerGroupMember.userId });
  if (!added) return { ok: true, message: `${p.name} is already in ${group.name}.` };
  await audit(staff.id, "group.add", p.id, group.name);
  await rulesChanged();
  return { ok: true, message: `Added ${p.name} to ${group.name}.` };
}

export async function removeFromGroup(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ group: ["manage"] });
  const groupId = Number(field(form, "groupId", 12));
  const userId = field(form, "userId", 64);
  const [row] = await db
    .delete(playerGroupMember)
    .where(and(eq(playerGroupMember.groupId, groupId), eq(playerGroupMember.userId, userId)))
    .returning({ userId: playerGroupMember.userId });
  if (!row) return { ok: false, message: "They weren't in that group." };
  const [group] = await db
    .select({ name: playerGroup.name })
    .from(playerGroup)
    .where(eq(playerGroup.id, groupId));
  await audit(staff.id, "group.remove", userId, group?.name ?? `#${groupId}`);
  await rulesChanged();
  return { ok: true, message: "Removed." };
}

export async function blockGame(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ game: ["block"] });
  const slug = field(form, "slug", 40);
  const name = gameName(slug);
  if (!name) return { ok: false, message: "Pick a game." };
  const who = field(form, "who", 200) || field(form, "userId", 64);
  const p = await findPlayer(who);
  if (!p) return { ok: false, message: `No account with the email or id "${who}".` };
  if (!canActOn(staff, p)) return { ok: false, message: "You can't hide games from this account." };
  const reason = field(form, "reason");
  await db
    .insert(gamePlayerBlock)
    .values({ slug, userId: p.id, reason, createdBy: staff.id })
    .onConflictDoUpdate({
      target: [gamePlayerBlock.slug, gamePlayerBlock.userId],
      set: { reason, createdBy: staff.id, createdAt: new Date() },
    });
  await audit(staff.id, "game.block", p.id, `${slug}${reason ? `: ${reason}` : ""}`);
  await rulesChanged();
  return { ok: true, message: `${name} is hidden from ${p.name}.` };
}

export async function unblockGame(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ game: ["block"] });
  const slug = field(form, "slug", 40);
  const userId = field(form, "userId", 64);
  const [p] = await db
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(eq(user.id, userId));
  if (p && !canActOn(staff, p)) return { ok: false, message: "You can't change this account." };
  const [row] = await db
    .delete(gamePlayerBlock)
    .where(and(eq(gamePlayerBlock.slug, slug), eq(gamePlayerBlock.userId, userId)))
    .returning({ slug: gamePlayerBlock.slug });
  if (!row) return { ok: false, message: "That game wasn't hidden from them." };
  await audit(staff.id, "game.unblock", userId, slug);
  await rulesChanged();
  return { ok: true, message: `${gameName(slug) ?? slug} is back for them.` };
}
