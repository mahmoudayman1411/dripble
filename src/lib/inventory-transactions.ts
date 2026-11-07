import { ObjectId, type ClientSession, type Collection } from "mongodb";
import type { ProductDocument } from "@/types/product";

export type ReservedInventoryLine = {
  productId: string;
  inventorySize: string;
  quantity: number;
};

export class InventoryUnavailableError extends Error {
  constructor(line: ReservedInventoryLine) {
    super(`Inventory is no longer available for ${line.productId} size ${line.inventorySize}.`);
    this.name = "InventoryUnavailableError";
  }
}

export class InventoryRestoreError extends Error {
  constructor(line: ReservedInventoryLine) {
    super(`Reserved inventory could not be restored for ${line.productId} size ${line.inventorySize}.`);
    this.name = "InventoryRestoreError";
  }
}

/** Atomically decrements each validated size. The caller owns the transaction. */
export async function reserveInventory(
  products: Collection<ProductDocument>,
  lines: readonly ReservedInventoryLine[],
  session: ClientSession,
) {
  for (const line of lines) {
    const result = await products.updateOne(
      {
        _id: new ObjectId(line.productId),
        isActive: true,
        sizes: { $elemMatch: { size: line.inventorySize, quantity: { $gte: line.quantity } } },
      },
      { $inc: { "sizes.$.quantity": -line.quantity }, $set: { updatedAt: new Date() } },
      { session },
    );
    if (result.matchedCount !== 1) throw new InventoryUnavailableError(line);
  }
}

/** Restores every reserved size or throws so the enclosing transaction aborts. */
export async function restoreInventory(
  products: Collection<ProductDocument>,
  lines: readonly ReservedInventoryLine[],
  session: ClientSession,
) {
  for (const line of lines) {
    const result = await products.updateOne(
      {
        _id: new ObjectId(line.productId),
        sizes: {
          $elemMatch: {
            size: line.inventorySize,
            quantity: { $lte: Number.MAX_SAFE_INTEGER - line.quantity },
          },
        },
      },
      { $inc: { "sizes.$.quantity": line.quantity }, $set: { updatedAt: new Date() } },
      { session },
    );
    if (result.matchedCount !== 1) throw new InventoryRestoreError(line);
  }
}
