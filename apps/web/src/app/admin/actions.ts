"use server";
// Server actions for the admin area. Each one checks the caller's role,
// calls Better Auth's admin endpoint (which checks the role again), writes
// an audit line and refreshes the pages that show the change.
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { playerReport, user } from "@/db/schema";
import { audit, authHeaders, canActOn, requireStaff } from "@/lib/admin";
import { auth } from "@/lib/auth";
import { closeLiveRoom } from "@/lib/internal";
import { isRole } from "@/lib/permissions";

export type ActionState = { ok: boolean; message: string } | null;

const field = (form: FormData, name: string, max = 300) =>
  String(form.get(name) ?? "")
    .trim()
    .slice(0, max);

/** Ban lengths offered in the form, in days (0 = until lifted). */
const BAN_DAYS = new Set([0, 1, 3, 7, 30, 365]);

async function target(id: string) {
  const [row] = await db
    .select({ id: user.id, name: user.name, role: user.role, banned: user.banned })
    .from(user)
    .where(eq(user.id, id));
  return row ?? null;
}

function refreshPlayer(id: string) {
  revalidatePath(`/admin/players/${id}`);
  revalidatePath("/admin/players");
  revalidatePath("/admin");
}

export async function banPlayer(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff({ user: ["ban"] });
  const t = await target(field(form, "userId", 64));
  if (!t) return { ok: false, message: "No such player." };
  if (!canActOn(staff, t)) return { ok: false, message: "You can't ban this account." };

  const reason = field(form, "reason");
  if (!reason)
    return { ok: false, message: "Write a reason. The player sees it when they try to sign in." };
  const days = Number(field(form, "days", 4));
  if (!BAN_DAYS.has(days)) return { ok: false, message: "Pick how long the ban lasts." };

  await auth.api.banUser({
    headers: await authHeaders(),
    body: {
      userId: t.id,
      banReason: reason,
      ...(days > 0 ? { banExpiresIn: days * 86_400 } : {}),
    },
  });
  const reportId = Number(field(form, "reportId", 12));
  if (reportId > 0) {
    await db
      .update(playerReport)
      .set({
        status: "resolved",
        resolution: `Banned ${days > 0 ? `for ${days} days` : "until lifted"}: ${reason}`,
        resolvedBy: staff.id,
        resolvedAt: new Date(),
      })
      .where(and(eq(playerReport.id, reportId), eq(playerReport.status, "open")));
    revalidatePath("/admin/reports");
  }
  await audit(
    staff.id,
    "user.ban",
    t.id,
    `${days > 0 ? `${days} days` : "until lifted"}: ${reason}`,
  );
  refreshPlayer(t.id);
  // The ban form is replaced by "Lift the ban", so say it on the page, not in the form.
  redirect(`/admin/players/${t.id}?done=banned`);
}

export async function unbanPlayer(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff({ user: ["ban"] });
  const t = await target(field(form, "userId", 64));
  if (!t) return { ok: false, message: "No such player." };
  if (!canActOn(staff, t)) return { ok: false, message: "You can't change this account." };
  await auth.api.unbanUser({ headers: await authHeaders(), body: { userId: t.id } });
  await audit(staff.id, "user.unban", t.id);
  refreshPlayer(t.id);
  redirect(`/admin/players/${t.id}?done=unbanned`);
}

export async function signOutEverywhere(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff({ session: ["revoke"] });
  const t = await target(field(form, "userId", 64));
  if (!t) return { ok: false, message: "No such player." };
  if (!canActOn(staff, t)) return { ok: false, message: "You can't change this account." };
  await auth.api.revokeUserSessions({ headers: await authHeaders(), body: { userId: t.id } });
  await audit(staff.id, "session.revoke-all", t.id);
  refreshPlayer(t.id);
  return { ok: true, message: `${t.name} is signed out on every device.` };
}

export async function setPlayerRole(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff({ user: ["set-role"] });
  const t = await target(field(form, "userId", 64));
  if (!t) return { ok: false, message: "No such player." };
  if (t.id === staff.id)
    return { ok: false, message: "Ask another admin to change your own role." };
  const role = field(form, "role", 20);
  if (!isRole(role)) return { ok: false, message: "Pick a role." };
  if ((t.role ?? "user") === role) return { ok: true, message: "No change." };
  await auth.api.setRole({ headers: await authHeaders(), body: { userId: t.id, role } });
  await audit(staff.id, "user.set-role", t.id, `${t.role ?? "user"} -> ${role}`);
  refreshPlayer(t.id);
  return {
    ok: true,
    message: `${t.name} is now ${role === "user" ? "a player" : `a${role === "admin" ? "n" : ""} ${role}`}.`,
  };
}

export async function closeReport(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff({ report: ["resolve"] });
  const id = Number(field(form, "reportId", 12));
  const status = field(form, "status", 12);
  if (!(id > 0) || (status !== "resolved" && status !== "dismissed")) {
    return { ok: false, message: "Bad request." };
  }
  const note = field(form, "note");
  const [row] = await db
    .update(playerReport)
    .set({ status, resolution: note || null, resolvedBy: staff.id, resolvedAt: new Date() })
    .where(and(eq(playerReport.id, id), eq(playerReport.status, "open")))
    .returning({ reportedUserId: playerReport.reportedUserId });
  if (!row) return { ok: false, message: "Someone already handled this report." };
  await audit(
    staff.id,
    `report.${status === "resolved" ? "resolve" : "dismiss"}`,
    row.reportedUserId,
    `#${id}${note ? `: ${note}` : ""}`,
  );
  revalidatePath("/admin/reports");
  revalidatePath("/admin");
  if (row.reportedUserId) revalidatePath(`/admin/players/${row.reportedUserId}`);
  return { ok: true, message: status === "resolved" ? "Marked as handled." : "Dismissed." };
}

export async function reopenReport(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff({ report: ["resolve"] });
  const id = Number(field(form, "reportId", 12));
  if (!(id > 0)) return { ok: false, message: "Bad request." };
  await db
    .update(playerReport)
    .set({ status: "open", resolution: null, resolvedBy: null, resolvedAt: null })
    .where(eq(playerReport.id, id));
  await audit(staff.id, "report.reopen", null, `#${id}`);
  revalidatePath("/admin/reports");
  revalidatePath("/admin");
  return { ok: true, message: "Reopened." };
}

export async function closeRoom(_prev: ActionState, form: FormData): Promise<ActionState> {
  const staff = await requireStaff({ room: ["close"] });
  const roomId = field(form, "roomId", 40);
  const game = field(form, "game", 40);
  if (!roomId) return { ok: false, message: "Bad request." };
  const ok = await closeLiveRoom(roomId);
  if (!ok)
    return {
      ok: false,
      message: "The game server couldn't close that room. It may have closed already.",
    };
  await audit(staff.id, "room.close", null, `${game} ${roomId}`);
  revalidatePath("/admin/rooms");
  // The room's row disappears, so the notice goes on the page.
  redirect(`/admin/rooms?closed=${encodeURIComponent(roomId)}&game=${encodeURIComponent(game)}`);
}
