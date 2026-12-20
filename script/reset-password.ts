import "dotenv/config";
// Usage: npx tsx script/reset-password.ts <account name> <new password>
import { eq } from "drizzle-orm";
import { db } from "../server/db";
import { users } from "../shared/schema";
import { hashPassword } from "../server/password";

const [name, password] = process.argv.slice(2);
if (!name || !password || password.length < 8) {
  console.error("Usage: reset-password <account name> <new password of 8+ characters>");
  process.exit(1);
}
const rows = await db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.username, name)).returning({ id: users.id });
console.log(rows.length ? `Password reset for ${name}.` : `No account named ${name}.`);
process.exit(rows.length ? 0 : 1);
