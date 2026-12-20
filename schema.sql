-- ATHLYT database schema for Supabase.
-- Paste this whole file into Supabase > SQL Editor and click Run (once, on an empty database).
-- It also turns on row level security on every table, which blocks Supabase's public web API.
-- The ATHLYT server connects with the database owner login, which is not affected.

CREATE TABLE "meals" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"food" text NOT NULL,
	"calories" integer NOT NULL,
	"protein" integer NOT NULL,
	"carbs" integer DEFAULT 0 NOT NULL,
	"fat" integer DEFAULT 0 NOT NULL,
	"eaten_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "meals" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "post_likes" (
	"post_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	CONSTRAINT "post_likes_post_id_user_id_pk" PRIMARY KEY("post_id","user_id")
);

ALTER TABLE "post_likes" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "post_media" (
	"id" serial PRIMARY KEY NOT NULL,
	"post_id" integer NOT NULL,
	"mime" text NOT NULL,
	"data" text NOT NULL
);

ALTER TABLE "post_media" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "post_reports" (
	"post_id" integer NOT NULL,
	"reporter_id" integer NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "post_reports_post_id_reporter_id_pk" PRIMARY KEY("post_id","reporter_id")
);

ALTER TABLE "post_reports" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "posts" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL
);

ALTER TABLE "posts" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);

ALTER TABLE "rate_limits" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "user_blocks" (
	"blocker_id" integer NOT NULL,
	"blocked_id" integer NOT NULL,
	CONSTRAINT "user_blocks_blocker_id_blocked_id_pk" PRIMARY KEY("blocker_id","blocked_id")
);

ALTER TABLE "user_blocks" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"password_hash" text,
	"banned" boolean DEFAULT false NOT NULL,
	"level" text DEFAULT 'beginner' NOT NULL,
	"coach_mode" text DEFAULT 'Hybrid' NOT NULL,
	"streak" integer DEFAULT 0 NOT NULL,
	"last_workout" timestamp,
	"last_workout_date" text,
	"goals" json,
	"workout_plan" json,
	"playlist" json,
	CONSTRAINT "users_username_unique" UNIQUE("username")
);

ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "workout_summaries" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"date" text NOT NULL,
	"focus" text NOT NULL,
	"exercises" json NOT NULL,
	"duration_mins" integer,
	"energy_level" integer,
	"score" real,
	"insights" text,
	"recommendations" json,
	"highlights" json,
	"created_at" timestamp DEFAULT now()
);

ALTER TABLE "workout_summaries" ENABLE ROW LEVEL SECURITY;
