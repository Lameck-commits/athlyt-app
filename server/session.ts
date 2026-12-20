import type { Request, Response, NextFunction } from "express";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { storage } from "./storage";
import { db } from "./db";
import { sql } from "drizzle-orm";

const COOKIE = "athlyt_uid";
const production = process.env.NODE_ENV === "production";
if (production && (process.env.SESSION_SECRET?.length ?? 0) < 32) {
  throw new Error("SESSION_SECRET (32+ characters) must be set in production.");
}
const secret = process.env.SESSION_SECRET || randomBytes(32).toString("hex");
const sign = (id: string) => createHmac("sha256", secret).update(id).digest("base64url");

function readUserId(req: Request) {
  const match = req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([\\w-]+)`));
  if (!match) return null;
  const given = Buffer.from(match[2]);
  const expected = Buffer.from(sign(match[1]));
  return given.length === expected.length && timingSafeEqual(given, expected) ? Number(match[1]) : null;
}

// Counts live in Postgres, so limits survive restarts and are shared by every server instance.
// Signed-in users are counted per account, everyone else per IP address.
export function rateLimit(name: string, max: number, windowMs: number) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const key = `${name}:${res.locals.userId ? `u${res.locals.userId}` : `ip${req.ip}`}`;
    if (Math.random() < 0.01) void cleanup(); // serverless instances may never reach the timer
    try {
      const { rows } = await db.execute(sql`
        insert into rate_limits (key, count, reset_at)
        values (${key}, 1, now() + ${windowMs} * interval '1 millisecond')
        on conflict (key) do update set
          count = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
          reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
        returning count`);
      if (Number(rows[0].count) > max) return res.status(429).json({ message: "RATE_LIMIT", code: "rate_limit" });
    } catch (err) {
      console.error("rate limit check failed", err); // keep the app usable if the check itself fails
    }
    next();
  };
}
const cleanup = () => db.execute(sql`delete from rate_limits where reset_at < now()`).catch(() => {});
setInterval(cleanup, 10 * 60 * 1000).unref();

const options = { httpOnly: true, sameSite: "lax" as const, secure: production };
export function setSession(res: Response, id: number) {
  res.cookie(COOKIE, `${id}.${sign(String(id))}`, { ...options, maxAge: 365 * 24 * 60 * 60 * 1000 });
}
export const clearSession = (res: Response) => res.clearCookie(COOKIE, options);

const newAccountLimit = rateLimit("new-account", 20, 60 * 60 * 1000);

// Each browser gets its own anonymous account. Client-supplied user IDs are ignored.
export async function session(req: Request, res: Response, next: NextFunction) {
  const id = readUserId(req);
  const user = id ? await storage.getUser(id) : undefined;
  const isProfileLoad = req.method === "GET" && /^\/users\/\d+$/.test(req.path);
  if (user) {
    res.locals.userId = user.id;
    return next();
  }
  if (!isProfileLoad) return res.status(401).json({ message: "Session expired. Reload the app." });

  newAccountLimit(req, res, async () => {
    try {
      const created = await storage.createUser({
        username: `athlete-${randomBytes(4).toString("hex")}`,
        coachMode: "Hybrid",
        level: "beginner",
        goals: { type: "maintain", caloriesDaily: 2500, proteinTarget: 150 },
      });
      setSession(res, created.id);
      res.locals.userId = created.id;
      next();
    } catch (err) {
      next(err);
    }
  });
}
