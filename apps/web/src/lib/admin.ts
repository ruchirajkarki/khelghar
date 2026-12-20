import "server-only";
/**
 * Server helpers for the admin area (/admin). Every page and action starts
 * with requireStaff(); Better Auth checks the same roles again on its own
 * admin endpoints, so a missed check here still can't change a role.
 */
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { adminAudit } from "@/db/schema";
import { auth } from "./auth";
import { can, isStaff, type Permission, type Role, roleOf } from "./permissions";

export interface Staff {
  id: string;
  name: string;
  email: string;
  role: Role;
}

/** The signed-in admin or moderator. Guests go to sign in; players get a 404. */
export async function requireStaff(permission?: Permission): Promise<Staff> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const role = roleOf(session.user.role);
  if (!isStaff(role)) notFound();
  if (permission && !can(role, permission)) notFound();
  return { id: session.user.id, name: session.user.name, email: session.user.email, role };
}

/**
 * May this staff member act on this player? Nobody acts on themselves, and
 * only admins act on other staff (moderators can't ban an admin or each other).
 */
export function canActOn(staff: Staff, target: { id: string; role?: string | null }): boolean {
  if (staff.id === target.id) return false;
  if (isStaff(target.role)) return staff.role === "admin";
  return true;
}

export async function audit(
  actorId: string,
  action: string,
  targetUserId: string | null,
  detail = "",
) {
  await db
    .insert(adminAudit)
    .values({ actorId, action, targetUserId, detail: detail.slice(0, 500) });
}

export async function authHeaders() {
  return await headers();
}
