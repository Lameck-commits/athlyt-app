import { db } from "./db";
import { users, workoutSummaries, type InsertUser, type User, type InsertWorkoutSummary, type WorkoutSummary } from "@shared/schema";
import { eq, desc } from "drizzle-orm";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: number, updates: Partial<User>): Promise<User>;
  createWorkoutSummary(summary: InsertWorkoutSummary): Promise<WorkoutSummary>;
  getWorkoutSummaries(userId: number, limit?: number): Promise<WorkoutSummary[]>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }
  
  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values({
      ...insertUser,
      streak: 0,
    }).returning();
    return user;
  }
  
  async updateUser(id: number, updates: Partial<User>): Promise<User> {
    const [user] = await db.update(users).set(updates).where(eq(users.id, id)).returning();
    return user;
  }

  async createWorkoutSummary(summary: InsertWorkoutSummary): Promise<WorkoutSummary> {
    const [row] = await db.insert(workoutSummaries).values(summary as any).returning();
    return row;
  }

  async getWorkoutSummaries(userId: number, limit = 10): Promise<WorkoutSummary[]> {
    return db.select().from(workoutSummaries)
      .where(eq(workoutSummaries.userId, userId))
      .orderBy(desc(workoutSummaries.createdAt))
      .limit(limit);
  }
}

export const storage = new DatabaseStorage();