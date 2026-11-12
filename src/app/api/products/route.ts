import type { Filter } from "mongodb";
import { NextResponse } from "next/server";
import { getMongoClient } from "@/lib/mongodb";
import { serializePublicProduct } from "@/lib/public-product-serialization";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_SEASONS,
  type ProductDocument,
  type ProductCategory,
  type ProductSeason,
  type ProductsApiResponse,
} from "@/types/product";

export const runtime = "nodejs";

function parseBoolean(value: string | null, parameter: string): boolean | undefined {
  if (value === null) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`Invalid ${parameter} filter`);
}

function parsePositiveInteger(value: string | null, fallback: number, parameter: string): number {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`Invalid ${parameter} pagination parameter`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new Error(`Invalid ${parameter} pagination parameter`);
  return parsed;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    let page: number;
    let limit: number;
    try {
      page = parsePositiveInteger(params.get("page"), 1, "page");
      limit = parsePositiveInteger(params.get("limit"), 10, "limit");
      if (limit > 100) throw new Error("Limit exceeds maximum");
    } catch {
      return NextResponse.json({ success: false, error: "Pagination parameters must be positive integers; limit cannot exceed 100." }, { status: 400 });
    }
    const categoryParam = params.get("category");
    if (categoryParam !== null && !PRODUCT_CATEGORIES.includes(categoryParam as ProductCategory)) {
      return NextResponse.json(
        { success: false, error: "Invalid category filter" },
        { status: 400 },
      );
    }

    const seasonParam = params.get("season");
    if (seasonParam !== null && !PRODUCT_SEASONS.includes(seasonParam as ProductSeason)) {
      return NextResponse.json(
        { success: false, error: "Invalid season filter" },
        { status: 400 },
      );
    }

    let featured: boolean | undefined;
    let hasOffer: boolean | undefined;
    let bestOffers: boolean | undefined;
    try {
      featured = parseBoolean(params.get("featured"), "featured");
      hasOffer = parseBoolean(params.get("hasOffer"), "hasOffer");
      bestOffers = parseBoolean(params.get("bestOffers"), "bestOffers");
    } catch {
      return NextResponse.json(
        { success: false, error: "Boolean filters must be true or false" },
        { status: 400 },
      );
    }

    const club = params.get("club")?.trim();
    const search = (params.get("search") ?? params.get("q"))?.trim();
    const filter: Filter<ProductDocument> = { isActive: true };
    if (categoryParam !== null) filter.category = categoryParam as ProductCategory;
    if (seasonParam !== null) filter.season = seasonParam as ProductSeason;
    if (club) filter.club = club;
    if (featured !== undefined) filter.featured = featured;
    if (hasOffer !== undefined) filter.hasOffer = hasOffer;
    if (bestOffers) {
      filter.bestOffer = true;
      filter.hasOffer = true;
    }
    if (search) {
      const matcher = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: matcher }, { club: matcher }];
    }

    const databaseName = process.env.MONGODB_DB;
    if (!databaseName) {
      return NextResponse.json<ProductsApiResponse>(
        { success: false, error: "Product service is not configured" },
        { status: 500 },
      );
    }

    const client = await getMongoClient();
    const collection = client.db(databaseName).collection<ProductDocument>("products");
    const total = bestOffers
      ? await collection.countDocuments({ ...filter, $expr: { $and: [{ $isNumber: "$price" }, { $isNumber: "$offerPrice" }, { $gt: ["$price", 0] }, { $gt: ["$offerPrice", 0] }, { $lt: ["$offerPrice", "$price"] }] } })
      : await collection.countDocuments(filter);
    const totalPages = Math.ceil(total / limit);
    const safePage = totalPages === 0 ? 1 : Math.min(page, totalPages);
    const products = bestOffers
      ? await collection.aggregate<ProductDocument>([
          { $match: { ...filter, $expr: { $and: [{ $isNumber: "$price" }, { $isNumber: "$offerPrice" }, { $gt: ["$price", 0] }, { $gt: ["$offerPrice", 0] }, { $lt: ["$offerPrice", "$price"] }] } } },
          { $addFields: { discountPercentage: { $multiply: [{ $divide: [{ $subtract: ["$price", "$offerPrice"] }, "$price"] }, 100] } } },
          { $sort: { discountPercentage: -1, createdAt: -1, _id: 1 } },
          { $skip: (safePage - 1) * limit },
          { $limit: limit },
        ]).toArray()
      : await collection.find(filter).sort({ createdAt: -1, _id: -1 }).skip((safePage - 1) * limit).limit(limit).toArray();

    const data = products.map(serializePublicProduct);

    return NextResponse.json<ProductsApiResponse>({
      success: true,
      data,
      count: total,
      total,
      page: safePage,
      limit,
      totalPages,
    });
  } catch (error) {
    console.error("Failed to read products from MongoDB:", error);
    return NextResponse.json<ProductsApiResponse>(
      { success: false, error: "Unable to load products" },
      { status: 500 },
    );
  }
}
