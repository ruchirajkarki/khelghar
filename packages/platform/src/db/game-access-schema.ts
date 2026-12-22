// Who may play which game: a mode per game, player groups (beta testers and
// the like), which groups unlock which games, and per-player blocks.
// Rules: packages/platform/src/game-access.ts. Doc: docs/admin.md ("Game access").
import { index, integer, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export const GAME_MODES = ["on", "groups", "off"] as const;
/**
 * on: everyone (the default when a game has no row).
 * groups: only members of the game's groups (and staff); hidden from everyone else.
 * off: nobody but staff; players are told it is switched off for now.
 */
export type GameMode = (typeof GAME_MODES)[number];

export const gameSetting = pgTable("game_setting", {
  /** The game's slug, as in its route and room name (e.g. "ludo"). */
  slug: text("slug").primaryKey(),
  mode: text("mode").$type<GameMode>().notNull().default("on"),
  /** Shown to players when the game is off, e.g. "Back after the Dashain update". */
  note: text("note"),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const playerGroup = pgTable("player_group", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const playerGroupMember = pgTable(
  "player_group_member",
  {
    groupId: integer("group_id")
      .notNull()
      .references(() => playerGroup.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.userId] }),
    index("player_group_member_user_idx").on(t.userId),
  ],
);

/** A group that may play a game in "groups" mode. */
export const gameGroupAccess = pgTable(
  "game_group_access",
  {
    slug: text("slug").notNull(),
    groupId: integer("group_id")
      .notNull()
      .references(() => playerGroup.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.slug, t.groupId] })],
);

/** One player may not see or play one game, whatever its mode. */
export const gamePlayerBlock = pgTable(
  "game_player_block",
  {
    slug: text("slug").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reason: text("reason").notNull().default(""),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.slug, t.userId] }),
    index("game_player_block_user_idx").on(t.userId),
  ],
);
