import type { Express } from "express";
import { and, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { meals } from "@shared/schema";

const amount = z.number().finite().min(0).max(10000).transform(Math.round);
const body = z.object({
  food: z.string().trim().min(1).max(300),
  calories: amount, protein: amount, carbs: amount, fat: amount,
});

// Every query is limited to the signed-in user's own rows. Mount after the session middleware.
export function registerMeals(app: Express) {
  const mine = (id: unknown, userId: number) => and(eq(meals.id, Number(id) || 0), eq(meals.userId, userId));

  app.get("/api/meals", async (_req, res) => {
    const since = new Date(Date.now() - 7 * 86_400_000);
    res.json(await db.select().from(meals)
      .where(and(eq(meals.userId, res.locals.userId), gte(meals.eatenAt, since)))
      .orderBy(desc(meals.eatenAt)));
  });

  app.post("/api/meals", async (req, res) => {
    const input = body.extend({ eatenAt: z.coerce.date().optional() }).safeParse(req.body);
    if (!input.success) return res.status(400).json({ message: "Check the meal values." });
    const [row] = await db.insert(meals).values({ ...input.data, userId: res.locals.userId }).returning();
    res.status(201).json(row);
  });

  app.patch("/api/meals/:id", async (req, res) => {
    const input = body.safeParse(req.body);
    if (!input.success) return res.status(400).json({ message: "Check the meal values." });
    const [row] = await db.update(meals).set(input.data).where(mine(req.params.id, res.locals.userId)).returning();
    row ? res.json(row) : res.status(404).json({ message: "Meal not found" });
  });

  app.delete("/api/meals/:id", async (req, res) => {
    const [row] = await db.delete(meals).where(mine(req.params.id, res.locals.userId)).returning();
    row ? res.json({ ok: true }) : res.status(404).json({ message: "Meal not found" });
  });
}
