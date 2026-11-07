import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("Next config sets baseline headers and production-only HSTS without CSP changes", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const { default: config } = await import(`../next.config.ts?headers-test=${Date.now()}`);
    assert.equal(typeof config.headers, "function");
    const rules = await config.headers();
    const allHeaders = rules.flatMap((rule) => rule.headers);
    const values = Object.fromEntries(allHeaders.map(({ key, value }) => [key.toLowerCase(), value]));

    assert.equal(rules.length, 1);
    assert.equal(rules[0].source, "/:path*");
    assert.equal(values["x-content-type-options"], "nosniff");
    assert.equal(values["referrer-policy"], "strict-origin-when-cross-origin");
    assert.equal(values["x-frame-options"], "DENY");
    assert.equal(values["permissions-policy"], "camera=(), microphone=(), geolocation=(), payment=()");
    assert.equal(values["strict-transport-security"], "max-age=31536000");
    assert.equal(Object.keys(values).some((key) => key.includes("content-security-policy")), false);
    assert.deepEqual(Object.keys(config).sort(), ["headers", "images", "reactCompiler", "transpilePackages", "typescript"]);
    assert.deepEqual(config.transpilePackages, ["@hookform/resolvers"]);
    assert.deepEqual(config.images.remotePatterns.map(({ hostname }) => hostname), ["ecommerce.routemisr.com", "placehold.co"]);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("MongoDB local HTTPS DNS fallback is opt-in and development-only", async () => {
  const source = await readFile(new URL("../src/lib/local-mongodb-dns.mjs", import.meta.url), "utf8");
  assert.match(source, /process\.env\.NODE_ENV === "development"/);
  assert.match(source, /process\.env\.MONGODB_USE_PUBLIC_DNS === "true"/);
  assert.match(source, /https:\/\/dns\.google\/resolve/);
  assert.doesNotMatch(source, /setServers\s*\(/);
});
