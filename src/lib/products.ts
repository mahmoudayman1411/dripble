import "server-only";
import { ObjectId } from "mongodb";
import type { ProductDocument, StorefrontProduct } from "@/types/product";

export function serializeStorefrontProduct(document: ProductDocument): StorefrontProduct {
  return {
    _id: String(document._id),
    name: document.name,
    slug: document.slug,
    ...(document.season ? { season: document.season } : {}),
    description: document.description,
    category: document.category,
    club: document.club,
    price: document.price,
    hasOffer: document.hasOffer,
    offerPrice: document.offerPrice,
    sizes: document.sizes.map(({ size, quantity }) => ({ size, quantity })),
    images: [...document.images],
    featured: document.featured,
    bestOffer: document.bestOffer ?? false,
    isActive: document.isActive,
    createdAt: new Date(document.createdAt),
    updatedAt: new Date(document.updatedAt),
  };
}

/** Reads one active storefront product directly from MongoDB by its public slug. */
export async function getProductBySlug(slug: string): Promise<StorefrontProduct | null> {
  const databaseName = process.env.MONGODB_DB;
  if (!databaseName) throw new Error("Product service is not configured");

  const { getMongoClient } = await import("@/lib/mongodb");
  const client = await getMongoClient();
  const document = await client
    .db(databaseName)
    .collection<ProductDocument>("products")
    .findOne({ slug, isActive: true });

  if (!document) return null;

  return serializeStorefrontProduct(document);
}

/** Reads one active storefront product by its MongoDB identifier. */
export async function getProductById(id: string): Promise<StorefrontProduct | null> {
  if (!ObjectId.isValid(id)) return null;

  const databaseName = process.env.MONGODB_DB;
  if (!databaseName) throw new Error("Product service is not configured");

  const { getMongoClient } = await import("@/lib/mongodb");
  const client = await getMongoClient();
  const document = await client
    .db(databaseName)
    .collection<ProductDocument>("products")
    .findOne({ _id: new ObjectId(id), isActive: true });

  if (!document) return null;

  return serializeStorefrontProduct(document);
}
