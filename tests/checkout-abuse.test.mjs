import assert from "node:assert/strict";
import { test } from "node:test";

const {
  CHECKOUT_MAX_BODY_BYTES,
  CHECKOUT_RATE_LIMIT,
  checkoutRateLimitedResponse,
  consumeCheckoutRateLimit,
  readBoundedJson,
  trustedCheckoutIdentity,
} = await import("../src/lib/checkout-abuse.ts");
const { validateOrderCustomer } = await import("../src/lib/order-input.ts");
const { calculateShippingFee } = await import("../src/lib/shipping.ts");

function sharedStore(records = new Map()) {
  return {
    records,
    async increment(key, expiresAt) {
      const current = records.get(key);
      const count = (current?.count ?? 0) + 1;
      records.set(key, { count, expiresAt });
      return count;
    },
  };
}

test("checkout limiter allows threshold and rejects subsequent attempts with Retry-After", async () => {
  const store = sharedStore();
  const now = 1_800_000_000_123;
  for (let index = 0; index < CHECKOUT_RATE_LIMIT; index += 1) {
    const result = await consumeCheckoutRateLimit(store, "192.0.2.1", now);
    assert.equal(result.allowed, true);
  }
  const limited = await consumeCheckoutRateLimit(store, "192.0.2.1", now);
  assert.equal(limited.allowed, false);
  assert.ok(limited.retryAfter > 0);
  assert.ok(limited.retryAfter <= 900);
  const response = checkoutRateLimitedResponse(limited.retryAfter);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), String(limited.retryAfter));
});

test("independent limiter instances share counts through the shared store", async () => {
  const database = sharedStore();
  const firstInstance = { increment: database.increment.bind(database) };
  const secondInstance = { increment: database.increment.bind(database) };
  const now = 1_800_000_000_000;
  for (let index = 0; index < 5; index += 1) await consumeCheckoutRateLimit(firstInstance, "same-client", now);
  const result = await consumeCheckoutRateLimit(secondInstance, "same-client", now);
  assert.equal(result.allowed, true);
  assert.equal(database.records.values().next().value.count, 6);
});

test("limiter backend errors propagate instead of disabling protection", async () => {
  await assert.rejects(
    consumeCheckoutRateLimit({ increment: async () => { throw new Error("backend offline"); } }, "client"),
    /backend offline/,
  );
});

test("bounded request reader rejects oversized and malformed bodies", async () => {
  const tooLarge = new Request("http://localhost", { method: "POST", body: "x".repeat(CHECKOUT_MAX_BODY_BYTES + 1) });
  assert.deepEqual(await readBoundedJson(tooLarge), { ok: false, status: 413 });
  const malformed = new Request("http://localhost", { method: "POST", body: "{broken" });
  assert.deepEqual(await readBoundedJson(malformed), { ok: false, status: 400 });
  const valid = new Request("http://localhost", { method: "POST", body: JSON.stringify({ customer: {}, cart: [] }) });
  assert.deepEqual(await readBoundedJson(valid), { ok: true, value: { customer: {}, cart: [] } });
});

test("customer field maximums and unexpected fields are rejected", () => {
  const valid = { fullName: "Test Customer", phone: "01012345678", governorate: "Cairo", address: "12 Test Street" };
  assert.equal(validateOrderCustomer({ ...valid, fullName: "A".repeat(101) }).valid, false);
  assert.equal(validateOrderCustomer({ ...valid, phone: "0".repeat(33) }).valid, false);
  assert.equal(validateOrderCustomer({ ...valid, address: "a".repeat(501) }).valid, false);
  assert.equal(validateOrderCustomer({ ...valid, isAdmin: true }).valid, false);
  assert.equal(validateOrderCustomer(valid).valid, true);
});

test("trusted identity ignores arbitrary forwarded-for input", () => {
  const previous = process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER;
  const previousVercel = process.env.VERCEL;
  process.env.NODE_ENV = "production";
  delete process.env.VERCEL;
  delete process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER;
  const request = new Request("http://localhost", { headers: { "x-forwarded-for": "203.0.113.10" } });
  assert.equal(trustedCheckoutIdentity(request), null);
  if (previous === undefined) delete process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER;
  else process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER = previous;
  if (previousVercel === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = previousVercel;
});

test("shipping fee calculation uses configured standard, special, and governorate settings", () => {
  const settings = { standardFee: 65, specialFee: 105, specialGovernorates: ["Sohag"] };
  assert.equal(calculateShippingFee("Cairo", settings), 65);
  assert.equal(calculateShippingFee("Sohag", settings), 105);
  assert.equal(calculateShippingFee("Cairo", { ...settings, specialGovernorates: ["Cairo"] }), 105);
  assert.equal(calculateShippingFee("Invalid governorate", settings), null);
});

test("Ismailia uses the 30 EGP override for its code and Arabic display labels", () => {
  const specialGovernorates = ["Sohag", "Luxor", "Aswan", "Qena", "Matrouh", "New Valley", "North Sinai", "South Sinai"];
  const settings = { standardFee: 90, specialFee: 120, specialGovernorates };
  assert.equal(calculateShippingFee("Ismailia", settings), 30);
  assert.equal(calculateShippingFee("Ismailia (الإسماعيلية)", settings), 30);
  assert.equal(calculateShippingFee("الإسماعيلية", settings), 30);
  assert.equal(calculateShippingFee("Cairo", settings), 90);
  for (const governorate of specialGovernorates) {
    assert.equal(calculateShippingFee(governorate, settings), 120);
  }
  assert.equal(
    calculateShippingFee("Ismailia", { ...settings, standardFee: 65, specialFee: 105, specialGovernorates: [...specialGovernorates, "Ismailia"] }),
    30,
  );
});

test("order customer validation canonicalizes the Arabic Ismailia display name", () => {
  const result = validateOrderCustomer({
    fullName: "Test Customer",
    phone: "01012345678",
    governorate: "الإسماعيلية",
    address: "12 Test Street",
  });
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.customer.governorate, "Ismailia");
    assert.equal(result.customer.governorateLabel, "Ismailia (الإسماعيلية)");
  }
});
