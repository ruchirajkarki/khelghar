import "server-only";
/**
 * Who is asking. Every page and server action starts with requireStaff(), and
 * every API route with staffApi(). Better Auth checks the same roles again on
 * its own admin endpoints, so a missed check here still can't change a role.
 */
import { db } from "@khelghar/platform/db";
import { adminAudit } from "@khelghar/platform/db/schema";
import { can, isStaff, type Permission, type Role, roleOf } from "@khelghar/platform/permissions";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "./auth";

export interface Staff {
  id: string;
  name: string;
  email: string;
  role: Role;
}

type Session = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;

const toStaff = ({ user }: Session): Staff => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: roleOf(user.role),
});

/** The signed-in admin or moderator. Sends everyone else away. */
export async function requireStaff(permission?: Permission): Promise<Staff> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  // Their role was taken away while they were signed in.
  if (!isStaff(session.user.role)) redirect("/no-access");
  const staff = toStaff(session);
  if (permission && !can(staff.role, permission)) notFound();
  return staff;
}

/** For API routes: runs the handler for staff who may, and answers 401 or 403 otherwise. */
export async function staffApi(
  permission: Permission,
  handler: (staff: Staff) => Promise<unknown>,
): Promise<Response> {
  const noStore = { "cache-control": "no-store" };
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Signed out" }, { status: 401, headers: noStore });
  const staff = toStaff(session);
  if (!isStaff(staff.role) || !can(staff.role, permission)) {
    return Response.json({ error: "Not allowed" }, { status: 403, headers: noStore });
  }
  const body = await handler(staff);
  if (body == null) return Response.json({ error: "Not found" }, { status: 404, headers: noStore });
  return Response.json(body, { headers: noStore });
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
