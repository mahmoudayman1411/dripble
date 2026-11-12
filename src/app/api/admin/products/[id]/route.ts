import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import {
  ensureAdminProductIndexes,
  getAdminProductsCollection,
  isDuplicateProductSlug,
  isSupportedProductField,
  serializeAdminProduct,
  validateProductFields,
  type AdminProductFields,
} from "@/lib/admin-products";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

function validId(id: string) {
  return /^[a-f\d]{24}$/i.test(id);
}

export async function GET(_request: Request, { params }: RouteContext) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  const { id } = await params;
  if (!validId(id)) return NextResponse.json({ success: false, error: "Invalid product ID." }, { status: 400 });
  try {
    const products = await getAdminProductsCollection();
    const product = await products.findOne({ _id: new ObjectId(id) });
    if (!product) return NextResponse.json({ success: false, error: "Product not found." }, { status: 404 });
    return NextResponse.json({ success: true, data: serializeAdminProduct(product) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to load product." }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  const { id } = await params;
  if (!validId(id)) return NextResponse.json({ success: false, error: "Invalid product ID." }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ success: false, error: "Product data must be an object." }, { status: 400 });
  }
  const changes = body as Record<string, unknown>;
  const changedFields = Object.keys(changes);
  if (changedFields.length === 0 || changedFields.some((field) => !isSupportedProductField(field))) {
    return NextResponse.json({ success: false, error: "Provide supported product fields to update." }, { status: 400 });
  }

  try {
    await ensureAdminProductIndexes();
    const products = await getAdminProductsCollection();
    const objectId = new ObjectId(id);
    const current = await products.findOne({ _id: objectId });
    if (!current) return NextResponse.json({ success: false, error: "Product not found." }, { status: 404 });

    const base: AdminProductFields = {
      name: current.name,
      slug: current.slug,
      description: current.description,
      category: current.category,
      club: current.club,
      ...(current.season ? { season: current.season } : {}),
      price: current.price,
      ...(current.purchaseCost !== undefined ? { purchaseCost: current.purchaseCost } : {}),
      hasOffer: current.hasOffer,
      offerPrice: current.offerPrice ?? null,
      sizes: Array.isArray(current.sizes) ? current.sizes : [],
      images: Array.isArray(current.images) ? current.images : [],
      featured: current.featured ?? false,
      bestOffer: current.bestOffer ?? false,
      isActive: current.isActive ?? false,
    };
    const validation = validateProductFields({ ...base, ...changes }, {
      allowMissingSeason: !current.season,
      allowMissingPurchaseCost: current.purchaseCost === undefined,
    });
    if (!validation.valid) return NextResponse.json({ success: false, error: validation.error }, { status: 400 });

    const setFields: Partial<AdminProductFields> = {};
    for (const field of changedFields as (keyof AdminProductFields)[]) {
      // Only fields explicitly supplied by the administrator are written.
      Object.assign(setFields, { [field]: validation.data[field] });
    }
    const updatedAt = new Date();
    const updated = await products.findOneAndUpdate(
      { _id: objectId },
      { $set: { ...setFields, updatedAt } },
      { returnDocument: "after" },
    );
    if (!updated) return NextResponse.json({ success: false, error: "Product not found." }, { status: 404 });
    return NextResponse.json({ success: true, data: serializeAdminProduct(updated) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (isDuplicateProductSlug(error)) return NextResponse.json({ success: false, error: "A product with this slug already exists." }, { status: 409 });
    return NextResponse.json({ success: false, error: "Unable to update product." }, { status: 500 });
  }
}
