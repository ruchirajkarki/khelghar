// Who may do what in the admin app. Used on the server and in the browser, so
// it must not import server-only code.
//
// Roles:
// - admin: everything, including making other people admin or moderator.
// - moderator: look up players, ban and unban, sign them out, handle reports,
//   close live rooms, hide a game from one player. Cannot change roles, game
//   modes or groups, and cannot act on admins.
// - user: every player (the default).
import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, userAc } from "better-auth/plugins/admin/access";

const statement = {
  ...defaultStatements,
  report: ["list", "resolve"],
  room: ["list", "close"],
  stats: ["view"],
  /** manage: modes and group grants; block: hide one game from one player. */
  game: ["manage", "block"],
  group: ["manage"],
} as const;

export const ac = createAccessControl(statement);

export const roles = {
  admin: ac.newRole({
    ...adminAc.statements,
    report: ["list", "resolve"],
    room: ["list", "close"],
    stats: ["view"],
    game: ["manage", "block"],
    group: ["manage"],
  }),
  moderator: ac.newRole({
    user: ["list", "get", "ban"],
    session: ["list", "revoke"],
    report: ["list", "resolve"],
    room: ["list", "close"],
    stats: ["view"],
    game: ["block"],
  }),
  user: ac.newRole({ ...userAc.statements }),
};

export type Role = keyof typeof roles;
export const STAFF_ROLES: readonly Role[] = ["admin", "moderator"];
export const ROLE_NAMES: readonly Role[] = ["user", "moderator", "admin"];

export function isRole(x: unknown): x is Role {
  return typeof x === "string" && (ROLE_NAMES as readonly string[]).includes(x);
}

/** Better Auth stores several roles as "a,b"; we only ever set one. */
export function roleOf(role: string | null | undefined): Role {
  const first = (role ?? "").split(",")[0]?.trim();
  return isRole(first) ? first : "user";
}

export function isStaff(role: string | null | undefined) {
  return STAFF_ROLES.includes(roleOf(role));
}

type Statement = typeof statement;
export type Permission = { [K in keyof Statement]?: Statement[K][number][] };

/** Same check Better Auth makes, for hiding buttons and guarding our own actions. */
export function can(role: string | null | undefined, permission: Permission): boolean {
  const r = roles[roleOf(role)];
  return r.authorize(permission as never).success;
}

/**
 * May this staff member act on this player? Nobody acts on themselves, and
 * only admins act on other staff (moderators can't ban an admin or each other).
 */
export function canActOn(
  staff: { id: string; role: Role },
  target: { id: string; role?: string | null },
): boolean {
  if (staff.id === target.id) return false;
  if (isStaff(target.role)) return staff.role === "admin";
  return isStaff(staff.role);
}
