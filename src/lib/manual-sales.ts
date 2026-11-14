import "server-only";

import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { getMongoClient } from "@/lib/mongodb";
import { getOrdersCollection, type AdminOrderDocument } from "@/lib/admin-orders";
import { InventoryUnavailableError, type ReservedInventoryLine } from "@/lib/inventory-transactions";
import type { ProductDocument } from "@/types/product";

export class ManualSaleConflict extends Error {
  constructor(readonly reason: "not_found" | "invalid" | "insufficient_stock" | "idempotency_conflict") { super(reason); }
}

export function getProductsCollection() {
  const databaseName = process.env.MONGODB_DB;
  if (!databaseName) throw new Error("Product database is not configured");
  return getMongoClient().then((client) => client.db(databaseName).collection<ProductDocument>("products"));
}

export function manualSaleRequestHash(input: { productId: string; size: string; quantity: number; soldPrice: number }) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

export async function recordManualSale(
  input: { productId: string; size: string; quantity: number; soldPrice: number; idempotencyKey: string },
  actor: string,
) {
  if (!ObjectId.isValid(input.productId) || !input.size.trim() || !Number.isSafeInteger(input.quantity) || input.quantity < 1 || !Number.isFinite(input.soldPrice) || input.soldPrice <= 0 || !/^[\w-]{16,100}$/.test(input.idempotencyKey)) throw new ManualSaleConflict("invalid");
  const soldPriceCents = Math.round(input.soldPrice * 100);
  const totalCents = soldPriceCents * input.quantity;
  if (!Number.isSafeInteger(soldPriceCents) || soldPriceCents < 1 || !Number.isSafeInteger(totalCents)) throw new ManualSaleConflict("invalid");
  const client = await getMongoClient();
  const products = await getProductsCollection();
  const orders = await getOrdersCollection();
  await Promise.all([
    orders.createIndex({ idempotencyKey: 1 }, { unique: true, sparse: true, name: "order_idempotency_key_unique" }),
    orders.createIndex({ orderNumber: 1 }, { unique: true, name: "order_number_unique" }),
  ]);
  const idempotencyKey = `manual:${input.idempotencyKey}`;
  const requestHash = manualSaleRequestHash(input);
  const prior = await orders.findOne({ idempotencyKey });
  if (prior) {
    if (prior.requestHash !== requestHash) throw new ManualSaleConflict("idempotency_conflict");
    return { order: prior, replayed: true };
  }
  const session = client.startSession();
  let saved: AdminOrderDocument | null = null;
  try {
    await session.withTransaction(async () => {
      const product = await products.findOne({ _id: new ObjectId(input.productId), isActive: true }, { session });
      if (!product) throw new ManualSaleConflict("not_found");
      const purchaseCostAtOrder = typeof product.purchaseCost === "number" && Number.isFinite(product.purchaseCost) && product.purchaseCost >= 0 ? product.purchaseCost : undefined;
      const size = product.sizes.find((item) => item.size === input.size);
      if (!size || !Number.isSafeInteger(size.quantity) || size.quantity < input.quantity) throw new InventoryUnavailableError({ productId: input.productId, inventorySize: input.size, quantity: input.quantity } satisfies ReservedInventoryLine);
      const now = new Date();
      const orderNumber = `MS-${now.getTime()}-${new ObjectId().toHexString().slice(-6).toUpperCase()}`;
      const lineTotal = totalCents / 100;
      const result = await products.updateOne(
        { _id: new ObjectId(input.productId), isActive: true, sizes: { $elemMatch: { size: input.size, quantity: { $gte: input.quantity } } } },
        { $inc: { "sizes.$.quantity": -input.quantity }, $set: { updatedAt: now } },
        { session },
      );
      if (result.matchedCount !== 1) throw new InventoryUnavailableError({ productId: input.productId, inventorySize: input.size, quantity: input.quantity });
      const order: AdminOrderDocument = {
        orderNumber, source: "manual", items: [{ productId: String(product._id), name: product.name, size: input.size, quantity: input.quantity, unitPrice: soldPriceCents / 100, lineTotal, ...(purchaseCostAtOrder !== undefined ? { purchaseCostAtOrder } : {}) }],
        productsSubtotal: lineTotal, shippingFee: 0, total: lineTotal, currency: "EGP", paymentMethod: "manual", status: "Delivered",
        statusHistory: [{ previousStatus: null, newStatus: "Delivered", changedAt: now }], createdAt: now, updatedAt: now,
        idempotencyKey, requestHash, manualSale: { createdBy: actor },
      };
      await orders.insertOne(order, { session });
      saved = order;
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
  } catch (error) {
    if (error instanceof ManualSaleConflict || error instanceof InventoryUnavailableError) throw error;
    if (isDuplicateKey(error)) {
      const priorAfterRace = await orders.findOne({ idempotencyKey });
      if (priorAfterRace?.requestHash === requestHash) return { order: priorAfterRace, replayed: true };
      if (priorAfterRace) throw new ManualSaleConflict("idempotency_conflict");
    }
    throw error;
  } finally {
    await session.endSession();
  }
  if (!saved) throw new Error("Manual sale transaction did not create an order");
  return { order: saved, replayed: false };
}

function isDuplicateKey(error: unknown) { return typeof error === "object" && error !== null && "code" in error && error.code === 11000; }
