import type { Express } from "express";
import { timingSafeEqual } from "crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { users } from "@shared/schema";
import { session, rateLimit, setSession, clearSession } from "./session";
import { derive, hashPassword } from "./password";
import { meals, workoutSummaries, posts, postMedia, postLikes } from "@shared/schema";
import { inArray, or } from "drizzle-orm";
import { postReports, userBlocks } from "@shared/schema";
const creds = z.object({
  username: z.string().trim().min(2).max(40),
  password: z.string().min(8).max(128),
});

export function registerAuth(app: Express) {
  const limit = rateLimit("auth", 10, 15 * 60 * 1000);

  app.post("/api/auth/login", limit, async (req, res) => {
    const input = creds.safeParse(req.body);
    if (!input.success) return res.status(400).json({ message: "Wrong name or password." });
    const [user] = await db.select().from(users).where(eq(users.username, input.data.username));
    const [salt, hash] = (user?.passwordHash ?? "none:").split(":");
    const given = await derive(input.data.password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    if (expected.length !== 64 || !timingSafeEqual(given, expected)) {
      return res.status(401).json({ message: "Wrong name or password." });
    }
    setSession(res, user.id);
    res.json({ ok: true });
  });

  app.post("/api/auth/logout", (_req, res) => {
    clearSession(res);
    res.json({ ok: true });
  });

  // Turns this device's anonymous account into one that can be signed into anywhere.
  app.post("/api/auth/register", limit, session, async (req, res) => {
    const input = creds.safeParse(req.body);
    if (!input.success) return res.status(400).json({ message: "Use a name of 2+ and a password of 8+ characters." });
    const [me] = await db.select().from(users).where(eq(users.id, res.locals.userId));
    if (me.passwordHash) return res.status(409).json({ message: "This account already has a password." });
    const passwordHash = await hashPassword(input.data.password);
    try {
      await db.update(users).set({ username: input.data.username, passwordHash }).where(eq(users.id, me.id));
    } catch {
      return res.status(409).json({ message: "That name is taken." });
    }
    res.json({ ok: true });
  });

  // Permanently deletes the account and everything saved under it.
  app.post("/api/auth/delete", limit, session, async (req, res) => {
    const [me] = await db.select().from(users).where(eq(users.id, res.locals.userId));
    if (me.passwordHash) {
      const [salt, hash] = me.passwordHash.split(":");
      const given = await derive(String(req.body?.password ?? ""), salt, 64);
      const expected = Buffer.from(hash, "hex");
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
        return res.status(401).json({ message: "Wrong password." });
      }
    }
    await db.transaction(async (tx) => {
      const mine = tx.select({ id: posts.id }).from(posts).where(eq(posts.userId, me.id));
      await tx.delete(postMedia).where(inArray(postMedia.postId, mine));
      await tx.delete(postLikes).where(inArray(postLikes.postId, mine));
      await tx.delete(postLikes).where(eq(postLikes.userId, me.id));
      await tx.delete(postReports).where(eq(postReports.reporterId, me.id));
      await tx.delete(userBlocks).where(or(eq(userBlocks.blockerId, me.id), eq(userBlocks.blockedId, me.id)));
      await tx.delete(posts).where(eq(posts.userId, me.id));
      await tx.delete(meals).where(eq(meals.userId, me.id));
      await tx.delete(workoutSummaries).where(eq(workoutSummaries.userId, me.id));
      await tx.delete(users).where(eq(users.id, me.id));
    });
    clearSession(res);
    res.json({ ok: true });
  });
}
