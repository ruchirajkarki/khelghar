CREATE TABLE "game_group_access" (
	"slug" text NOT NULL,
	"group_id" integer NOT NULL,
	CONSTRAINT "game_group_access_slug_group_id_pk" PRIMARY KEY("slug","group_id")
);
--> statement-breakpoint
CREATE TABLE "game_player_block" (
	"slug" text NOT NULL,
	"user_id" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_player_block_slug_user_id_pk" PRIMARY KEY("slug","user_id")
);
--> statement-breakpoint
CREATE TABLE "game_setting" (
	"slug" text PRIMARY KEY NOT NULL,
	"mode" text DEFAULT 'on' NOT NULL,
	"note" text,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_group" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "player_group_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "player_group_member" (
	"group_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "player_group_member_group_id_user_id_pk" PRIMARY KEY("group_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "game_group_access" ADD CONSTRAINT "game_group_access_group_id_player_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."player_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_player_block" ADD CONSTRAINT "game_player_block_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_player_block" ADD CONSTRAINT "game_player_block_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_setting" ADD CONSTRAINT "game_setting_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_group_member" ADD CONSTRAINT "player_group_member_group_id_player_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."player_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_group_member" ADD CONSTRAINT "player_group_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_player_block_user_idx" ON "game_player_block" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "player_group_member_user_idx" ON "player_group_member" USING btree ("user_id");