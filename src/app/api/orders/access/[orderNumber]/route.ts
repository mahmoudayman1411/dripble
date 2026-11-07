import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getMongoClient } from "@/lib/mongodb";
import { withNoStore } from "@/lib/no-store-response";

export const runtime = "nodejs";

type OrderRecord = {
  orderNumber: string;
  accessTokenHash?: string;
  customer?: { fullName: string; phone: string; governorate: string; governorateLabel: string; address: string };
  items?: { name: string; size: string; quantity: number; unitPrice: number; lineTotal: number }[];
  productsSubtotal?: number;
  shippingFee?: number;
  total?: number;
  status?: string;
  createdAt?: Date;
};

async function postOrderAccess(request: Request, { params }: { params: Promise<{ orderNumber: string }> }) {
  try {
    const { orderNumber } = await params;
    if (!/^DRP-\d{8}-[A-F0-9]{6}$/.test(orderNumber)) {
      return NextResponse.json({ success: false, error: "Order not found or access denied." }, { status: 404 });
    }
    const body: unknown = await request.json();
    const accessToken = body && typeof body === "object" ? (body as { accessToken?: unknown }).accessToken : null;
    if (typeof accessToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(accessToken)) {
      return NextResponse.json({ success: false, error: "Order not found or access denied." }, { status: 404 });
    }
    const dbName = process.env.MONGODB_DB;
    if (!dbName) return NextResponse.json({ success: false, error: "Order access is unavailable." }, { status: 500 });
    const mongo = await getMongoClient();
    const order = await mongo.db(dbName).collection<OrderRecord>("orders").findOne({
      orderNumber,
      accessTokenHash: createHash("sha256").update(accessToken).digest("hex"),
    }, { projection: {
      _id: 0,
      accessTokenHash: 0,
      encryptedAccessToken: 0,
      recoveryKeyHash: 0,
      idempotencyKey: 0,
      requestHash: 0,
      whatsappMessage: 0,
    } });
    if (!order) return NextResponse.json({ success: false, error: "Order not found or access denied." }, { status: 404 });

    return NextResponse.json({
      success: true,
      order: {
        orderNumber: order.orderNumber,
        customer: order.customer ?? null,
        items: (order.items ?? []).map((item) => ({
          name: item.name,
          size: item.size,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
        })),
        productsSubtotal: order.productsSubtotal ?? 0,
        shippingFee: order.shippingFee ?? 0,
        total: order.total ?? 0,
        status: order.status ?? "Pending",
        createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : null,
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: "Order access is temporarily unavailable." }, { status: 500 });
  }
}

export const POST = withNoStore(postOrderAccess);
