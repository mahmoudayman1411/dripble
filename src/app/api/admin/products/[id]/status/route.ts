import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import { ensureAdminProductIndexes, getAdminProductsCollection, serializeAdminProduct } from "@/lib/admin-products";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) {
    return NextResponse.json({ success: false, error: "Invalid product ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ success: false, error: "Request body must contain isActive." }, { status: 400 });
  }
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).length !== 1 || typeof fields.isActive !== "boolean") {
    return NextResponse.json({ success: false, error: "Request body must contain only a boolean isActive field." }, { status: 400 });
  }

  try {
    await ensureAdminProductIndexes();
    const products = await getAdminProductsCollection();
    const updated = await products.findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: { isActive: fields.isActive, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!updated) return NextResponse.json({ success: false, error: "Product not found." }, { status: 404 });
    return NextResponse.json({ success: true, data: serializeAdminProduct(updated) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to update product status." }, { status: 500 });
  }
}
