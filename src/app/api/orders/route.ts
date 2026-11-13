import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { Collection, MongoServerError } from "mongodb";
import { getMongoClient } from "@/lib/mongodb";
import { validateCartForCheckout, type CartValidationIssue, type ValidatedCartLine } from "@/lib/cart-validation";
import { validateOrderCustomer, type ValidatedOrderCustomer } from "@/lib/order-input";
import { calculateShippingFee } from "@/lib/shipping";
import { getStoreSettings } from "@/lib/store-settings";
import { withNoStore } from "@/lib/no-store-response";
import { createWhatsAppOrderMessage } from "@/lib/whatsapp-order-message";
import { roundMoney } from "@/lib/cart";
import { InventoryUnavailableError, reserveInventory } from "@/lib/inventory-transactions";
import type { ProductDocument } from "@/types/product";
import { checkoutRateLimitedResponse, consumeMongoCheckoutRateLimit, readBoundedJson, trustedCheckoutIdentity } from "@/lib/checkout-abuse";
import { checkoutCartIssueCodes, checkoutFailureResponse, checkoutIdentityFailureCode, createCheckoutRequestId } from "@/lib/checkout-diagnostics";
import {
  AccessTokenEncryptionConfigurationError,
  EncryptedAccessTokenError,
  encryptOrderAccessToken,
  decryptOrderAccessToken,
  type EncryptedOrderAccessToken,
} from "@/lib/order-access-encryption";

export const runtime = "nodejs";

type OrderDocument = {
  orderNumber: string;
  customer: ValidatedOrderCustomer;
  items: ValidatedCartLine[];
  productsSubtotal: number;
  shippingFee: number;
  total: number;
  currency: "EGP";
  paymentMethod: "cash_on_delivery";
  whatsappStatus: "not_sent";
  whatsappMessage: string;
  status: "Pending" | "Confirmed" | "Processing" | "Shipped" | "Delivered" | "Cancelled";
  inventoryDeduction?: { version: 1; status: "deducted" | "restored"; restoredAt?: Date };
  accessTokenHash?: string;
  encryptedAccessToken?: EncryptedOrderAccessToken;
  recoveryKeyHash?: string;
  idempotencyKey: string;
  requestHash: string;
  createdAt: Date;
};

function isDuplicateKeyError(error: unknown): error is MongoServerError {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

function transactionUnsupported(error: unknown): boolean {
  return typeof error === "object" && error !== null && (
    ("code" in error && error.code === 20) ||
    ("message" in error && typeof error.message === "string" && /transaction numbers are only allowed|does not support transactions/i.test(error.message))
  );
}

function makeOrderNumber() {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `DRP-${date}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

function requestFingerprint(customer: unknown, cart: unknown) {
  return createHash("sha256").update(JSON.stringify({ customer, cart })).digest("hex");
}

function recoveryKeyHash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function equalHexHash(left: string | undefined, right: string) {
  if (!left || !/^[a-f\d]{64}$/i.test(left)) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

async function responseForExisting(
  collection: Collection<OrderDocument>,
  idempotencyKey: string,
  requestHash: string,
  recoveryKey: string,
  requestId: string,
) {
  const existing = await collection.findOne({ idempotencyKey });
  if (!existing) return null;
  if (existing.requestHash !== requestHash) {
    return checkoutFailureResponse(requestId, "IDEMPOTENCY_CONFLICT", 409, "This order submission key was already used for different details. Refresh checkout to try again.");
  }
  if (!equalHexHash(existing.recoveryKeyHash, recoveryKeyHash(recoveryKey)) || !existing.encryptedAccessToken) {
    return checkoutFailureResponse(requestId, "IDEMPOTENCY_CONFLICT", 409, "This checkout retry cannot be verified. Use saved order access or contact store support.");
  }
  const accessToken = decryptOrderAccessToken(existing.encryptedAccessToken);
  if (!equalHexHash(existing.accessTokenHash, createHash("sha256").update(accessToken).digest("hex"))) {
    throw new EncryptedAccessTokenError();
  }
  const storeSettings = await getStoreSettings();
  const whatsappMessage = createWhatsAppOrderMessage(existing.orderNumber, existing.customer, existing.items, existing.productsSubtotal, existing.shippingFee, existing.total);
  return NextResponse.json({
    success: true,
    duplicate: true,
    orderNumber: existing.orderNumber,
    accessToken,
    whatsappMessage,
    whatsappUrl: `https://wa.me/${storeSettings.contact.whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`,
    productsSubtotal: existing.productsSubtotal,
    shippingFee: existing.shippingFee,
    total: existing.total,
  });
}

async function postOrder(request: Request) {
  const requestId = createCheckoutRequestId();
  try {
    const idempotencyKey = request.headers.get("Idempotency-Key") ?? "";
    if (!/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) {
      return checkoutFailureResponse(requestId, "INVALID_REQUEST", 400, "A valid order submission key is required.");
    }
    const recoveryKey = request.headers.get("Idempotency-Recovery-Key") ?? "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(recoveryKey)) {
      return checkoutFailureResponse(requestId, "INVALID_REQUEST", 400, "A valid checkout recovery key is required.");
    }

    const parsedBody = await readBoundedJson(request);
    if (!parsedBody.ok) {
      return checkoutFailureResponse(requestId, "INVALID_REQUEST", parsedBody.status, parsedBody.status === 413 ? "Checkout request is too large." : "Order details are invalid.");
    }
    const body = parsedBody.value;
    if (!body || typeof body !== "object") {
      return checkoutFailureResponse(requestId, "INVALID_REQUEST", 400, "Order details are invalid.");
    }
    if (Object.keys(body).some((key) => !["customer", "cart"].includes(key))) {
      return checkoutFailureResponse(requestId, "INVALID_REQUEST", 400, "Order details are invalid.");
    }
    const payload = body as { customer?: unknown; cart?: unknown };
    const customerResult = validateOrderCustomer(payload.customer);
    if (!customerResult.valid) {
      return checkoutFailureResponse(requestId, "INVALID_REQUEST", 400, "Please correct the customer information.", { fieldErrors: customerResult.fieldErrors });
    }

    const cart = payload.cart;
    const fingerprint = requestFingerprint(customerResult.customer, cart);
    const dbName = process.env.MONGODB_DB;
    if (!dbName) return checkoutFailureResponse(requestId, "CHECKOUT_CONFIGURATION_UNAVAILABLE", 500, "Order service is not configured.");

    const mongo = await getMongoClient();
    const collection = mongo.db(dbName).collection<OrderDocument>("orders");
    await Promise.all([
      collection.createIndex({ idempotencyKey: 1 }, { unique: true, sparse: true, name: "order_idempotency_key_unique" }),
      collection.createIndex({ orderNumber: 1 }, { unique: true, name: "order_number_unique" }),
    ]);

    const prior = await responseForExisting(collection, idempotencyKey, fingerprint, recoveryKey, requestId);
    if (prior) return prior;

    const identity = trustedCheckoutIdentity(request);
    if (!identity) {
      return checkoutFailureResponse(requestId, checkoutIdentityFailureCode(), 503, "Checkout is temporarily unavailable. Please try again.");
    }
    try {
      const rate = await consumeMongoCheckoutRateLimit(identity);
      if (!rate.allowed) {
        const limited = checkoutRateLimitedResponse(rate.retryAfter);
        return checkoutFailureResponse(requestId, "RATE_LIMITED", 429, "Too many checkout attempts. Please try again shortly.", { headers: limited.headers });
      }
    } catch {
      return checkoutFailureResponse(requestId, "RATE_LIMIT_STORE_UNAVAILABLE", 503, "Checkout is temporarily unavailable. Please try again.");
    }

    const storeSettings = await getStoreSettings();
    if (!storeSettings.checkoutEnabled) {
      return checkoutFailureResponse(requestId, "CHECKOUT_DISABLED", 409, "Checkout is temporarily unavailable. Please contact the store for assistance.");
    }

    const shippingFee = calculateShippingFee(customerResult.customer.governorate, storeSettings.shipping);
    if (shippingFee === null) {
      return checkoutFailureResponse(requestId, "INVALID_REQUEST", 400, "Select a valid governorate.", { fieldErrors: { governorate: "Select a valid governorate." } });
    }

    const accessToken = randomBytes(32).toString("base64url");
    const encryptedAccessToken = encryptOrderAccessToken(accessToken);
    const storedRecoveryKeyHash = recoveryKeyHash(recoveryKey);
    const products = mongo.db(dbName).collection<ProductDocument>("products");
    const session = mongo.startSession();
    let outcome:
      | { kind: "created"; order: OrderDocument }
      | { kind: "existing"; order: OrderDocument }
      | { kind: "conflict" }
      | { kind: "invalid_cart"; issues: CartValidationIssue[] }
      | undefined;
    try {
      await session.withTransaction(async () => {
        // The callback can be retried by the driver after transient write conflicts.
        outcome = undefined;
        const existing = await collection.findOne({ idempotencyKey }, { session });
        if (existing) {
          outcome = existing.requestHash === fingerprint
            ? { kind: "existing", order: existing }
            : { kind: "conflict" };
          return;
        }

        // Product validation reads, conditional stock updates, and the order insert
        // all share this transaction snapshot and session.
        const cartResult = await validateCartForCheckout(cart, session);
        if (!cartResult.valid) {
          outcome = { kind: "invalid_cart", issues: cartResult.issues };
          return;
        }

        await reserveInventory(products, cartResult.items, session);
        const items: ValidatedCartLine[] = cartResult.items;
        const productsSubtotal = roundMoney(cartResult.subtotal);
        const total = roundMoney(productsSubtotal + shippingFee);
        const partialOrder = {
          orderNumber: makeOrderNumber(),
          customer: customerResult.customer,
          items,
          productsSubtotal,
          shippingFee,
          total,
          currency: "EGP" as const,
          paymentMethod: "cash_on_delivery" as const,
          whatsappStatus: "not_sent" as const,
          status: "Pending" as const,
          inventoryDeduction: { version: 1 as const, status: "deducted" as const },
          accessTokenHash: createHash("sha256").update(accessToken).digest("hex"),
          encryptedAccessToken,
          recoveryKeyHash: storedRecoveryKeyHash,
          idempotencyKey,
          requestHash: fingerprint,
          createdAt: new Date(),
        };
        const order: OrderDocument = {
          ...partialOrder,
          whatsappMessage: createWhatsAppOrderMessage(partialOrder.orderNumber, partialOrder.customer, partialOrder.items, partialOrder.productsSubtotal, partialOrder.shippingFee, partialOrder.total),
        };
        await collection.insertOne(order, { session });
        outcome = { kind: "created", order };
      }, {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary",
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await responseForExisting(collection, idempotencyKey, fingerprint, recoveryKey, requestId);
        if (duplicate) return duplicate;
      }
      if (error instanceof InventoryUnavailableError) {
        return checkoutFailureResponse(requestId, "INVENTORY_RESERVATION_FAILED", 409, "Some cart items are unavailable or have changed.");
      }
      throw error;
    } finally {
      await session.endSession();
    }

    if (!outcome) throw new Error("Checkout transaction did not complete");
    if (outcome.kind === "conflict") {
      return checkoutFailureResponse(requestId, "IDEMPOTENCY_CONFLICT", 409, "This order submission key was already used for different details. Refresh checkout to try again.");
    }
    if (outcome.kind === "invalid_cart") {
      const issueCodes = checkoutCartIssueCodes(outcome.issues);
      return checkoutFailureResponse(requestId, issueCodes[0] ?? "INVALID_REQUEST", 409, "Some cart items are unavailable or have changed.", { reasonCodes: issueCodes });
    }
    const order = outcome.order;
    if (outcome.kind === "existing") {
      const duplicate = await responseForExisting(collection, idempotencyKey, fingerprint, recoveryKey, requestId);
      if (duplicate) return duplicate;
      return checkoutFailureResponse(requestId, "UNKNOWN_CHECKOUT_ERROR", 500, "We could not save your order. Please try again.");
    }

    return NextResponse.json({
      success: true,
      orderNumber: order.orderNumber,
      whatsappMessage: order.whatsappMessage,
      whatsappUrl: `https://wa.me/${storeSettings.contact.whatsappNumber}?text=${encodeURIComponent(order.whatsappMessage)}`,
      accessToken,
      productsSubtotal: order.productsSubtotal,
      shippingFee,
      total: order.total,
    }, { status: 201 });
  } catch (error) {
    if (error instanceof AccessTokenEncryptionConfigurationError) {
      const reasonCode = error.issue === "keyring_missing"
        ? "ORDER_ACCESS_KEYRING_MISSING"
        : error.issue === "active_key_id_missing"
          ? "ORDER_ACCESS_ACTIVE_KEY_ID_MISSING"
          : error.issue === "historical_key_missing"
            ? "ORDER_ACCESS_HISTORICAL_KEY_MISSING"
            : error.issue === "active_key_not_in_keyring"
              ? "ORDER_ACCESS_ACTIVE_KEY_INVALID"
              : "ORDER_ACCESS_KEYRING_INVALID";
      return checkoutFailureResponse(requestId, reasonCode, 503, "Order access recovery is not configured. Please contact store support.");
    }
    if (error instanceof EncryptedAccessTokenError) {
      return checkoutFailureResponse(requestId, "ORDER_ACCESS_CREDENTIAL_INVALID", 503, "Order access recovery is temporarily unavailable.");
    }
    if (transactionUnsupported(error)) {
      return checkoutFailureResponse(requestId, "TRANSACTION_UNAVAILABLE", 503, "Order storage requires MongoDB transaction support; no order was created.");
    }
    return checkoutFailureResponse(requestId, "UNKNOWN_CHECKOUT_ERROR", 500, "We could not save your order. Please try again.");
  }
}

export const POST = withNoStore(postOrder);
