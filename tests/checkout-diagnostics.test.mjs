import assert from "node:assert/strict";
import { test } from "node:test";

const {
  checkoutCartIssueCodes,
  checkoutFailureResponse,
  checkoutIdentityFailureCode,
  createCheckoutRequestId,
} = await import("../src/lib/checkout-diagnostics.ts");

test("checkout validation categories map to fixed diagnostic reason codes", () => {
  const issues = [
    "invalid_product_id", "product_not_found", "product_inactive", "invalid_size",
    "size_not_found", "insufficient_size_stock", "invalid_product_price",
    "invalid_product_offer", "purchase_cost_unconfigured", "invalid_quantity", "empty_cart",
  ].map((reason) => ({ reason, message: "private detail", productId: "private-id", size: "private-size" }));
  assert.deepEqual(checkoutCartIssueCodes(issues), [
    "INVALID_PRODUCT_ID", "PRODUCT_NOT_FOUND", "PRODUCT_UNAVAILABLE", "INVALID_SIZE",
    "INSUFFICIENT_STOCK", "PRICE_OR_OFFER_CHANGED", "INVALID_PURCHASE_COST", "INVALID_REQUEST",
  ]);
});

test("failure response includes correlation ID but does not expose diagnostics or customer data", async () => {
  const oldWarn = console.warn;
  const logs = [];
  console.warn = (...args) => logs.push(args);
  try {
    const requestId = createCheckoutRequestId();
    const response = checkoutFailureResponse(requestId, "INVALID_PURCHASE_COST", 409, "Some cart items are unavailable or have changed.");
    const body = await response.json();
    assert.equal(response.status, 409);
    assert.equal(body.requestId, requestId);
    assert.equal(body.error, "Some cart items are unavailable or have changed.");
    assert.equal("reasonCode" in body, false);
    assert.equal(JSON.stringify(body).includes("INVALID_PURCHASE_COST"), false);
    assert.deepEqual(logs, [["Checkout request failed", { requestId, reasonCode: "INVALID_PURCHASE_COST", reasonCodes: ["INVALID_PURCHASE_COST"], status: 409 }]]);
  } finally {
    console.warn = oldWarn;
  }
});

test("all emitted checkout diagnostic codes stay server-side and retain the selected status", async () => {
  const codes = [
    "INVALID_REQUEST", "INVALID_PRODUCT_ID", "PRODUCT_NOT_FOUND", "PRODUCT_UNAVAILABLE",
    "INVALID_SIZE", "INSUFFICIENT_STOCK", "PRICE_OR_OFFER_CHANGED", "INVALID_PURCHASE_COST", "INVENTORY_RESERVATION_FAILED",
    "RATE_LIMITED", "CLIENT_IDENTITY_CONFIGURATION_MISSING", "CLIENT_IDENTITY_UNAVAILABLE",
    "RATE_LIMIT_STORE_UNAVAILABLE", "TRANSACTION_UNAVAILABLE", "IDEMPOTENCY_CONFLICT",
    "CHECKOUT_CONFIGURATION_UNAVAILABLE", "ORDER_ACCESS_KEYRING_MISSING",
    "ORDER_ACCESS_ACTIVE_KEY_ID_MISSING", "ORDER_ACCESS_KEYRING_INVALID",
    "ORDER_ACCESS_ACTIVE_KEY_INVALID", "ORDER_ACCESS_HISTORICAL_KEY_MISSING", "ORDER_ACCESS_CREDENTIAL_INVALID",
    "UNKNOWN_CHECKOUT_ERROR",
  ];
  const oldWarn = console.warn;
  const logged = [];
  console.warn = (_message, metadata) => logged.push(metadata);
  try {
    for (const reasonCode of codes) {
      const status = reasonCode === "RATE_LIMITED" ? 429 : 503;
      const requestId = createCheckoutRequestId();
      const response = checkoutFailureResponse(requestId, reasonCode, status, "Safe message");
      const body = await response.json();
      assert.equal(response.status, status);
      assert.equal(body.requestId, requestId);
      assert.equal("reasonCode" in body, false);
    }
  } finally {
    console.warn = oldWarn;
  }
  assert.deepEqual(logged.map((item) => item.reasonCode), codes);
  assert.ok(logged.every((item) => item.requestId && item.status));
});

test("identity configuration failure is distinguishable from a missing trusted header", () => {
  const oldHeader = process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER;
  const oldVercel = process.env.VERCEL;
  process.env.NODE_ENV = "production";
  delete process.env.VERCEL;
  delete process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER;
  assert.equal(checkoutIdentityFailureCode(), "CLIENT_IDENTITY_CONFIGURATION_MISSING");
  process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER = "x-real-ip";
  assert.equal(checkoutIdentityFailureCode(), "CLIENT_IDENTITY_UNAVAILABLE");
  if (oldHeader === undefined) delete process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER;
  else process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER = oldHeader;
  if (oldVercel === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = oldVercel;
});
