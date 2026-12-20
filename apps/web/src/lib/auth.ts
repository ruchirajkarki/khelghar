import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { ac, roleOf, roles } from "./permissions";

const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/**
 * ADMIN_EMAILS (comma separated) are always admins: set on sign-up, and
 * restored on every sign-in. This is how the first admin gets in; everyone
 * else is given a role from /admin/players.
 */
const adminEmails = new Set(
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);
export const isAdminEmail = (email: string) => adminEmails.has(email.trim().toLowerCase());

export const auth = betterAuth({
  appName: "Khelghar",
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
  },
  // Google sign-in turns on only when both env vars are set.
  socialProviders: googleEnabled
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID!,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        },
      }
    : {},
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
        after: async (session) => {
          const [u] = await db
            .select({ email: schema.user.email, role: schema.user.role })
            .from(schema.user)
            .where(eq(schema.user.id, session.userId));
          if (u && isAdminEmail(u.email) && roleOf(u.role) !== "admin") {
            await db
              .update(schema.user)
              .set({ role: "admin" })
              .where(eq(schema.user.id, session.userId));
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

export const isGoogleEnabled = googleEnabled;
export type Session = typeof auth.$Infer.Session;
