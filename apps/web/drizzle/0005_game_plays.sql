CREATE TABLE "game_play" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"place" text NOT NULL,
	"mode" text,
	"people" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "game_play_slug_idx" ON "game_play" USING btree ("slug","created_at");--> statement-breakpoint
CREATE INDEX "game_play_created_idx" ON "game_play" USING btree ("created_at");