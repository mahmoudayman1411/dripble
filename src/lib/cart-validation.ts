import "server-only";

import { ObjectId, type ClientSession } from "mongodb";
import { getMongoClient } from "@/lib/mongodb";
import type { ProductDocument, ProductSize } from "@/types/product";
import { normalizeSizeLabel, roundMoney } from "@/lib/cart";

export interface CartRequestLine {
  productId: string;
  size: string;
  quantity: number;
}

export interface ValidatedCartLine extends CartRequestLine {
  /** Exact database size label used for guarded inventory updates. */
  inventorySize: string;
  name: string;
  unitPrice: number;
  purchaseCostAtOrder: number;
  lineTotal: number;
  availableStock: number;
}

export interface CartValidationIssue {
  productId?: string;
  size?: string;
  message: string;
  reason: string;
}

function issue(reason: string, message: string, productId?: string, size?: string): CartValidationIssue {
  return { reason, message, ...(productId ? { productId } : {}), ...(size !== undefined ? { size } : {}) };
}

export type CartValidationResult =
  | { valid: true; items: ValidatedCartLine[]; subtotal: number; issues: [] }
  | { valid: false; items: []; subtotal: 0; issues: CartValidationIssue[] };

/** Revalidates guest cart input against current active MongoDB products. */
export async function validateCartForCheckout(input: unknown, session?: ClientSession): Promise<CartValidationResult> {
  if (!Array.isArray(input) || input.length === 0) {
    return { valid: false, items: [], subtotal: 0, issues: [issue("empty_cart", "Cart must contain at least one item.")] };
  }
  if (input.length > 100) {
    return { valid: false, items: [], subtotal: 0, issues: [issue("too_many_lines", "Cart contains too many line items.")] };
  }

  const issues: CartValidationIssue[] = [];
  const requested = new Map<string, CartRequestLine>();
  const productIds = new Map<string, ObjectId>();

  for (const candidate of input) {
    if (!candidate || typeof candidate !== "object") {
      issues.push(issue("invalid_line", "Cart item is invalid."));
      continue;
    }
    const line = candidate as Partial<CartRequestLine>;
    if (typeof line.productId !== "string" || !ObjectId.isValid(line.productId)) {
      issues.push(issue("invalid_product_id", "Cart item has an invalid product ID."));
      continue;
    }
    if (typeof line.size !== "string" || !line.size.trim() || line.size.length > 40) {
      issues.push(issue("invalid_size", "Select a valid product size.", line.productId));
      continue;
    }
    if (!Number.isSafeInteger(line.quantity) || (line.quantity ?? 0) <= 0) {
      issues.push(issue("invalid_quantity", "Quantity must be a positive whole number.", line.productId, line.size));
      continue;
    }
    const quantity = line.quantity as number;

    const productId = line.productId.toLowerCase();
    productIds.set(productId, new ObjectId(line.productId));
    const normalizedSize = normalizeSizeLabel(line.size);
    if (!normalizedSize) {
      issues.push(issue("invalid_size", "Select a valid product size.", productId, line.size));
      continue;
    }
    const key = `${productId}:${normalizedSize}`;
    const previous = requested.get(key);
    const totalQuantity = (previous?.quantity ?? 0) + quantity;
    if (!Number.isSafeInteger(totalQuantity) || totalQuantity > 50) {
      issues.push(issue("quantity_overflow", "Quantity cannot exceed 50 per item.", productId, line.size));
      continue;
    }
    requested.set(key, {
      productId,
      size: line.size,
      quantity: totalQuantity,
    });
  }

  if (issues.length > 0) return { valid: false, items: [], subtotal: 0, issues };

  const databaseName = process.env.MONGODB_DB;
  if (!databaseName) {
    return { valid: false, items: [], subtotal: 0, issues: [issue("product_service_unconfigured", "Product service is not configured.")] };
  }

  const client = await getMongoClient();
  const products = await client.db(databaseName)
    .collection<ProductDocument>("products")
    .find(
      { _id: { $in: Array.from(productIds.values()) } },
      session ? { session } : {},
    )
    .toArray();
  const productsById = new Map(products.map((product) => [String(product._id).toLowerCase(), product]));
  const validated: ValidatedCartLine[] = [];

  for (const line of requested.values()) {
    const product = productsById.get(line.productId);
    if (!product) {
      issues.push(issue("product_not_found", "Product is unavailable.", line.productId, line.size));
      continue;
    }
    if (product.isActive !== true) {
      issues.push(issue("product_inactive", "Product is unavailable.", line.productId, line.size));
      continue;
    }

    if (!Array.isArray(product.sizes)) {
      issues.push(issue("size_inventory_missing", "Product size inventory is unavailable.", line.productId, line.size));
      continue;
    }
    const selectedSize: ProductSize | undefined = product.sizes.find((option) => normalizeSizeLabel(option.size) === normalizeSizeLabel(line.size));
    if (!selectedSize) {
      issues.push(issue("size_not_found", "Selected size is not available for this product.", line.productId, line.size));
      continue;
    }
    if (!Number.isSafeInteger(selectedSize.quantity) || selectedSize.quantity < 0) {
      issues.push(issue("invalid_size_inventory", "Current size inventory is invalid.", line.productId, line.size));
      continue;
    }
    if (line.quantity > selectedSize.quantity) {
      issues.push(issue("insufficient_size_stock", `Only ${selectedSize.quantity} item(s) are in stock for this size.`, line.productId, line.size));
      continue;
    }

    if (typeof product.price !== "number" || !Number.isFinite(product.price) || product.price <= 0) {
      issues.push(issue("invalid_product_price", "Current product price is invalid.", line.productId, line.size));
      continue;
    }
    const unitPrice = product.hasOffer ? product.offerPrice : product.price;
    if (typeof unitPrice !== "number" || !Number.isFinite(unitPrice) || unitPrice <= 0 || (product.hasOffer && unitPrice >= product.price)) {
      issues.push(issue("invalid_product_offer", "Current product offer is invalid.", line.productId, line.size));
      continue;
    }

    if (typeof product.purchaseCost !== "number" || !Number.isFinite(product.purchaseCost) || product.purchaseCost < 0) {
      issues.push(issue("purchase_cost_unconfigured", "Product purchase cost is not configured.", line.productId, line.size));
      continue;
    }

    const lineTotal = roundMoney(unitPrice * line.quantity);
    if (!Number.isFinite(lineTotal)) {
      issues.push(issue("invalid_line_total", "Cart line total is invalid.", line.productId, line.size));
      continue;
    }

    validated.push({
      ...line,
      inventorySize: selectedSize.size,
      name: product.name,
      unitPrice,
      purchaseCostAtOrder: product.purchaseCost,
      lineTotal,
      availableStock: selectedSize.quantity,
    });
  }

  if (issues.length > 0) return { valid: false, items: [], subtotal: 0, issues };

  return {
    valid: true,
    items: validated,
    subtotal: roundMoney(validated.reduce((sum, line) => sum + line.lineTotal, 0)),
    issues: [],
  };
}
