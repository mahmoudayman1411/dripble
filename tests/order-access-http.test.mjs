import assert from "node:assert/strict";
import { test } from "node:test";
import { withNoStore } from "../src/lib/no-store-response.ts";
import { createWhatsAppOrderMessage } from "../src/lib/whatsapp-order-message.ts";

test("WhatsApp message contains only order reference, brief items, and total", () => {
  const message = createWhatsAppOrderMessage("DRP-20261107-A1B2C3", [
    { name: "Home Jersey", size: "M", quantity: 2 },
    { name: "Away Jersey", size: "L", quantity: 1 },
  ], 1_590);

  assert.match(message, /DRP-20261107-A1B2C3/);
  assert.match(message, /Home Jersey \| Size M \| Qty 2/);
  assert.match(message, /Away Jersey \| Size L \| Qty 1/);
  assert.match(message, /Order total: 1590\.00 EGP/);
  for (const personalValue of ["Test Customer", "01012345678", "Cairo", "12 Test Street"]) {
    assert.equal(message.includes(personalValue), false);
  }
});

test("no-store wrapper applies to successes, errors, and unexpected failures without dropping other headers", async () => {
  for (const status of [200, 400, 401, 404, 409, 500]) {
    const handler = withNoStore(async () => Response.json({ success: status < 400 }, {
      status,
      headers: { "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=60" },
    }));
    const response = await handler();
    assert.equal(response.status, status);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  }

  const failing = withNoStore(async () => { throw new Error("sensitive internal detail"); });
  const response = await failing();
  assert.equal(response.status, 500);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.text()).includes("sensitive internal detail"), false);
});
