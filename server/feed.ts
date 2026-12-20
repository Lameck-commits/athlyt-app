import type { Express } from "express";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./db";
import { posts, postMedia, postLikes, users, postReports, userBlocks } from "@shared/schema";
import { rateLimit } from "./session";

const MAX_IMAGE_CHARS = 1_500_000; // ~1.1 MB of image after base64
const image = z.string().max(MAX_IMAGE_CHARS).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);
const newPost = z.object({ text: z.string().trim().max(1000).default(""), images: z.array(image).max(4).default([]) })
  .refine((p) => p.text || p.images.length, { message: "Add some text or a photo." });

// A shared feed: every signed-in user sees everyone's posts. Mount after the session middleware.
export function registerFeed(app: Express) {
  app.get("/api/posts", async (_req, res) => {
    const me: number = res.locals.userId;
    const rows = await db
      .select({
        id: posts.id, userId: posts.userId, text: posts.text, createdAt: posts.createdAt, username: users.username,
        likes: sql<number>`(select count(*)::int from ${postLikes} where ${postLikes.postId} = ${posts.id})`,
        liked: sql<boolean>`exists (select 1 from ${postLikes} where ${postLikes.postId} = ${posts.id} and ${postLikes.userId} = ${me})`,
      })
      .from(posts).innerJoin(users, eq(users.id, posts.userId))
      .where(sql`(${posts.userId} = ${me} or (
        not ${posts.hidden}
        and not exists (select 1 from ${userBlocks} where ${userBlocks.blockerId} = ${me} and ${userBlocks.blockedId} = ${posts.userId})
        and not exists (select 1 from ${postReports} where ${postReports.postId} = ${posts.id} and ${postReports.reporterId} = ${me})
      ))`)
      .orderBy(desc(posts.createdAt)).limit(60);
    const media = rows.length
      ? await db.select({ id: postMedia.id, postId: postMedia.postId }).from(postMedia).where(inArray(postMedia.postId, rows.map((r) => r.id)))
      : [];
    res.json(rows.map(({ userId, ...p }) => ({
      ...p,
      mine: userId === me,
      media: media.filter((m) => m.postId === p.id).map((m) => ({ type: "image", preview: `/api/media/${m.id}` })),
    })));
  });

  app.post("/api/posts", rateLimit("post", 60, 60 * 60 * 1000), async (req, res) => {
    const input = newPost.safeParse(req.body);
    if (!input.success) return res.status(400).json({ message: input.error.issues[0].message });
    const [self] = await db.select({ banned: users.banned }).from(users).where(eq(users.id, res.locals.userId));
    if (self?.banned) return res.status(403).json({ message: "Your account can’t post." });
    const post = await db.transaction(async (tx) => {
      const [row] = await tx.insert(posts).values({ userId: res.locals.userId, text: input.data.text }).returning();
      for (const url of input.data.images) {
        const [, mime, data] = url.match(/^data:(image\/[a-z]+);base64,(.*)$/)!;
        await tx.insert(postMedia).values({ postId: row.id, mime, data });
      }
      return row;
    });
    res.status(201).json({ id: post.id });
  });

  app.post("/api/posts/:id/like", async (req, res) => {
    const postId = Number(req.params.id) || 0;
    const userId: number = res.locals.userId;
    const [post] = await db.select({ id: posts.id }).from(posts).where(eq(posts.id, postId));
    if (!post) return res.status(404).json({ message: "Post not found" });
    const removed = await db.delete(postLikes).where(and(eq(postLikes.postId, postId), eq(postLikes.userId, userId))).returning();
    if (!removed.length) await db.insert(postLikes).values({ postId, userId }).onConflictDoNothing();
    res.json({ liked: !removed.length });
  });

  const reasons = z.object({ reason: z.enum(["spam", "inappropriate", "harassment", "other"]) });
  const HIDE_AT = Number(process.env.REPORT_HIDE_THRESHOLD) || 3;

  // Reported posts vanish for the reporter at once and for everyone once enough people report them.
  app.post("/api/posts/:id/report", rateLimit("report", 30, 60 * 60 * 1000), async (req, res) => {
    const postId = Number(req.params.id) || 0;
    const input = reasons.safeParse(req.body);
    if (!input.success) return res.status(400).json({ message: "Pick a reason." });
    const [post] = await db.select().from(posts).where(eq(posts.id, postId));
    if (!post || post.userId === res.locals.userId) return res.status(404).json({ message: "Post not found" });
    await db.insert(postReports).values({ postId, reporterId: res.locals.userId, reason: input.data.reason }).onConflictDoNothing();
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(postReports).where(eq(postReports.postId, postId));
    if (n >= HIDE_AT) await db.update(posts).set({ hidden: true }).where(eq(posts.id, postId));
    res.json({ ok: true });
  });

  app.post("/api/posts/:id/block-author", async (req, res) => {
    const [post] = await db.select().from(posts).where(eq(posts.id, Number(req.params.id) || 0));
    if (!post || post.userId === res.locals.userId) return res.status(404).json({ message: "Post not found" });
    await db.insert(userBlocks).values({ blockerId: res.locals.userId, blockedId: post.userId }).onConflictDoNothing();
    res.json({ ok: true });
  });

  app.delete("/api/posts/:id", async (req, res) => {
    const postId = Number(req.params.id) || 0;
    const [gone] = await db.delete(posts).where(and(eq(posts.id, postId), eq(posts.userId, res.locals.userId))).returning();
    if (!gone) return res.status(404).json({ message: "Post not found" });
    await db.delete(postMedia).where(eq(postMedia.postId, postId));
    await db.delete(postLikes).where(eq(postLikes.postId, postId));
    res.json({ ok: true });
  });

  app.get("/api/media/:id", async (req, res) => {
    const [m] = await db.select().from(postMedia).where(eq(postMedia.id, Number(req.params.id) || 0));
    if (!m) return res.status(404).end();
    res.set({ "Content-Type": m.mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
    res.send(Buffer.from(m.data, "base64"));
  });
}
