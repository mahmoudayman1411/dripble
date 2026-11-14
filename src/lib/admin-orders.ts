import "server-only";

import type { ObjectId } from "mongodb";
import { getMongoClient } from "@/lib/mongodb";
import { currentOrderStatus, isOrderStatus } from "@/lib/order-status-policy";
export { canTransitionOrderStatus, currentOrderStatus, isOrderStatus, ORDER_STATUSES } from "@/lib/order-status-policy";
export type { OrderStatus } from "@/lib/order-status-policy";

export type AdminOrderDocument = {
  _id?: ObjectId;
  orderNumber?: string;
  source?: "website" | "manual";
  customer?: { fullName?: string; phone?: string; governorate?: string; governorateLabel?: string; address?: string };
  shippingAddress?: { details?: string; phone?: string; city?: string; postalCode?: string };
  items?: unknown[];
  productsSubtotal?: unknown;
  shippingFee?: unknown;
  total?: unknown;
  currency?: string;
  paymentMethod?: string;
  whatsappStatus?: string;
  whatsappMessage?: string;
  status?: string | null;
  statusHistory?: unknown;
  collection?: { status?: string; collectedAt?: Date; collectedBy?: string };
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
  accessTokenHash?: string;
  idempotencyKey?: string;
  requestHash?: string;
  [key: string]: unknown;
};

const globalIndexes = globalThis as typeof globalThis & { _adminOrderIndexesPromise?: Promise<void> };

export function getOrdersCollection() {
  const databaseName = process.env.MONGODB_DB;
  if (!databaseName) throw new Error("Order database is not configured");
  return getMongoClient().then((client) => client.db(databaseName).collection<AdminOrderDocument>("orders"));
}

/** Create admin query indexes at most once per server process. */
export async function ensureAdminOrderIndexes() {
  if (!globalIndexes._adminOrderIndexesPromise) {
    globalIndexes._adminOrderIndexesPromise = getOrdersCollection().then(async (orders) => {
      await Promise.all([
        orders.createIndex({ createdAt: -1, _id: -1 }, { name: "admin_orders_created_desc" }),
        orders.createIndex({ status: 1, createdAt: -1, _id: -1 }, { name: "admin_orders_status_created_desc" }),
      ]);
    });
  }
  try {
    await globalIndexes._adminOrderIndexesPromise;
  } catch (error) {
    globalIndexes._adminOrderIndexesPromise = undefined;
    throw error;
  }
}

function validDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function finiteAmount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function serializeCustomer(order: AdminOrderDocument) {
  const customer = order.customer;
  const legacy = order.shippingAddress;
  if (!customer && !legacy) return null;
  return {
    fullName: customer?.fullName ?? "",
    phone: customer?.phone ?? legacy?.phone ?? "",
    governorate: customer?.governorate ?? legacy?.city ?? "",
    governorateLabel: customer?.governorateLabel ?? legacy?.city ?? "",
    address: customer?.address ?? legacy?.details ?? "",
    postalCode: legacy?.postalCode ?? "",
  };
}

function serializeItem(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const productId = item.productId ?? item._id;
  return {
    productId: productId == null ? null : String(productId),
    name: typeof item.name === "string" ? item.name : "Product",
    size: typeof item.size === "string" ? item.size : "",
    quantity: Number.isSafeInteger(item.quantity) && (item.quantity as number) >= 0 ? item.quantity : 0,
    unitPrice: finiteAmount(item.unitPrice ?? item.price),
    lineTotal: finiteAmount(item.lineTotal),
    availableStock: Number.isSafeInteger(item.availableStock) && (item.availableStock as number) >= 0 ? item.availableStock : null,
  };
}

function serializeHistory(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    if (!isOrderStatus(item.newStatus)) return [];
    return [{
      previousStatus: isOrderStatus(item.previousStatus) ? item.previousStatus : null,
      newStatus: item.newStatus,
      changedAt: validDate(item.changedAt instanceof Date || typeof item.changedAt === "string" ? item.changedAt : null),
    }];
  });
}

/** Explicit allow-list serializer. Never returns Mongo IDs, tokens, or idempotency fields. */
export function serializeAdminOrder(order: AdminOrderDocument) {
  const status = currentOrderStatus(order.status);
  return {
    orderNumber: order.orderNumber ?? "",
    source: order.source === "manual" ? "manual" : "website",
    customer: serializeCustomer(order),
    items: (Array.isArray(order.items) ? order.items : []).map(serializeItem).filter((item) => item !== null),
    productsSubtotal: finiteAmount(order.productsSubtotal),
    shippingFee: finiteAmount(order.shippingFee),
    total: finiteAmount(order.total),
    currency: typeof order.currency === "string" ? order.currency : "EGP",
    paymentMethod: typeof order.paymentMethod === "string" ? order.paymentMethod : "cash_on_delivery",
    whatsappStatus: typeof order.whatsappStatus === "string" ? order.whatsappStatus : "not_sent",
    status: status ?? "Unknown",
    collection: order.collection?.status === "Collected" ? { status: "Collected", collectedAt: validDate(order.collection.collectedAt), collectedBy: order.collection.collectedBy ?? "" } : null,
    statusHistory: serializeHistory(order.statusHistory),
    createdAt: validDate(order.createdAt),
    updatedAt: validDate(order.updatedAt),
  };
}

export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
