import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { ObjectId } from "mongodb";

const testUri = process.env.MONGODB_TEST_URI;
const testRecoveryKey = Buffer.alloc(32, 55).toString("base64url");
const testEncryptionKey = Buffer.alloc(32, 77).toString("base64url");
const skipReason = testUri
  ? false
  : "Set MONGODB_TEST_URI to a disposable MongoDB replica set to run inventory transaction integration tests.";

let client;
let checkout;
let accessOrder;
let accessOrders;
let cancelOrder;
let updateOrderStatusInTransaction;
let collectDeliveredOrder;
let getStoreSettings;
let recordManualSale;
let activeDb;
let databaseName;

before(async () => {
  if (!testUri) return;
  process.env.MONGODB_URI = testUri;
  process.env.MONGODB_DB = "dripble_inventory_test_setup";
  process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS = JSON.stringify({ test: testEncryptionKey });
  process.env.ORDER_ACCESS_TOKEN_ACTIVE_KEY_ID = "test";
  process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER = "x-real-ip";
  const clientModule = await import("../src/lib/mongodb.ts");
  client = await clientModule.getMongoClient();
  ({ POST: checkout } = await import("../src/app/api/orders/route.ts"));
  ({ POST: accessOrder } = await import("../src/app/api/orders/access/[orderNumber]/route.ts"));
  ({ POST: accessOrders } = await import("../src/app/api/orders/access/route.ts"));
  ({ POST: cancelOrder } = await import("../src/app/api/orders/access/[orderNumber]/cancel/route.ts"));
  ({ updateOrderStatusInTransaction } = await import("../src/lib/order-status-transaction.ts"));
  ({ collectDeliveredOrder } = await import("../src/lib/cash-ledger.ts"));
  ({ getStoreSettings } = await import("../src/lib/store-settings.ts"));
  ({ recordManualSale } = await import("../src/lib/manual-sales.ts"));
});

beforeEach(async () => {
  if (!testUri) return;
  databaseName = `dripble_inventory_test_${new ObjectId().toHexString()}`;
  process.env.MONGODB_DB = databaseName;
  activeDb = client.db(databaseName);
});

afterEach(async () => {
  if (activeDb) await activeDb.dropDatabase();
  activeDb = undefined;
});

after(async () => {
  if (client) await client.close();
});

async function addProduct(stock, name = "Test jersey") {
  const product = {
    name,
    slug: `${name.toLowerCase().replaceAll(" ", "-")}-${new ObjectId().toHexString()}`,
    description: "Disposable inventory integration fixture.",
    category: "Jersyes",
    club: "Test Club",
    season: "Summer",
    price: 500,
    purchaseCost: 250,
    hasOffer: false,
    offerPrice: null,
    sizes: [{ size: "M", quantity: stock }],
    images: ["https://example.com/test.jpg"],
    featured: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const result = await activeDb.collection("products").insertOne(product);
  return { ...product, _id: result.insertedId };
}

function requestFor(cart, idempotencyKey = new ObjectId().toHexString(), recoveryKey = testRecoveryKey, customer = {}) {
  return new Request("http://localhost/api/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
      "Idempotency-Recovery-Key": recoveryKey,
      "x-real-ip": "192.0.2.10",
    },
    body: JSON.stringify({
      customer: {
        fullName: "Test Customer",
        phone: "01012345678",
        governorate: "Cairo",
        address: "12 Test Street, Cairo",
        ...customer,
      },
      cart,
    }),
  });
}

async function placeOrder(cart, key, recoveryKey = testRecoveryKey, customer = {}) {
  return checkout(requestFor(cart, key, recoveryKey, customer));
}

async function stockOf(productId) {
  const product = await activeDb.collection("products").findOne({ _id: productId });
  return product.sizes[0].quantity;
}

test("successful checkout deducts the requested size quantity", { skip: skipReason }, async () => {
  const product = await addProduct(5);
  const response = await placeOrder([{ productId: String(product._id), size: "m", quantity: 2 }]);
  const result = await response.json();
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(result.shippingFee, 90);
  assert.equal(result.total, result.productsSubtotal + 90);
  assert.equal(await stockOf(product._id), 3);
  const order = await activeDb.collection("orders").findOne({ orderNumber: result.orderNumber });
  assert.deepEqual(order.inventoryDeduction, { version: 1, status: "deducted" });
  assert.equal(order.items[0].inventorySize, "M");
  assert.equal(typeof order.recoveryKeyHash, "string");
  assert.equal(order.recoveryKeyHash.length, 64);
  assert.notEqual(order.recoveryKeyHash, testRecoveryKey);
  assert.equal(typeof order.encryptedAccessToken, "object");
  assert.equal(JSON.stringify(order.encryptedAccessToken).includes(result.accessToken), false);
  assert.notEqual(order.accessTokenHash, result.accessToken);
  const detailResponse = await accessOrder(
    new Request(`http://localhost/api/orders/access/${result.orderNumber}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessToken: result.accessToken }),
    }),
    { params: Promise.resolve({ orderNumber: result.orderNumber }) },
  );
  assert.equal(detailResponse.status, 200);
  assert.equal(detailResponse.headers.get("Cache-Control"), "no-store");

  const listResponse = await accessOrders(new Request("http://localhost/api/orders/access", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credentials: [{ orderNumber: result.orderNumber, accessToken: result.accessToken }] }),
  }));
  assert.equal(listResponse.status, 200);
  assert.equal(listResponse.headers.get("Cache-Control"), "no-store");

  const message = new URL(result.whatsappUrl).searchParams.get("text");
  assert.match(message, new RegExp(result.orderNumber));
  assert.match(message, /Test jersey \| Size M \| Qty 2/);
  assert.match(message, new RegExp(`Order total: ${result.total.toFixed(2)} EGP`));
  for (const personalValue of ["Test Customer", "01012345678", "Cairo", "12 Test Street, Cairo"]) {
    assert.equal(message.includes(personalValue), false);
  }
});

test("checkout calculates shipping with the current configured fees and governorates", { skip: skipReason }, async () => {
  await activeDb.collection("store_settings").insertOne({
    _id: "store",
    shipping: { standardFee: 42, specialFee: 88, specialGovernorates: ["Cairo"] },
    checkoutEnabled: true,
  });
  const product = await addProduct(2);
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
  const result = await response.json();
  assert.equal(response.status, 201);
  assert.equal(result.shippingFee, 88);
  assert.equal(result.total, result.productsSubtotal + 88);
  const order = await activeDb.collection("orders").findOne({ orderNumber: result.orderNumber });
  assert.equal(order.shippingFee, 88);
});

test("checkout applies the Ismailia fee and canonicalizes its Arabic label", { skip: skipReason }, async () => {
  const product = await addProduct(2);
  const response = await placeOrder(
    [{ productId: String(product._id), size: "M", quantity: 1 }],
    undefined,
    testRecoveryKey,
    { governorate: "الإسماعيلية" },
  );
  const result = await response.json();
  assert.equal(response.status, 201);
  assert.equal(result.shippingFee, 30);
  assert.equal(result.total, result.productsSubtotal + 30);
  const order = await activeDb.collection("orders").findOne({ orderNumber: result.orderNumber });
  assert.equal(order.shippingFee, 30);
  assert.equal(order.customer.governorate, "Ismailia");
});

test("client cannot override server-calculated shipping", { skip: skipReason }, async () => {
  const product = await addProduct(2);
  const request = requestFor([{ productId: String(product._id), size: "M", quantity: 1 }]);
  const body = await request.json();
  const response = await checkout(new Request(request.url, {
    method: "POST",
    headers: request.headers,
    body: JSON.stringify({ ...body, shippingFee: 0 }),
  }));
  assert.equal(response.status, 400);
  assert.equal(await stockOf(product._id), 2);
  assert.equal(await activeDb.collection("orders").countDocuments(), 0);
});

test("incomplete legacy settings use established defaults", { skip: skipReason }, async () => {
  await activeDb.collection("store_settings").insertOne({ _id: "store", shipping: { standardFee: 41 } });
  const settings = await getStoreSettings();
  assert.equal(settings.shipping.standardFee, 41);
  assert.equal(settings.shipping.specialFee, 120);
  assert.deepEqual(settings.shipping.specialGovernorates, ["Sohag", "Luxor", "Aswan", "Qena", "Matrouh", "New Valley", "North Sinai", "South Sinai"]);
  assert.equal(settings.checkoutEnabled, true);
});

test("disabled checkout returns a stable conflict and does not reserve inventory or create an order", { skip: skipReason }, async () => {
  await activeDb.collection("store_settings").insertOne({ _id: "store", checkoutEnabled: false });
  const product = await addProduct(3);
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 2 }]);
  const result = await response.json();
  assert.equal(response.status, 409);
  assert.equal(result.code, "CHECKOUT_DISABLED");
  assert.equal(await stockOf(product._id), 3);
  assert.equal(await activeDb.collection("orders").countDocuments(), 0);
});

test("insufficient stock rejects checkout without changing stock or creating an order", { skip: skipReason }, async () => {
  const product = await addProduct(1);
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 2 }]);
  assert.equal(response.status, 409);
  assert.equal(await stockOf(product._id), 1);
  assert.equal(await activeDb.collection("orders").countDocuments(), 0);
});

test("multi-item validation failure leaves every product unchanged", { skip: skipReason }, async () => {
  const available = await addProduct(4, "Available item");
  const unavailable = await addProduct(0, "Unavailable item");
  const response = await placeOrder([
    { productId: String(available._id), size: "M", quantity: 2 },
    { productId: String(unavailable._id), size: "M", quantity: 1 },
  ]);
  assert.equal(response.status, 409);
  assert.equal(await stockOf(available._id), 4);
  assert.equal(await stockOf(unavailable._id), 0);
  assert.equal(await activeDb.collection("orders").countDocuments(), 0);
});

test("a stock update failure after an earlier line rolls back the whole checkout", { skip: skipReason }, async () => {
  const first = await addProduct(3, "First item");
  const second = await addProduct(1, "Second item");
  // The first decrement remains valid; the second would violate this test-only
  // validator after validation has succeeded, forcing a mid-transaction failure.
  await activeDb.command({
    collMod: "products",
    validator: {
      $jsonSchema: {
        bsonType: "object",
        properties: {
          sizes: {
            bsonType: "array",
            items: { bsonType: "object", properties: { quantity: { minimum: 1 } } },
          },
        },
      },
    },
  });
  const response = await placeOrder([
    { productId: String(first._id), size: "M", quantity: 1 },
    { productId: String(second._id), size: "M", quantity: 1 },
  ]);
  assert.equal(response.status, 500);
  assert.equal(await stockOf(first._id), 3);
  assert.equal(await stockOf(second._id), 1);
  assert.equal(await activeDb.collection("orders").countDocuments(), 0);
});

test("concurrent checkouts competing for the last unit allow only one order", { skip: skipReason }, async () => {
  const product = await addProduct(1);
  const cart = [{ productId: String(product._id), size: "M", quantity: 1 }];
  const [first, second] = await Promise.all([placeOrder(cart), placeOrder(cart)]);
  assert.deepEqual([first.status, second.status].sort(), [201, 409]);
  assert.equal(await stockOf(product._id), 0);
  assert.equal(await activeDb.collection("orders").countDocuments(), 1);
});

test("cancellation restores reserved stock and preserves status history", { skip: skipReason }, async () => {
  const product = await addProduct(3);
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 2 }]);
  const order = await response.json();
  const result = await updateOrderStatusInTransaction(activeDb, order.orderNumber, "Cancelled");
  assert.equal(result.kind, "updated");
  assert.equal(await stockOf(product._id), 3);
  const saved = await activeDb.collection("orders").findOne({ orderNumber: order.orderNumber });
  assert.equal(saved.inventoryDeduction.status, "restored");
  assert.equal(saved.statusHistory.at(-1).newStatus, "Cancelled");
});

test("repeated cancellation never restores stock twice", { skip: skipReason }, async () => {
  const product = await addProduct(2);
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
  const order = await response.json();
  const concurrent = await Promise.all([
    updateOrderStatusInTransaction(activeDb, order.orderNumber, "Cancelled"),
    updateOrderStatusInTransaction(activeDb, order.orderNumber, "Cancelled"),
  ]);
  assert.deepEqual(concurrent.map(({ kind }) => kind).sort(), ["unchanged", "updated"]);
  const repeated = await updateOrderStatusInTransaction(activeDb, order.orderNumber, "Cancelled");
  assert.equal(repeated.kind, "unchanged");
  assert.equal(await stockOf(product._id), 2);
  const saved = await activeDb.collection("orders").findOne({ orderNumber: order.orderNumber });
  assert.equal(saved.statusHistory.filter((entry) => entry.newStatus === "Cancelled").length, 1);
});

test("customer cancellation API returns no-store and still enforces order-number/token ownership", { skip: skipReason }, async () => {
  const product = await addProduct(4);
  const firstResponse = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
  const first = await firstResponse.json();
  const secondResponse = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
  const second = await secondResponse.json();

  const substitutedDetail = await accessOrder(
    new Request(`http://localhost/api/orders/access/${second.orderNumber}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessToken: first.accessToken }),
    }),
    { params: Promise.resolve({ orderNumber: second.orderNumber }) },
  );
  assert.equal(substitutedDetail.status, 404);
  assert.equal(substitutedDetail.headers.get("Cache-Control"), "no-store");

  const substitutedList = await accessOrders(new Request("http://localhost/api/orders/access", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credentials: [{ orderNumber: second.orderNumber, accessToken: first.accessToken }] }),
  }));
  assert.deepEqual((await substitutedList.json()).orders, []);
  assert.equal(substitutedList.headers.get("Cache-Control"), "no-store");

  const unauthorizedCancel = await cancelOrder(
    new Request(`http://localhost/api/orders/access/${second.orderNumber}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessToken: first.accessToken }),
    }),
    { params: Promise.resolve({ orderNumber: second.orderNumber }) },
  );
  assert.equal(unauthorizedCancel.status, 404);
  assert.equal(unauthorizedCancel.headers.get("Cache-Control"), "no-store");

  const authorizedCancel = await cancelOrder(
    new Request(`http://localhost/api/orders/access/${second.orderNumber}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessToken: second.accessToken }),
    }),
    { params: Promise.resolve({ orderNumber: second.orderNumber }) },
  );
  assert.equal(authorizedCancel.status, 200);
  assert.equal(authorizedCancel.headers.get("Cache-Control"), "no-store");
});

test("customer access capability cancels only its own eligible order and restores the requested stock", { skip: skipReason }, async () => {
  const product = await addProduct(4);
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 3 }]);
  const created = await response.json();
  const hash = (token) => createHash("sha256").update(token).digest("hex");

  const unauthorized = await updateOrderStatusInTransaction(activeDb, created.orderNumber, "Cancelled", hash(Buffer.alloc(32, 99).toString("base64url")));
  assert.equal(unauthorized.kind, "not_found");
  assert.equal(await stockOf(product._id), 1);

  const cancelled = await updateOrderStatusInTransaction(activeDb, created.orderNumber, "Cancelled", hash(created.accessToken));
  assert.equal(cancelled.kind, "updated");
  assert.equal(await stockOf(product._id), 4);
  const saved = await activeDb.collection("orders").findOne({ orderNumber: created.orderNumber });
  assert.equal(saved.status, "Cancelled");
  assert.equal(saved.statusHistory.at(-1).newStatus, "Cancelled");
  assert.deepEqual(saved.inventoryDeduction, { version: 1, status: "restored", restoredAt: saved.inventoryDeduction.restoredAt });
});

test("manual sale records snapshots and total, deducts only the selected size once, and rejects insufficient stock", { skip: skipReason }, async () => {
  const product = await addProduct(6);
  await activeDb.collection("products").updateOne({ _id: product._id }, { $set: { sizes: [{ size: "M", quantity: 6 }, { size: "L", quantity: 9 }] } });
  const input = { productId: String(product._id), size: "M", quantity: 2, soldPrice: 375, idempotencyKey: "manual-sale-key-0001" };
  const first = await recordManualSale(input, "primary");
  assert.equal(first.replayed, false);
  assert.equal(first.order.total, 750);
  assert.equal(first.order.items[0].unitPrice, 375);
  assert.equal(first.order.items[0].purchaseCostAtOrder, 250);
  assert.equal(await activeDb.collection("products").findOne({ _id: product._id }).then((saved) => saved.sizes.find((size) => size.size === "M").quantity), 4);
  assert.equal(await activeDb.collection("products").findOne({ _id: product._id }).then((saved) => saved.sizes.find((size) => size.size === "L").quantity), 9);
  const replay = await recordManualSale(input, "primary");
  assert.equal(replay.replayed, true);
  assert.equal(await activeDb.collection("orders").countDocuments({ source: "manual" }), 1);
  assert.equal(await activeDb.collection("products").findOne({ _id: product._id }).then((saved) => saved.sizes.find((size) => size.size === "M").quantity), 4);
  await assert.rejects(recordManualSale({ ...input, idempotencyKey: "manual-sale-key-0002", quantity: 5 }, "primary"), /Inventory is no longer available/);
  assert.equal(await activeDb.collection("orders").countDocuments({ source: "manual" }), 1);
  assert.equal(await activeDb.collection("products").findOne({ _id: product._id }).then((saved) => saved.sizes.find((size) => size.size === "M").quantity), 4);
});

test("customer cancellation is rejected for shipped, delivered, and already-cancelled orders", { skip: skipReason }, async () => {
  const product = await addProduct(10);
  for (const status of ["Shipped", "Delivered", "Cancelled"]) {
    const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
    const created = await response.json();
    await activeDb.collection("orders").updateOne({ orderNumber: created.orderNumber }, { $set: { status } });
    const result = await updateOrderStatusInTransaction(
      activeDb,
      created.orderNumber,
      "Cancelled",
      createHash("sha256").update(created.accessToken).digest("hex"),
    );
    assert.equal(result.kind, status === "Cancelled" ? "unchanged" : "invalid_transition");
  }
  assert.equal(await activeDb.collection("orders").countDocuments({ status: "Cancelled" }), 1);
});

test("concurrent customer cancellation and Admin shipment leave one valid status and stock state", { skip: skipReason }, async () => {
  const product = await addProduct(2);
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
  const created = await response.json();
  await activeDb.collection("orders").updateOne({ orderNumber: created.orderNumber }, { $set: { status: "Processing" } });
  const accessHash = createHash("sha256").update(created.accessToken).digest("hex");
  const outcomes = await Promise.all([
    updateOrderStatusInTransaction(activeDb, created.orderNumber, "Cancelled", accessHash),
    updateOrderStatusInTransaction(activeDb, created.orderNumber, "Shipped"),
  ]);
  assert.equal(outcomes.filter((outcome) => outcome.kind === "updated").length, 1);
  const saved = await activeDb.collection("orders").findOne({ orderNumber: created.orderNumber });
  assert.ok(["Cancelled", "Shipped"].includes(saved.status));
  assert.equal(await stockOf(product._id), saved.status === "Cancelled" ? 2 : 1);
});

test("restock failure rolls back cancellation and cancellation does not create cash or delivered profit", { skip: skipReason }, async () => {
  const product = await addProduct(2);
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
  const created = await response.json();
  await activeDb.collection("products").updateOne({ _id: product._id }, { $set: { "sizes.0.quantity": Number.MAX_SAFE_INTEGER } });
  const accessHash = createHash("sha256").update(created.accessToken).digest("hex");
  await assert.rejects(updateOrderStatusInTransaction(activeDb, created.orderNumber, "Cancelled", accessHash), /restored/);
  const saved = await activeDb.collection("orders").findOne({ orderNumber: created.orderNumber });
  assert.equal(saved.status, "Pending");
  assert.equal((await activeDb.collection("products").findOne({ _id: product._id })).sizes[0].quantity, Number.MAX_SAFE_INTEGER);
  assert.equal(await activeDb.collection("orders").countDocuments({ status: "Delivered" }), 0);
  await assert.rejects(collectDeliveredOrder(activeDb, created.orderNumber, "cash-test-admin"), /not_delivered/);
  assert.equal(await activeDb.collection("cash_ledger").countDocuments({ "reference.orderNumber": created.orderNumber }), 0);
});

test("legacy cancellation does not restore stock without a deduction marker", { skip: skipReason }, async () => {
  const product = await addProduct(1);
  await activeDb.collection("orders").insertOne({
    orderNumber: "LEGACY-ORDER-001",
    status: "Pending",
    items: [{ productId: String(product._id), size: "M", quantity: 1 }],
  });
  const result = await updateOrderStatusInTransaction(activeDb, "LEGACY-ORDER-001", "Cancelled");
  assert.equal(result.kind, "updated");
  assert.equal(await stockOf(product._id), 1);
  const saved = await activeDb.collection("orders").findOne({ orderNumber: "LEGACY-ORDER-001" });
  assert.equal(saved.inventoryDeduction, undefined);
});

test("duplicate checkout retry does not deduct stock twice", { skip: skipReason }, async () => {
  const product = await addProduct(3);
  const key = new ObjectId().toHexString();
  const cart = [{ productId: String(product._id), size: "M", quantity: 2 }];
  const first = await placeOrder(cart, key);
  const firstResult = await first.clone().json();
  await activeDb.collection("orders").updateOne(
    { orderNumber: firstResult.orderNumber },
    { $set: { whatsappMessage: "Old message with Test Customer 01012345678 Cairo 12 Test Street, Cairo" } },
  );
  const retry = await placeOrder(cart, key);
  assert.equal(first.status, 201);
  assert.equal(retry.status, 200);
  assert.equal(first.headers.get("Cache-Control"), "no-store");
  assert.equal(retry.headers.get("Cache-Control"), "no-store");
  const retryResult = await retry.json();
  assert.equal(retryResult.duplicate, true);
  assert.equal(retryResult.orderNumber, firstResult.orderNumber);
  assert.equal(retryResult.accessToken, firstResult.accessToken);
  const firstMessage = new URL(firstResult.whatsappUrl).searchParams.get("text");
  const retryMessage = new URL(retryResult.whatsappUrl).searchParams.get("text");
  assert.equal(retryMessage, firstMessage);
  assert.match(retryMessage, new RegExp(firstResult.orderNumber));
  assert.match(retryMessage, /Test jersey \| Size M \| Qty 2/);
  assert.match(retryMessage, new RegExp(`Order total: ${firstResult.total.toFixed(2)} EGP`));
  for (const personalValue of ["Test Customer", "01012345678", "Cairo", "12 Test Street, Cairo"]) {
    assert.equal(retryMessage.includes(personalValue), false);
  }
  assert.equal(await stockOf(product._id), 1);
  assert.equal(await activeDb.collection("orders").countDocuments(), 1);
});

test("same idempotency key with different checkout details returns conflict", { skip: skipReason }, async () => {
  const product = await addProduct(3);
  const key = new ObjectId().toHexString();
  const first = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }], key);
  assert.equal(first.status, 201);
  const conflict = await placeOrder(
    [{ productId: String(product._id), size: "M", quantity: 1 }],
    key,
    testRecoveryKey,
    { fullName: "Different Customer" },
  );
  assert.equal(conflict.status, 409);
  assert.equal(await stockOf(product._id), 2);
  assert.equal(await activeDb.collection("orders").countDocuments(), 1);
});

test("a checkout retry requires its recovery capability and cannot recover another customer's order", { skip: skipReason }, async () => {
  const product = await addProduct(3);
  const key = new ObjectId().toHexString();
  const cart = [{ productId: String(product._id), size: "M", quantity: 1 }];
  const first = await placeOrder(cart, key);
  assert.equal(first.status, 201);
  const wrongCapability = await placeOrder(cart, key, Buffer.alloc(32, 99).toString("base64url"));
  assert.equal(wrongCapability.status, 409);
  const otherCustomerRetry = await placeOrder(cart, key, testRecoveryKey, {
    fullName: "Other Customer",
    phone: "01098765432",
  });
  assert.equal(otherCustomerRetry.status, 409);
  assert.equal(await stockOf(product._id), 2);
  assert.equal(await activeDb.collection("orders").countDocuments(), 1);
});

test("missing encryption configuration fails checkout before stock or order writes", { skip: skipReason }, async () => {
  const product = await addProduct(2);
  const originalKeys = process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS;
  try {
    delete process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS;
    const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
    assert.equal(response.status, 503);
    assert.equal(await stockOf(product._id), 2);
    assert.equal(await activeDb.collection("orders").countDocuments(), 0);
  } finally {
    if (originalKeys === undefined) delete process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS;
    else process.env.ORDER_ACCESS_TOKEN_ENCRYPTION_KEYS = originalKeys;
  }
});

test("failed order insert rolls back stock deduction", { skip: skipReason }, async () => {
  const product = await addProduct(2);
  await activeDb.createCollection("orders", {
    validator: { $jsonSchema: { bsonType: "object", required: ["mustNotBeWritten"] } },
  });
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
  assert.equal(response.status, 500);
  assert.equal(await stockOf(product._id), 2);
  assert.equal(await activeDb.collection("orders").countDocuments(), 0);
});

test("invalid status transitions leave inventory and order status unchanged", { skip: skipReason }, async () => {
  const product = await addProduct(2);
  const response = await placeOrder([{ productId: String(product._id), size: "M", quantity: 1 }]);
  const order = await response.json();
  const result = await updateOrderStatusInTransaction(activeDb, order.orderNumber, "Delivered");
  assert.equal(result.kind, "invalid_transition");
  assert.equal(await stockOf(product._id), 1);
  const saved = await activeDb.collection("orders").findOne({ orderNumber: order.orderNumber });
  assert.equal(saved.status, "Pending");
  assert.equal(saved.statusHistory, undefined);
});
