import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getMongoClient } from "@/lib/mongodb";
import { updateOrderStatusInTransaction } from "@/lib/order-status-transaction";
import { withNoStore } from "@/lib/no-store-response";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ orderNumber: string }> };

function transactionUnsupported(error: unknown): boolean {
  return typeof error === "object" && error !== null && (
    ("code" in error && error.code === 20) ||
    ("message" in error && typeof error.message === "string" && /transaction numbers are only allowed|does not support transactions/i.test(error.message))
  );
}

async function postCancelOrder(request: Request, { params }: RouteContext) {
  const { orderNumber } = await params;
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/.test(orderNumber)) {
    return NextResponse.json({ success: false, error: "Order not found or cannot be cancelled." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "A valid order access credential is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ success: false, error: "A valid order access credential is required." }, { status: 400 });
  }
  const payload = body as Record<string, unknown>;
  if (Object.keys(payload).length !== 1 || typeof payload.accessToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(payload.accessToken)) {
    return NextResponse.json({ success: false, error: "A valid order access credential is required." }, { status: 400 });
  }

  const databaseName = process.env.MONGODB_DB;
  if (!databaseName) return NextResponse.json({ success: false, error: "Order service is temporarily unavailable." }, { status: 503 });

  try {
    const mongo = await getMongoClient();
    const accessTokenHash = createHash("sha256").update(payload.accessToken).digest("hex");
    const result = await updateOrderStatusInTransaction(
      mongo.db(databaseName),
      orderNumber,
      "Cancelled",
      accessTokenHash,
    );

    if (result.kind === "not_found") {
      return NextResponse.json({ success: false, error: "Order not found or cannot be cancelled." }, { status: 404 });
    }
    if (result.kind === "invalid_current_status") {
      return NextResponse.json({ success: false, error: "This order cannot be cancelled in its current status." }, { status: 409 });
    }
    if (result.kind === "invalid_transition" || result.kind === "unchanged") {
      return NextResponse.json({ success: false, error: "This order can no longer be cancelled." }, { status: 409 });
    }
    if (result.kind === "concurrent_change") {
      return NextResponse.json({ success: false, error: "Order status changed at the same time. Refresh and try again." }, { status: 409 });
    }
    return NextResponse.json({ success: true, status: "Cancelled" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (transactionUnsupported(error)) {
      return NextResponse.json({ success: false, error: "Order cancellation requires transaction support; no changes were saved." }, { status: 503 });
    }
    return NextResponse.json({ success: false, error: "Unable to cancel this order. Please try again." }, { status: 500 });
  }
}

export const POST = withNoStore(postCancelOrder);
