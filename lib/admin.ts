import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { localDb, useLocalDb } from "@/lib/local-db";

const COOKIE = "nasheed_admin";
const SESSION_SECONDS = 60 * 60 * 8;

function safeEqual(a: string, b: string) {
  const left = Buffer.from(createHash("sha256").update(a).digest("hex"));
  const right = Buffer.from(createHash("sha256").update(b).digest("hex"));
  return timingSafeEqual(left, right);
}

function sign(payload: string) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("ADMIN_SESSION_SECRET must be at least 32 characters");
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export async function isAdmin() {
  const value = (await cookies()).get(COOKIE)?.value;
  if (!value) return false;
  const [expires, signature] = value.split(".");
  if (!expires || !signature || Number(expires) < Date.now()) return false;
  return safeEqual(signature, sign(expires));
}

export async function setAdminCookie() {
  const expires = String(Date.now() + SESSION_SECONDS * 1000);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
    path: "/", maxAge: SESSION_SECONDS
  });
}

export async function clearAdminCookie() {
  (await cookies()).delete(COOKIE);
}

export async function verifyAdminPassword(password: string, ip: string) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || expected.length < 16) throw new Error("ADMIN_PASSWORD must be at least 16 characters");
  const ipHash = createHash("sha256").update(ip).digest("hex");
  if (useLocalDb) {
    const store = localDb();
    const now = new Date();
    const prior = store.prepare("SELECT * FROM admin_login_attempts WHERE ip_hash = ?").get(ipHash);
    const attempts = prior && new Date(prior.window_started_at).getTime() > now.getTime() - 15 * 60000 ? prior.attempts : 0;
    if (attempts >= 5) return false;
    const valid = safeEqual(password, expected);
    if (valid) store.prepare("DELETE FROM admin_login_attempts WHERE ip_hash = ?").run(ipHash);
    else store.prepare(`INSERT INTO admin_login_attempts (ip_hash, attempts, window_started_at)
      VALUES (?, ?, ?) ON CONFLICT (ip_hash) DO UPDATE SET attempts = excluded.attempts,
      window_started_at = excluded.window_started_at`).run(ipHash, attempts + 1, prior && attempts ? prior.window_started_at : now.toISOString());
    return valid;
  }
  const rows = await db()`
    INSERT INTO admin_login_attempts (ip_hash, attempts, window_started_at)
    VALUES (${ipHash}, 0, now())
    ON CONFLICT (ip_hash) DO UPDATE SET
      attempts = CASE WHEN admin_login_attempts.window_started_at < now() - interval '15 minutes' THEN 0 ELSE admin_login_attempts.attempts END,
      window_started_at = CASE WHEN admin_login_attempts.window_started_at < now() - interval '15 minutes' THEN now() ELSE admin_login_attempts.window_started_at END
    RETURNING attempts`;
  if (Number(rows[0].attempts) >= 5) return false;
  const valid = safeEqual(password, expected);
  if (valid) {
    await db()`DELETE FROM admin_login_attempts WHERE ip_hash = ${ipHash}`;
  } else {
    await db()`UPDATE admin_login_attempts SET attempts = attempts + 1 WHERE ip_hash = ${ipHash}`;
  }
  return valid;
}
