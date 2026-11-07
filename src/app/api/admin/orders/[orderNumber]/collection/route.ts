import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import { getMongoClient } from "@/lib/mongodb";
import { collectDeliveredOrder, OrderCollectionConflict } from "@/lib/cash-ledger";

export const runtime = "nodejs";
type Context = { params: Promise<{ orderNumber: string }> };

export async function POST(_request: Request, { params }: Context) {
  const auth = await authorizeAdminApi();
  if (auth.response) return auth.response;
  const { orderNumber } = await params;
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/.test(orderNumber)) return NextResponse.json({ success: false, error: "Order not found." }, { status: 404 });
  try {
    const dbName = process.env.MONGODB_DB;
    if (!dbName) throw new Error("Database unavailable");
    const mongo = await getMongoClient();
    await collectDeliveredOrder(mongo.db(dbName), orderNumber, auth.session.adminId);
    return NextResponse.json({ success: true, collected: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OrderCollectionConflict) return NextResponse.json({ success: false, error: error.reason === "not_found" ? "Order not found." : error.reason === "not_delivered" ? "Only Delivered orders can be collected." : "Order has already been collected." }, { status: error.reason === "not_found" ? 404 : 409 });
    if (typeof error === "object" && error !== null && (("code" in error && error.code === 20) || ("message" in error && typeof error.message === "string" && /transaction numbers are only allowed|does not support transactions/i.test(error.message)))) return NextResponse.json({ success: false, error: "Collection requires MongoDB transaction support." }, { status: 503 });
    return NextResponse.json({ success: false, error: "Unable to collect order." }, { status: 500 });
  }
}
