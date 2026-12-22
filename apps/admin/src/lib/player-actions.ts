"use server";
// Server actions on players, reports and rooms. Each one checks the caller's
// role, calls Better Auth's admin endpoint (which checks the role again), writes
// a line to the staff log and refreshes the pages that show the change.
import { db } from "@khelghar/platform/db";
import { playerReport, user } from "@khelghar/platform/db/schema";
import { closeLiveRoom } from "@khelghar/platform/internal";
import { canActOn, isRole } from "@khelghar/platform/permissions";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { type ActionResult, BAN_LENGTHS } from "./action-state";
import { auth } from "./auth";
import { audit, requireStaff } from "./staff";

const field = (form: FormData, name: string, max = 300) =>
  String(form.get(name) ?? "")
    .trim()
    .slice(0, max);

/** Every page shows some of this data, so refresh them all. */
function done(message: string): ActionResult {
  revalidatePath("/", "layout");
  return { ok: true, message };
}

async function target(id: string) {
  const [row] = await db
    .select({ id: user.id, name: user.name, role: user.role, banned: user.banned })
    .from(user)
    .where(eq(user.id, id));
  return row ?? null;
}

export async function banPlayer(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ user: ["ban"] });
  const t = await target(field(form, "userId", 64));
  if (!t) return { ok: false, message: "No such player." };
  if (!canActOn(staff, t)) return { ok: false, message: "You can't ban this account." };

  const reason = field(form, "reason");
  if (!reason)
    return { ok: false, message: "Write a reason. The player sees it when they try to sign in." };
  const days = Number(field(form, "days", 4));
  if (!BAN_LENGTHS.some((b) => b.days === days))
    return { ok: false, message: "Pick how long the ban lasts." };

  await auth.api.banUser({
    headers: await headers(),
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
  }
  await audit(
    staff.id,
    "user.ban",
    t.id,
    `${days > 0 ? `${days} days` : "until lifted"}: ${reason}`,
  );
  return done(`${t.name} is banned and signed out on every device.`);
}

export async function unbanPlayer(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ user: ["ban"] });
  const t = await target(field(form, "userId", 64));
  if (!t) return { ok: false, message: "No such player." };
  if (!canActOn(staff, t)) return { ok: false, message: "You can't change this account." };
  await auth.api.unbanUser({ headers: await headers(), body: { userId: t.id } });
  await audit(staff.id, "user.unban", t.id);
  return done(`The ban is lifted. ${t.name} can sign in again.`);
}

export async function signOutEverywhere(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ session: ["revoke"] });
  const t = await target(field(form, "userId", 64));
  if (!t) return { ok: false, message: "No such player." };
  if (!canActOn(staff, t)) return { ok: false, message: "You can't change this account." };
  await auth.api.revokeUserSessions({ headers: await headers(), body: { userId: t.id } });
  await audit(staff.id, "session.revoke-all", t.id);
  return done(`${t.name} is signed out on every device.`);
}

export async function setPlayerRole(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ user: ["set-role"] });
  const t = await target(field(form, "userId", 64));
  if (!t) return { ok: false, message: "No such player." };
  if (t.id === staff.id)
    return { ok: false, message: "Ask another admin to change your own role." };
  const role = field(form, "role", 20);
  if (!isRole(role)) return { ok: false, message: "Pick a role." };
  if ((t.role ?? "user") === role) return { ok: true, message: "No change." };
  await auth.api.setRole({ headers: await headers(), body: { userId: t.id, role } });
  await audit(staff.id, "user.set-role", t.id, `${t.role ?? "user"} -> ${role}`);
  return done(
    `${t.name} is now ${role === "user" ? "a player" : `a${role === "admin" ? "n" : ""} ${role}`}.`,
  );
}

export async function closeReport(form: FormData): Promise<ActionResult> {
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
  return done(status === "resolved" ? "Marked as handled." : "Dismissed.");
}

export async function reopenReport(form: FormData): Promise<ActionResult> {
  const staff = await requireStaff({ report: ["resolve"] });
  const id = Number(field(form, "reportId", 12));
  if (!(id > 0)) return { ok: false, message: "Bad request." };
  await db
    .update(playerReport)
    .set({ status: "open", resolution: null, resolvedBy: null, resolvedAt: null })
    .where(eq(playerReport.id, id));
  await audit(staff.id, "report.reopen", null, `#${id}`);
  return done("Reopened.");
}

export async function closeRoom(form: FormData): Promise<ActionResult> {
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
  return done(`Closed the ${game} room ${roomId}. Everyone at the table was disconnected.`);
}
