import type { Filter } from "mongodb";
import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import {
  ensureAdminProductIndexes,
  getAdminProductsCollection,
  isDuplicateProductSlug,
  serializeAdminProduct,
  validateProductFields,
  type AdminProductDocument,
} from "@/lib/admin-products";
import { PRODUCT_CATEGORIES, PRODUCT_SEASONS, type ProductCategory, type ProductSeason } from "@/types/product";

export const runtime = "nodejs";

function singleParam(params: URLSearchParams, key: string) {
  const values = params.getAll(key);
  if (values.length > 1) throw new Error(`Repeated ${key}`);
  return values[0] ?? null;
}

function parseInteger(value: string | null, fallback: number, max: number, name: string) {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`Invalid ${name}`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > max) throw new Error(`Invalid ${name}`);
  return number;
}

function parseBoolean(value: string | null, name: string) {
  if (value === null) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`Invalid ${name}`);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: Request) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  try {
    const params = new URL(request.url).searchParams;
    const allowedParams = new Set(["page", "limit", "search", "category", "club", "season", "isActive", "featured"]);
    if (Array.from(params.keys()).some((key) => !allowedParams.has(key))) throw new Error("Invalid query parameter");
    const page = parseInteger(singleParam(params, "page"), 1, 100_000, "page");
    const limit = parseInteger(singleParam(params, "limit"), 10, 100, "limit");
    const search = (singleParam(params, "search") ?? "").trim();
    const category = singleParam(params, "category");
    const club = (singleParam(params, "club") ?? "").trim();
    const season = singleParam(params, "season");
    const isActive = parseBoolean(singleParam(params, "isActive"), "isActive");
    const featured = parseBoolean(singleParam(params, "featured"), "featured");
    if (search.length > 100) throw new Error("Search is too long");
    if (category !== null && !PRODUCT_CATEGORIES.includes(category as ProductCategory)) throw new Error("Invalid category");
    if (season !== null && !PRODUCT_SEASONS.includes(season as ProductSeason)) throw new Error("Invalid season");
    if (club.length > 120) throw new Error("Club filter is too long");

    const clauses: Filter<AdminProductDocument>[] = [];
    if (category !== null) clauses.push({ category: category as ProductCategory });
    if (club) clauses.push({ club: new RegExp(`^${escapeRegex(club)}$`, "i") });
    if (season !== null) clauses.push({ season: season as ProductSeason });
    if (isActive !== undefined) clauses.push({ isActive });
    if (featured !== undefined) clauses.push({ featured });
    if (search) {
      const matcher = new RegExp(escapeRegex(search), "i");
      clauses.push({ $or: [{ name: matcher }, { slug: matcher }] });
    }
    const filter: Filter<AdminProductDocument> = clauses.length ? { $and: clauses } : {};

    await ensureAdminProductIndexes();
    const products = await getAdminProductsCollection();
    const [total, records] = await Promise.all([
      products.countDocuments(filter),
      products.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    ]);
    return NextResponse.json({
      success: true,
      data: records.map(serializeAdminProduct),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && /^(Invalid |Repeated |Search is too long|Club filter is too long)/.test(error.message)) {
      return NextResponse.json({ success: false, error: "Invalid product query parameters." }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: "Unable to load products." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, error: "Request body must be valid JSON." }, { status: 400 });
    }
    const validated = validateProductFields(body);
    if (!validated.valid) return NextResponse.json({ success: false, error: validated.error }, { status: 400 });

    await ensureAdminProductIndexes();
    const products = await getAdminProductsCollection();
    const now = new Date();
    const document = { ...validated.data, createdAt: now, updatedAt: now };
    try {
      const result = await products.insertOne(document);
      const created = await products.findOne({ _id: result.insertedId });
      if (!created) return NextResponse.json({ success: false, error: "Product was created but could not be loaded." }, { status: 500 });
      return NextResponse.json({ success: true, data: serializeAdminProduct(created) }, { status: 201, headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (isDuplicateProductSlug(error)) return NextResponse.json({ success: false, error: "A product with this slug already exists." }, { status: 409 });
      throw error;
    }
  } catch {
    return NextResponse.json({ success: false, error: "Unable to create product." }, { status: 500 });
  }
}
