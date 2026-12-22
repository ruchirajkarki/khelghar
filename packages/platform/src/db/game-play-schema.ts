// One row per play, for the admin app's play counts. No names or accounts.
// What counts as a play: docs/admin.md ("Play counts").
import { index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const PLAY_PLACES = ["online", "device"] as const;
/** online: a table on the game server. device: in the player's own browser. */
export type PlayPlace = (typeof PLAY_PLACES)[number];

export const gamePlay = pgTable(
  "game_play",
  {
    id: serial("id").primaryKey(),
    /** The game's slug, as in its route and room name (e.g. "ludo"). */
    slug: text("slug").notNull(),
    place: text("place").$type<PlayPlace>().notNull(),
    /** Online only: solo, private or quick. */
    mode: text("mode"),
    /** Online only: people at the table, bots not counted. */
    people: integer("people"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("game_play_slug_idx").on(t.slug, t.createdAt),
    index("game_play_created_idx").on(t.createdAt),
  ],
);
