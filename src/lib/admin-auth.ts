import "server-only";

import { createHash, randomBytes, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getMongoClient } from "@/lib/mongodb";

const scrypt = promisify(nodeScrypt);
export const ADMIN_SESSION_COOKIE = "dripble_admin_session";
export const ADMIN_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
const ADMIN_SESSION_COLLECTION = "admin_sessions";

export type AdminSession = { adminId: "primary"; expiresAt: Date };

function databaseName() {
  const value = process.env.MONGODB_DB;
  if (!value) throw new Error("Database is not configured");
  return value;
}

export function hashAdminSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function verifyAdminPassword(password: string) {
  const configured = process.env.ADMIN_PASSWORD_HASH ?? "";
  const [algorithm, salt, encodedHash, ...extra] = configured.split(":");
  if (algorithm !== "scrypt" || !salt || !encodedHash || extra.length > 0) return false;

  try {
    const expected = Buffer.from(encodedHash, "base64url");
    if (expected.length !== 64) return false;
    const actual = await scrypt(password, Buffer.from(salt, "base64url"), 64) as Buffer;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function verifyAdminEmail(email: string) {
  const configured = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? "";
  const submitted = email.trim().toLowerCase();
  return Boolean(configured && submitted && submitted === configured);
}

export async function createAdminSession() {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ADMIN_SESSION_MAX_AGE_SECONDS * 1000);
  const sessions = (await getMongoClient()).db(databaseName()).collection<AdminSession & { tokenHash: string; createdAt: Date }>(ADMIN_SESSION_COLLECTION);
  await sessions.createIndex({ tokenHash: 1 }, { unique: true, name: "admin_session_token_unique" });
  await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "admin_session_expiry" });
  await sessions.insertOne({ adminId: "primary", tokenHash: hashAdminSessionToken(token), createdAt: now, expiresAt });
  return { token, expiresAt };
}

export async function getAdminSession(): Promise<AdminSession | null> {
  try {
    const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const sessions = (await getMongoClient()).db(databaseName()).collection<AdminSession & { tokenHash: string }>(ADMIN_SESSION_COLLECTION);
    const session = await sessions.findOne({ tokenHash: hashAdminSessionToken(token), expiresAt: { $gt: new Date() } }, { projection: { _id: 0, adminId: 1, expiresAt: 1 } });
    return session ? { adminId: "primary", expiresAt: session.expiresAt } : null;
  } catch {
    return null;
  }
}

/** Use in server components/layouts to require an authenticated admin. */
export async function requireAdminPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  return session;
}

/** Use at the start of every protected admin Route Handler. */
export async function authorizeAdminApi(): Promise<{ session: AdminSession; response: null } | { session: null; response: NextResponse }> {
  const session = await getAdminSession();
  if (session) return { session, response: null };
  return {
    session: null,
    response: NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401, headers: { "Cache-Control": "no-store" } }),
  };
}

export async function deleteAdminSession(token: string | undefined) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  const sessions = (await getMongoClient()).db(databaseName()).collection(ADMIN_SESSION_COLLECTION);
  await sessions.deleteOne({ tokenHash: hashAdminSessionToken(token) });
}

export async function allowAdminLoginAttempt(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = request.headers.get("x-real-ip")?.trim() || forwardedFor || "unknown";
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const expiresAt = new Date(windowStart + windowMs * 2);
  const key = `${windowStart}:${createHash("sha256").update(address).digest("hex")}`;
  const attempts = (await getMongoClient()).db(databaseName()).collection<{ _id: string; attempts: number; expiresAt: Date }>("admin_login_attempts");
  await attempts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "admin_login_attempt_expiry" });
  const result = await attempts.findOneAndUpdate(
    { _id: key },
    { $inc: { attempts: 1 }, $setOnInsert: { expiresAt } },
    { upsert: true, returnDocument: "after" },
  );
  return (result?.attempts ?? 0) <= 10;
}
