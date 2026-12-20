// Tables for the admin area: player reports from the game tables, and a log
// of what staff did. Roles and bans live on the user table (auth-schema.ts).
import { index, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export const REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/**
 * A player reported someone at their table (from the voice panel or chat).
 * Sent by the game server to /api/internal/reports. Guests have no account,
 * so the user ids are empty for them; names are as shown at the table.
 */
export const playerReport = pgTable(
  "player_report",
  {
    id: serial("id").primaryKey(),
    /** Room name, e.g. "ludo". */
    game: text("game").notNull(),
    /** The table's code. */
    roomCode: text("room_code").notNull(),
    /** solo, private or quick. */
    mode: text("mode").notNull(),
    reporterName: text("reporter_name"),
    reporterUserId: text("reporter_user_id").references(() => user.id, { onDelete: "set null" }),
    reportedName: text("reported_name").notNull(),
    reportedUserId: text("reported_user_id").references(() => user.id, { onDelete: "set null" }),
    reason: text("reason").notNull().default(""),
    status: text("status").$type<ReportStatus>().notNull().default("open"),
    /** What the moderator did or decided. */
    resolution: text("resolution"),
    resolvedBy: text("resolved_by").references(() => user.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("player_report_status_idx").on(t.status, t.createdAt),
    index("player_report_reported_idx").on(t.reportedUserId),
  ],
);

/** One line per staff action (role change, ban, report handled, room closed). */
export const adminAudit = pgTable(
  "admin_audit",
  {
    id: serial("id").primaryKey(),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    /** e.g. "user.ban", "user.set-role", "report.resolve", "room.close". */
    action: text("action").notNull(),
    targetUserId: text("target_user_id").references(() => user.id, { onDelete: "set null" }),
    /** Short human-readable detail: the reason, the new role, the room code. */
    detail: text("detail").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("admin_audit_target_idx").on(t.targetUserId),
    index("admin_audit_created_idx").on(t.createdAt),
  ],
);
