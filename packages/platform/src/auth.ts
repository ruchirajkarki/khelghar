import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { db } from "./db";
import * as schema from "./db/schema";
import { ac, isStaff, roleOf, roles } from "./permissions";

export const isGoogleEnabled = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
);

/**
 * ADMIN_EMAILS (comma separated) are always admins: set on sign-up, and
 * restored on every sign-in. This is how the first admin gets in; everyone
 * else is given a role from their player page in the admin app.
 */
const adminEmails = new Set(
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);
export const isAdminEmail = (email: string) => adminEmails.has(email.trim().toLowerCase());

/**
 * Accounts for one app. The site and the admin app share the same accounts
 * and session table, but each has its own cookie, so signing in to one doesn't
 * sign you in to the other.
 *
 * staffOnly (the admin app): nobody can sign up, and an account that isn't
 * staff is refused before it gets a session.
 */
export function createAuth({ staffOnly = false }: { staffOnly?: boolean } = {}) {
  return betterAuth({
    appName: staffOnly ? "Khelghar Admin" : "Khelghar",
    database: drizzleAdapter(db, { provider: "pg", schema }),
    // Its own prefix also keeps the two apart on localhost, where ports share cookies.
    advanced: staffOnly ? { cookiePrefix: "khelghar-admin" } : {},
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      disableSignUp: staffOnly,
    },
    // Google sign-in turns on only when both env vars are set.
    socialProviders: isGoogleEnabled
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            disableSignUp: staffOnly,
          },
        }
      : {},
    hooks: {
      // The admin plugin's endpoints are for our own server actions, which also
      // check who may act on whom and write the staff log. Over HTTP they would
      // skip both, so browsers get a 404. (Server calls carry no request.)
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.request && ctx.path.startsWith("/admin/")) throw new APIError("NOT_FOUND");
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (isAdminEmail(user.email)) return { data: { ...user, role: "admin" } };
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const [u] = await db
              .select({ email: schema.user.email, role: schema.user.role })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId));
            if (!u) return;
            if (isAdminEmail(u.email)) {
              if (roleOf(u.role) !== "admin") {
                await db
                  .update(schema.user)
                  .set({ role: "admin" })
                  .where(eq(schema.user.id, session.userId));
              }
              return;
            }
            if (staffOnly && !isStaff(u.role)) {
              throw new APIError("FORBIDDEN", {
                message: "This account isn't on the Khelghar staff.",
              });
            }
          },
        },
      },
    },
    plugins: [
      admin({
        ac,
        roles,
        defaultRole: "user",
        adminRoles: ["admin", "moderator"],
        bannedUserMessage:
          "This account is banned from Khelghar. If you think this is a mistake, contact the site owner.",
      }),
      // Must stay last: lets server actions set auth cookies.
      nextCookies(),
    ],
  });
}
