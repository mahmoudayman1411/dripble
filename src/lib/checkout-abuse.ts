import "server-only";

import { createHash } from "node:crypto";

export const CHECKOUT_MAX_BODY_BYTES = 32 * 1024;
export const CHECKOUT_RATE_LIMIT = 10;
export const CHECKOUT_RATE_WINDOW_MS = 15 * 60 * 1000;

export function checkoutRateLimitedResponse(retryAfter: number) {
  return Response.json({ success: false, error: "Too many checkout attempts. Please try again shortly." }, {
    status: 429,
    headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" },
  });
}

type RateLimitRecord = { _id: string; count: number; expiresAt: Date };
export interface CheckoutRateLimitStore {
  increment(key: string, expiresAt: Date): Promise<number>;
}

export async function consumeCheckoutRateLimit(
  store: CheckoutRateLimitStore,
  identity: string,
  now = Date.now(),
) {
  const windowStart = Math.floor(now / CHECKOUT_RATE_WINDOW_MS) * CHECKOUT_RATE_WINDOW_MS;
  const retryAfter = Math.max(1, Math.ceil((windowStart + CHECKOUT_RATE_WINDOW_MS - now) / 1000));
  const identityHash = createHash("sha256").update(identity).digest("hex");
  const count = await store.increment(`${windowStart}:${identityHash}`, new Date(windowStart + CHECKOUT_RATE_WINDOW_MS * 2));
  return { allowed: count <= CHECKOUT_RATE_LIMIT, retryAfter };
}

export function trustedCheckoutIdentity(request: Request): string | null {
  const header = process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  const name = process.env.VERCEL === "1" ? "x-real-ip" : header;
  if (!name || !/^[a-z0-9-]+$/.test(name)) {
    return process.env.NODE_ENV === "development" ? "local-development" : null;
  }
  const value = request.headers.get(name)?.trim();
  // Treat the configured header as a single IP only; never parse a client-controlled
  // X-Forwarded-For chain. A trusted ingress must overwrite the configured header.
  if (!value || value.length > 64 || value.includes(",") || !/^[0-9a-fA-F:.]+$/.test(value)) return null;
  return value;
}

export async function consumeMongoCheckoutRateLimit(identity: string) {
  const dbName = process.env.MONGODB_DB;
  if (!dbName) throw new Error("Checkout rate limit storage unavailable");
  const { getMongoClient } = await import("@/lib/mongodb");
  const client = await getMongoClient();
  const collection = client.db(dbName).collection<RateLimitRecord>("checkout_rate_limits");
  await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "checkout_rate_limit_expiry" });
  const store: CheckoutRateLimitStore = {
    async increment(key, expiresAt) {
      let result;
      try {
        result = await collection.findOneAndUpdate(
          { _id: key },
          { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
          { upsert: true, returnDocument: "after" },
        );
      } catch (error) {
        // Concurrent first requests can race on the deterministic _id upsert.
        if (typeof error !== "object" || error === null || !("code" in error) || error.code !== 11000) throw error;
        result = await collection.findOneAndUpdate({ _id: key }, { $inc: { count: 1 } }, { returnDocument: "after" });
      }
      if (!result) throw new Error("Checkout rate limit storage unavailable");
      return result.count;
    },
  };
  return consumeCheckoutRateLimit(store, identity);
}

export async function readBoundedJson(request: Request): Promise<
  | { ok: true; value: unknown }
  | { ok: false; status: 400 | 413 }
> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > CHECKOUT_MAX_BODY_BYTES)) {
    return { ok: false, status: 413 };
  }
  if (!request.body) return { ok: false, status: 400 };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > CHECKOUT_MAX_BODY_BYTES) {
        await reader.cancel();
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false, status: 400 };
  } finally {
    reader.releaseLock();
  }
}
