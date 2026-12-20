import "dotenv/config";
// Usage (with DATABASE_URL set):
//   npx tsx script/moderate.ts list            reported posts, most reported first
//   npx tsx script/moderate.ts remove <postId> delete a post
//   npx tsx script/moderate.ts restore <postId> un-hide a post
//   npx tsx script/moderate.ts ban <username>  stop an account posting and hide its posts
import { eq, sql } from "drizzle-orm";
import { db } from "../server/db";
import { posts, postMedia, postLikes, postReports, users } from "../shared/schema";

const [cmd, arg] = process.argv.slice(2);
if (cmd === "list") {
  const rows = await db
    .select({ id: posts.id, author: users.username, text: posts.text, hidden: posts.hidden,
      reports: sql<number>`count(*)::int`, reasons: sql<string>`string_agg(${postReports.reason}, ', ')` })
    .from(postReports).innerJoin(posts, eq(posts.id, postReports.postId)).innerJoin(users, eq(users.id, posts.userId))
    .groupBy(posts.id, users.username).orderBy(sql`count(*) desc`);
  console.table(rows.map((r) => ({ ...r, text: r.text.slice(0, 60) })));
} else if (cmd === "remove" && arg) {
  const id = Number(arg);
  await db.delete(postMedia).where(eq(postMedia.postId, id));
  await db.delete(postLikes).where(eq(postLikes.postId, id));
  await db.delete(postReports).where(eq(postReports.postId, id));
  console.log((await db.delete(posts).where(eq(posts.id, id)).returning()).length ? "Removed." : "No such post.");
} else if (cmd === "restore" && arg) {
  await db.delete(postReports).where(eq(postReports.postId, Number(arg)));
  console.log((await db.update(posts).set({ hidden: false }).where(eq(posts.id, Number(arg))).returning()).length ? "Restored." : "No such post.");
} else if (cmd === "ban" && arg) {
  const [u] = await db.update(users).set({ banned: true }).where(eq(users.username, arg)).returning();
  if (u) await db.update(posts).set({ hidden: true }).where(eq(posts.userId, u.id));
  console.log(u ? `Banned ${arg}.` : `No account named ${arg}.`);
} else {
  console.log("Commands: list | remove <postId> | restore <postId> | ban <username>");
}
process.exit(0);
