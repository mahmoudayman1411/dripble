import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import { getAdminProductsCollection } from "@/lib/admin-products";
import { InventoryUnavailableError } from "@/lib/inventory-transactions";
import { ManualSaleConflict, recordManualSale } from "@/lib/manual-sales";
import { serializeAdminOrder } from "@/lib/admin-orders";

export const runtime = "nodejs";

export async function GET() {
  const auth = await authorizeAdminApi();
  if (auth.response) return auth.response;
  try {
    const products = await getAdminProductsCollection();
    const records = await products.find({ isActive: true }, { projection: { name: 1, sizes: 1 } }).sort({ name: 1 }).toArray();
    return NextResponse.json({ success: true, data: records.map((product) => ({ id: String(product._id), name: product.name, sizes: product.sizes.map((size) => ({ size: size.size, quantity: size.quantity })) })) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to load products." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeAdminApi();
  if (auth.response) return auth.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: "Request body must be valid JSON." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ success: false, error: "Invalid manual sale." }, { status: 400 });
  const data = body as Record<string, unknown>;
  const keys = Object.keys(data).sort();
  if (keys.join(",") !== "productId,quantity,size,soldPrice") return NextResponse.json({ success: false, error: "Invalid manual sale fields." }, { status: 400 });
  const idempotencyKey = request.headers.get("Idempotency-Key") ?? "";
  try {
    const result = await recordManualSale({ productId: String(data.productId ?? ""), size: String(data.size ?? ""), quantity: data.quantity as number, soldPrice: data.soldPrice as number, idempotencyKey }, auth.session.adminId);
    return NextResponse.json({ success: true, replayed: result.replayed, data: serializeAdminOrder(result.order) }, { status: result.replayed ? 200 : 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof InventoryUnavailableError) return NextResponse.json({ success: false, error: "Insufficient stock for the selected size." }, { status: 409 });
    if (error instanceof ManualSaleConflict) {
      const status = error.reason === "not_found" ? 404 : error.reason === "idempotency_conflict" ? 409 : 400;
      return NextResponse.json({ success: false, error: error.reason === "not_found" ? "Product not found." : error.reason === "idempotency_conflict" ? "This request key was already used for another sale." : "Invalid manual sale." }, { status });
    }
    return NextResponse.json({ success: false, error: "Unable to record manual sale." }, { status: 500 });
  }
}
