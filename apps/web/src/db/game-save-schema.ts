// Saved progress for solo games (tycoons and the like), one row per player per game.
// The browser keeps a copy in localStorage too; see src/lib/game-save.ts.
import { jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export const gameSave = pgTable(
  "game_save",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The game's slug, as in its route (e.g. "teahouse-trail"). */
    game: text("game").notNull(),
    /** Whatever the game saves. Kept small (the API refuses more than 64 KB). */
    data: jsonb("data").notNull(),
    /** When the player's browser made this save. The newer save wins. */
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.game] })],
);
