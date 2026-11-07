import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { ObjectId } from "mongodb";

const uri = process.env.MONGODB_TEST_URI;
const dbName = "dripble_cash_test";
const skip = uri ? false : "Set MONGODB_TEST_URI to a disposable transaction-capable MongoDB replica set; tests use only dripble_cash_test.";
let client; let db; let ledgerOps; let collectionPost;

before(async () => {
  if (!uri) return;
  const databaseInUri = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(uri)?.[1];
  if (databaseInUri !== dbName) throw new Error("MONGODB_TEST_URI must explicitly target the dedicated dripble_cash_test database.");
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DB = dbName;
  const mod = await import("../src/lib/mongodb.ts");
  client = await mod.getMongoClient();
  db = client.db(dbName);
  ledgerOps = await import("../src/lib/cash-ledger.ts");
  ({ POST: collectionPost } = await import("../src/app/api/admin/orders/[orderNumber]/collection/route.ts"));
});

beforeEach(async () => {
  if (!db) return;
  await db.collection("cash_ledger").deleteMany({ actor: /^cash-test-/ });
  await db.collection("orders").deleteMany({ cashTest: true });
});

after(async () => { if (client) await client.close(); });

const entry = (type, amountCents, direction, key) => ({ type, amountCents, direction, description: type, createdAt: new Date(), actor: "cash-integration-test", idempotencyKey: key });
const balance = async () => (await ledgerOps.readCashSummary(db)).balanceCents;

test("Delivered COD collection uses discounted product subtotal only and exactly once under concurrency", { skip }, async () => {
  const orderNumber = `CASH-${new ObjectId()}`;
  await db.collection("orders").insertOne({ orderNumber, cashTest: true, status: "Delivered", paymentMethod: "cash_on_delivery", productsSubtotal: 800, shippingFee: 150, total: 950 });
  const outcomes = await Promise.allSettled([
    ledgerOps.collectDeliveredOrder(db, orderNumber, "cash-test-admin"),
    ledgerOps.collectDeliveredOrder(db, orderNumber, "cash-test-admin"),
  ]);
  assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(await db.collection("cash_ledger").countDocuments({ "reference.orderNumber": orderNumber }), 1);
  assert.equal((await db.collection("cash_ledger").findOne({ "reference.orderNumber": orderNumber })).amountCents, 80000);
  assert.equal(await balance(), 80000);
  const order = await db.collection("orders").findOne({ orderNumber });
  assert.equal(order.collection.status, "Collected");
  assert.equal(order.paymentMethod, "cash_on_delivery");
  await assert.rejects(ledgerOps.collectDeliveredOrder(db, orderNumber, "cash-test-admin"), /already_collected/);
  assert.equal(await db.collection("cash_ledger").countDocuments({ "reference.orderNumber": orderNumber }), 1);
});

test("non-Delivered collection is rejected and unauthorized API request cannot mutate", { skip }, async () => {
  const orderNumber = `CASH-${new ObjectId()}`;
  await db.collection("orders").insertOne({ orderNumber, cashTest: true, status: "Shipped", productsSubtotal: 500, shippingFee: 100 });
  await assert.rejects(ledgerOps.collectDeliveredOrder(db, orderNumber, "cash-test-admin"), /not_delivered/);
  const response = await collectionPost(new Request(`http://localhost/api/admin/orders/${orderNumber}/collection`, { method: "POST" }), { params: Promise.resolve({ orderNumber }) });
  assert.equal(response.status, 401);
  assert.equal(await db.collection("cash_ledger").countDocuments(), 0);
  assert.equal((await db.collection("orders").findOne({ orderNumber })).collection, undefined);
});

test("concurrent outflows serialize and cannot overspend the 100 balance", { skip }, async () => {
  await ledgerOps.recordCashMovement(db, { ...entry("opening_balance", 10000, "in", `open-${new ObjectId()}`), actor: "cash-test-admin" });
  const outcomes = await Promise.allSettled([
    ledgerOps.recordCashMovement(db, { ...entry("withdrawal", 8000, "out", `w1-${new ObjectId()}`), actor: "cash-test-admin" }),
    ledgerOps.recordCashMovement(db, { ...entry("withdrawal", 8000, "out", `w2-${new ObjectId()}`), actor: "cash-test-admin" }),
  ]);
  assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter((item) => item.status === "rejected" && item.reason.reason === "insufficient_funds").length, 1);
  assert.equal(await balance(), 2000);
  assert.equal(await db.collection("cash_ledger").countDocuments({ type: "withdrawal" }), 1);
});

test("opening balance and idempotency are protected; valid adjustment preserves history", { skip }, async () => {
  const open = { ...entry("opening_balance", 10000, "in", `open-${new ObjectId()}`), actor: "cash-test-admin" };
  const results = await Promise.allSettled([ledgerOps.recordCashMovement(db, open), ledgerOps.recordCashMovement(db, { ...open, idempotencyKey: `open2-${new ObjectId()}` })]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(results.filter((x) => x.status === "rejected" && x.reason.reason === "opening_exists").length, 1);
  const adjust = entry("manual_adjustment", 250, "out", `adj-${new ObjectId()}`);
  adjust.notes = "Correction reason";
  adjust.actor = "cash-test-admin";
  await ledgerOps.recordCashMovement(db, adjust);
  await assert.rejects(ledgerOps.recordCashMovement(db, adjust), /duplicate_request/);
  assert.equal(await balance(), 9750);
  assert.equal(await db.collection("cash_ledger").countDocuments(), 2);
});

test("ledger insert failure rolls back order collection state and ledger movement", { skip }, async () => {
  const orderNumber = `CASH-${new ObjectId()}`;
  await db.collection("orders").insertOne({ orderNumber, cashTest: true, status: "Delivered", productsSubtotal: 700, shippingFee: 200 });
  await db.command({ collMod: "cash_ledger", validator: { $jsonSchema: { bsonType: "object", properties: { type: { enum: ["unrelated"] } } } }, validationLevel: "strict", validationAction: "error" });
  try {
    await assert.rejects(ledgerOps.collectDeliveredOrder(db, orderNumber, "primary"));
    assert.equal((await db.collection("orders").findOne({ orderNumber })).collection, undefined);
    assert.equal(await db.collection("cash_ledger").countDocuments(), 0);
  } finally {
    await db.command({ collMod: "cash_ledger", validator: {}, validationLevel: "off" });
  }
});
