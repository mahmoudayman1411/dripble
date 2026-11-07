import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import {
  ensureAdminOrderIndexes,
  getOrdersCollection,
  isOrderStatus,
  serializeAdminOrder,
  type AdminOrderDocument,
} from "@/lib/admin-orders";
import { getMongoClient } from "@/lib/mongodb";
import { updateOrderStatusInTransaction } from "@/lib/order-status-transaction";

export const runtime = "nodejs";

function transactionUnsupported(error: unknown): boolean {
  return typeof error === "object" && error !== null && (
    ("code" in error && error.code === 20) ||
    ("message" in error && typeof error.message === "string" && /transaction numbers are only allowed|does not support transactions/i.test(error.message))
  );
}

type RouteContext = { params: Promise<{ orderNumber: string }> };

function validOrderNumber(value: string) {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/.test(value);
}

export async function GET(_request: Request, { params }: RouteContext) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  try {
    const { orderNumber } = await params;
    if (!validOrderNumber(orderNumber)) return NextResponse.json({ success: false, error: "Order not found." }, { status: 404 });
    await ensureAdminOrderIndexes();
    const orders = await getOrdersCollection();
    const order = await orders.findOne({ orderNumber });
    if (!order) return NextResponse.json({ success: false, error: "Order not found." }, { status: 404 });
    return NextResponse.json({ success: true, data: serializeAdminOrder(order) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to load order." }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  try {
    const { orderNumber } = await params;
    if (!validOrderNumber(orderNumber)) return NextResponse.json({ success: false, error: "Order not found." }, { status: 404 });
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: "Request must contain only a valid status." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: "Request must contain only a valid status." }, { status: 400 });
    }
    const payload = body as Record<string, unknown>;
    if (Object.keys(payload).length !== 1 || !Object.hasOwn(payload, "status") || !isOrderStatus(payload.status)) {
      return NextResponse.json({ success: false, error: "Request must contain only a valid status." }, { status: 400 });
    }
    const requestedStatus = payload.status;
    await ensureAdminOrderIndexes();
    const databaseName = process.env.MONGODB_DB;
    if (!databaseName) return NextResponse.json({ success: false, error: "Order service is not configured." }, { status: 500 });
    const mongo = await getMongoClient();
    const result = await updateOrderStatusInTransaction(mongo.db(databaseName), orderNumber, requestedStatus);
    if (result.kind === "not_found") return NextResponse.json({ success: false, error: "Order not found." }, { status: 404 });
    if (result.kind === "invalid_current_status") return NextResponse.json({ success: false, error: "This order has an unsupported current status." }, { status: 409 });
    if (result.kind === "invalid_transition") {
      return NextResponse.json({ success: false, error: `Order status cannot transition from ${result.currentStatus} to ${result.requestedStatus}.` }, { status: 409 });
    }
    if (result.kind === "concurrent_change") return NextResponse.json({ success: false, error: "Order status changed concurrently. Reload and try again." }, { status: 409 });
    return NextResponse.json({ success: true, data: serializeAdminOrder(result.order as AdminOrderDocument) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (transactionUnsupported(error)) {
      return NextResponse.json({ success: false, error: "Order status storage requires MongoDB transaction support; no status or inventory change was saved." }, { status: 503 });
    }
    if (error instanceof Error && /InventoryRestoreError/.test(error.name)) {
      console.error("Order cancellation restock failed", { reason: error.message });
    }
    return NextResponse.json({ success: false, error: "Unable to update order status." }, { status: 500 });
  }
}
