import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getMongoClient } from "@/lib/mongodb";
import { withNoStore } from "@/lib/no-store-response";

export const runtime = "nodejs";

type AccessCredential = { orderNumber: string; accessToken: string };
type OrderRecord = {
  orderNumber: string;
  accessTokenHash?: string;
  status?: string;
  createdAt?: Date;
  items?: { name: string; size: string; quantity: number; unitPrice: number; lineTotal: number }[];
  productsSubtotal?: number;
  shippingFee?: number;
  total?: number;
};

function validCredential(value: unknown): value is AccessCredential {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.orderNumber === "string" && /^DRP-\d{8}-[A-F0-9]{6}$/.test(candidate.orderNumber)
    && typeof candidate.accessToken === "string" && /^[A-Za-z0-9_-]{43}$/.test(candidate.accessToken);
}

async function postOrderAccessList(request: Request) {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !Array.isArray((body as { credentials?: unknown }).credentials)) {
      return NextResponse.json({ success: false, error: "Order access is unavailable." }, { status: 401 });
    }
    const credentials = (body as { credentials: unknown[] }).credentials;
    if (credentials.length > 50 || !credentials.every(validCredential)) {
      return NextResponse.json({ success: false, error: "Order access is unavailable." }, { status: 401 });
    }
    if (credentials.length === 0) return NextResponse.json({ success: true, orders: [] });

    const dbName = process.env.MONGODB_DB;
    if (!dbName) return NextResponse.json({ success: false, error: "Order access is unavailable." }, { status: 500 });
    const mongo = await getMongoClient();
    const collection = mongo.db(dbName).collection<OrderRecord>("orders");
    const requests = credentials.map((credential) => ({
      orderNumber: credential.orderNumber,
      tokenHash: createHash("sha256").update(credential.accessToken).digest("hex"),
    }));
    const records = await collection.find({ $or: requests.map((item) => ({ orderNumber: item.orderNumber, accessTokenHash: item.tokenHash })) }, {
      projection: { _id: 0, orderNumber: 1, status: 1, createdAt: 1, items: 1, total: 1 },
    }).toArray();

    const matching = records.filter((order) => requests.some((requestItem) => requestItem.orderNumber === order.orderNumber));
    return NextResponse.json({
      success: true,
      orders: matching.map((order) => ({
        orderNumber: order.orderNumber,
        status: order.status ?? "Pending",
        createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : null,
        items: (order.items ?? []).map(({ name, size, quantity }) => ({ name, size, quantity })),
        total: order.total ?? 0,
      })),
    });
  } catch {
    return NextResponse.json({ success: false, error: "Order access is temporarily unavailable." }, { status: 500 });
  }
}

export const POST = withNoStore(postOrderAccessList);
