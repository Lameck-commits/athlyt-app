import { pgTable, boolean, primaryKey, text, serial, integer, json, timestamp, real } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash"),
  banned: boolean("banned").notNull().default(false),
  level: text("level").notNull().default('beginner'),
  coachMode: text("coach_mode").notNull().default('Hybrid'), // 'Strict', 'Strategic', 'Emotional', 'Hybrid'
  streak: integer("streak").notNull().default(0),
  lastWorkout: timestamp("last_workout"),
  lastWorkoutDate: text("last_workout_date"),
  goals: json("goals").$type<{ type: string; caloriesDaily: number; proteinTarget: number }>(),
  workoutPlan: json("workout_plan").$type<Record<string, { focus: string; exercises: string[]; sets_reps: string }>>(),
  playlist: json("playlist").$type<string[]>(),
}).enableRLS();

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  coachMode: true,
  goals: true,
  level: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export const workoutSummaries = pgTable("workout_summaries", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  date: text("date").notNull(),
  focus: text("focus").notNull(),
  exercises: json("exercises").$type<{ name: string; sets: number; reps: number; weight?: string; notes?: string }[]>().notNull(),
  durationMins: integer("duration_mins"),
  energyLevel: integer("energy_level"), // 1-5
  score: real("score"),                  // AI-generated 0-100
  insights: text("insights"),
  recommendations: json("recommendations").$type<string[]>(),
  highlights: json("highlights").$type<string[]>(),
  createdAt: timestamp("created_at").defaultNow(),
}).enableRLS();

export const insertWorkoutSummarySchema = createInsertSchema(workoutSummaries).omit({ id: true, createdAt: true });
export type InsertWorkoutSummary = z.infer<typeof insertWorkoutSummarySchema>;
export type WorkoutSummary = typeof workoutSummaries.$inferSelect;

export const meals = pgTable("meals", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  food: text("food").notNull(),
  calories: integer("calories").notNull(),
  protein: integer("protein").notNull(),
  carbs: integer("carbs").notNull().default(0),
  fat: integer("fat").notNull().default(0),
  eatenAt: timestamp("eaten_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();
export type Meal = typeof meals.$inferSelect;

export const posts = pgTable("posts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  text: text("text").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  hidden: boolean("hidden").notNull().default(false),
}).enableRLS();

export const postMedia = pgTable("post_media", {
  id: serial("id").primaryKey(),
  postId: integer("post_id").notNull(),
  mime: text("mime").notNull(),
  data: text("data").notNull(), // base64
}).enableRLS();

export const postLikes = pgTable("post_likes", {
  postId: integer("post_id").notNull(),
  userId: integer("user_id").notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.postId, t.userId] }) })).enableRLS();

export const postReports = pgTable("post_reports", {
  postId: integer("post_id").notNull(),
  reporterId: integer("reporter_id").notNull(),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.postId, t.reporterId] }) })).enableRLS();

export const userBlocks = pgTable("user_blocks", {
  blockerId: integer("blocker_id").notNull(),
  blockedId: integer("blocked_id").notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.blockerId, t.blockedId] }) })).enableRLS();

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
}).enableRLS();
