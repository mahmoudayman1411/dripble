import type { Db } from "mongodb";

export type CashEntryType = "opening_balance" | "collected_revenue" | "inventory_purchase" | "withdrawal" | "operating_expense" | "manual_adjustment";
export type CashLedgerEntry = {
  type: CashEntryType;
  amountCents: number;
  direction: "in" | "out";
  description: string;
  createdAt: Date;
  actor: string;
  reference?: { kind: "order"; orderNumber: string };
  idempotencyKey?: string;
  notes?: string;
};

export function amountToCents(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 100_000_000) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && Math.abs(value * 100 - cents) < 1e-7 ? cents : null;
}

export async function ensureCashLedger(db: Db) {
  const ledger = db.collection<CashLedgerEntry>("cash_ledger");
  await Promise.all([
    ledger.createIndex({ createdAt: -1, _id: -1 }, { name: "cash_ledger_created_desc" }),
    ledger.createIndex({ idempotencyKey: 1 }, { unique: true, sparse: true, name: "cash_ledger_idempotency_unique" }),
    ledger.createIndex({ "reference.kind": 1, "reference.orderNumber": 1 }, { unique: true, sparse: true, name: "cash_ledger_order_collection_unique" }),
    ledger.createIndex({ type: 1 }, { unique: true, partialFilterExpression: { type: "opening_balance" }, name: "cash_ledger_single_opening_balance" }),
  ]);
  await db.collection<{ _id: string }>("cash_ledger_serialization").updateOne(
    { _id: "cash-account" }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true },
  );
  return ledger;
}

export async function serializeCashAccount(db: Db, session: import("mongodb").ClientSession) {
  const result = await db.collection<{ _id: string; sequence?: number }>("cash_ledger_serialization").updateOne(
    { _id: "cash-account" }, { $inc: { sequence: 1 } }, { session },
  );
  if (result.matchedCount !== 1) throw new Error("Cash account serialization record is missing");
}

export class CashMovementConflict extends Error { constructor(readonly reason: "opening_exists" | "insufficient_funds" | "duplicate_request") { super(reason); } }

export async function recordCashMovement(db: Db, entry: CashLedgerEntry) {
  const ledger = await ensureCashLedger(db);
  const session = db.client.startSession();
  try {
    await session.withTransaction(async () => {
      await serializeCashAccount(db, session);
      if (entry.idempotencyKey) {
        const prior = await ledger.findOne({ idempotencyKey: entry.idempotencyKey }, { session });
        if (prior) throw new CashMovementConflict("duplicate_request");
      }
      if (entry.type === "opening_balance" && await ledger.countDocuments({ type: "opening_balance" }, { session }) > 0) throw new CashMovementConflict("opening_exists");
      if (entry.direction === "out") {
        const rows = await ledger.aggregate<{ balance: number }>([
          { $group: { _id: null, balance: { $sum: { $cond: [{ $eq: ["$direction", "in"] }, "$amountCents", { $multiply: ["$amountCents", -1] }] } } } },
        ], { session }).toArray();
        if (entry.amountCents > (rows[0]?.balance ?? 0)) throw new CashMovementConflict("insufficient_funds");
      }
      await ledger.insertOne(entry, { session });
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
  } finally { await session.endSession(); }
}

export class OrderCollectionConflict extends Error { constructor(readonly reason: "not_found" | "not_delivered" | "already_collected") { super(reason); } }

export async function collectDeliveredOrder(db: Db, orderNumber: string, actor: string) {
  const ledger = await ensureCashLedger(db);
  const session = db.client.startSession();
  try {
    await session.withTransaction(async () => {
      await serializeCashAccount(db, session);
      const orders = db.collection("orders");
      const order = await orders.findOne({ orderNumber }, { session });
      if (!order) throw new OrderCollectionConflict("not_found");
      if (order.status !== "Delivered") throw new OrderCollectionConflict("not_delivered");
      if (order.collection?.status === "Collected") throw new OrderCollectionConflict("already_collected");
      const cents = amountToCents(order.productsSubtotal);
      if (cents === null) throw new Error("Invalid authoritative product subtotal");
      const collectedAt = new Date();
      const updated = await orders.updateOne(
        { _id: order._id, status: "Delivered", "collection.status": { $exists: false } },
        { $set: { collection: { status: "Collected", collectedAt, collectedBy: actor } } }, { session },
      );
      if (updated.modifiedCount !== 1) throw new OrderCollectionConflict("already_collected");
      await ledger.insertOne({ type: "collected_revenue", amountCents: cents, direction: "in", description: `Collected products for order ${orderNumber}`, createdAt: collectedAt, actor, reference: { kind: "order", orderNumber } }, { session });
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
  } finally { await session.endSession(); }
}

export async function readCashSummary(db: Db) {
  const ledger = db.collection<CashLedgerEntry>("cash_ledger");
  const [rows, recent] = await Promise.all([
    ledger.aggregate<{ _id: { type: CashEntryType; direction: "in" | "out" }; cents: number }>([
      { $group: { _id: { type: "$type", direction: "$direction" }, cents: { $sum: "$amountCents" } } },
    ]).toArray(),
    ledger.find({}, { projection: { type: 1, amountCents: 1, direction: 1, description: 1, createdAt: 1, actor: 1, reference: 1 } }).sort({ createdAt: -1, _id: -1 }).limit(15).toArray(),
  ]);
  const total = (predicate: (row: typeof rows[number]) => boolean) => rows.filter(predicate).reduce((sum, row) => sum + row.cents, 0);
  const inflows = total((row) => row._id.direction === "in");
  const outflows = total((row) => row._id.direction === "out");
  return {
    balanceCents: inflows - outflows,
    collectedRevenueCents: total((row) => row._id.type === "collected_revenue"),
    purchasesCents: total((row) => row._id.type === "inventory_purchase"),
    withdrawalsCents: total((row) => row._id.type === "withdrawal"),
    expensesCents: total((row) => row._id.type === "operating_expense"),
    recent,
  };
}

