import { randomBytes, scrypt } from "crypto";
import { promisify } from "util";

export const derive = promisify(scrypt) as (p: string, s: string, n: number) => Promise<Buffer>;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await derive(password, salt, 64)).toString("hex")}`;
}
