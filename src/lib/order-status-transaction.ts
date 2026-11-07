import type { Db, ObjectId } from "mongodb";
import { canTransitionOrderStatus, currentOrderStatus, type OrderStatus } from "@/lib/order-status-policy";
import { restoreInventory, type ReservedInventoryLine } from "@/lib/inventory-transactions";
import type { ProductDocument } from "@/types/product";

type TransactionOrder = {
  _id?: ObjectId;
  orderNumber: string;
  status?: string | null;
  statusHistory?: unknown;
  items?: unknown[];
  inventoryDeduction?: { version: 1; status: "deducted" | "restored"; restoredAt?: Date };
  [key: string]: unknown;
};

export type OrderStatusTransactionResult =
  | { kind: "not_found" }
  | { kind: "invalid_current_status" }
  | { kind: "invalid_transition"; currentStatus: OrderStatus; requestedStatus: OrderStatus }
  | { kind: "unchanged"; order: TransactionOrder }
  | { kind: "updated"; order: TransactionOrder }
  | { kind: "concurrent_change" };

class ConcurrentOrderStatusError extends Error {}

function reservedLines(order: TransactionOrder): ReservedInventoryLine[] {
  if (!Array.isArray(order.items) || order.items.length === 0) {
    throw new Error("Inventory-deducted order has no restorable items");
  }
  return order.items.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Inventory-deducted order contains an invalid item");
    }
    const item = value as Record<string, unknown>;
    if (
      typeof item.productId !== "string" || !/^[a-f\d]{24}$/i.test(item.productId)
      || typeof item.inventorySize !== "string" || !item.inventorySize
      || !Number.isSafeInteger(item.quantity) || (item.quantity as number) <= 0
    ) {
      throw new Error("Inventory-deducted order contains invalid reservation data");
    }
    return { productId: item.productId, inventorySize: item.inventorySize, quantity: item.quantity as number };
  });
}

/** Updates order status and any cancellation restock in one MongoDB transaction. */
export async function updateOrderStatusInTransaction(
  db: Db,
  orderNumber: string,
  requestedStatus: OrderStatus,
  expectedAccessTokenHash?: string,
): Promise<OrderStatusTransactionResult> {
  const orders = db.collection<TransactionOrder>("orders");
  const products = db.collection<ProductDocument>("products");
  const session = db.client.startSession();
  let outcome: OrderStatusTransactionResult | undefined;

  try {
    await session.withTransaction(async () => {
      outcome = undefined;
      const ownershipFilter = expectedAccessTokenHash ? { accessTokenHash: expectedAccessTokenHash } : {};
      const existing = await orders.findOne({ orderNumber, ...ownershipFilter }, { session });
      if (!existing) {
        outcome = { kind: "not_found" };
        return;
      }
      const previousStatus = currentOrderStatus(existing.status);
      if (!previousStatus) {
        outcome = { kind: "invalid_current_status" };
        return;
      }
      if (previousStatus === requestedStatus) {
        outcome = { kind: "unchanged", order: existing };
        return;
      }
      if (!canTransitionOrderStatus(previousStatus, requestedStatus)) {
        outcome = { kind: "invalid_transition", currentStatus: previousStatus, requestedStatus };
        return;
      }

      const changedAt = new Date();
      const inventoryWasDeducted = existing.inventoryDeduction?.version === 1
        && existing.inventoryDeduction.status === "deducted";
      const restoredMarker = inventoryWasDeducted && requestedStatus === "Cancelled"
        ? { version: 1 as const, status: "restored" as const, restoredAt: changedAt }
        : undefined;

      if (restoredMarker) {
        await restoreInventory(products, reservedLines(existing), session);
      }

      if (!existing._id) throw new Error("Order record has no MongoDB ID");
      const missingLegacyStatus = existing.status == null || existing.status === "";
      const currentStatusFilter = missingLegacyStatus
        ? { $or: [{ status: { $exists: false } }, { status: null }, { status: "" }] }
        : { status: previousStatus };
      const setFields: Record<string, unknown> = {
        status: requestedStatus,
        updatedAt: changedAt,
        statusHistory: {
          $concatArrays: [
            { $cond: [{ $isArray: "$statusHistory" }, "$statusHistory", []] },
            [{ previousStatus, newStatus: requestedStatus, changedAt }],
          ],
        },
      };
      if (restoredMarker) setFields.inventoryDeduction = restoredMarker;

      const updated = await orders.findOneAndUpdate(
        { _id: existing._id, ...currentStatusFilter, ...ownershipFilter },
        [{ $set: setFields }],
        { returnDocument: "after", session },
      );
      if (!updated) throw new ConcurrentOrderStatusError();
      outcome = { kind: "updated", order: updated };
    }, {
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" },
      readPreference: "primary",
    });
  } catch (error) {
    if (error instanceof ConcurrentOrderStatusError) outcome = { kind: "concurrent_change" };
    else throw error;
  } finally {
    await session.endSession();
  }

  if (!outcome) throw new Error("Order status transaction did not complete");
  return outcome;
}
