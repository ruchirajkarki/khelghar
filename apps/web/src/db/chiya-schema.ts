import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

/**
 * Chiya Pasal: one saved shop per account. `progress` is the game's
 * Progress object (see @khelghar/chiya); `saved_at` is the server's clock,
 * used to work out what the shop earned while the player was away.
 */
export const chiyaSave = pgTable("chiya_save", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  progress: jsonb("progress").notNull(),
  savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
});
