import "server-only";

import type { Collection, MongoServerError, ObjectId } from "mongodb";
import { PRODUCT_CATEGORIES, PRODUCT_SEASONS, type ProductCategory, type ProductSeason, type ProductSize } from "@/types/product";

export type AdminProductFields = {
  name: string;
  slug: string;
  description: string;
  category: ProductCategory;
  club: string;
  season?: ProductSeason;
  price: number;
  purchaseCost?: number;
  hasOffer: boolean;
  offerPrice: number | null;
  sizes: ProductSize[];
  images: string[];
  featured: boolean;
  bestOffer: boolean;
  isActive: boolean;
};

export type AdminProductDocument = AdminProductFields & {
  _id?: ObjectId | string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
  [key: string]: unknown;
};

export type ProductValidation =
  | { valid: true; data: AdminProductFields }
  | { valid: false; error: string };

const productFields = ["name", "slug", "description", "category", "club", "season", "price", "purchaseCost", "hasOffer", "offerPrice", "sizes", "images", "featured", "bestOffer", "isActive"] as const;
const globalIndexes = globalThis as typeof globalThis & { _adminProductIndexesPromise?: Promise<void> };

export function getAdminProductsCollection(): Promise<Collection<AdminProductDocument>> {
  const databaseName = process.env.MONGODB_DB;
  if (!databaseName) throw new Error("Product database is not configured");
  return import("@/lib/mongodb").then(({ getMongoClient }) =>
    getMongoClient().then((client) => client.db(databaseName).collection<AdminProductDocument>("products")),
  );
}

/** Reuse the seed slug index and initialize admin query indexes at most once per process. */
export async function ensureAdminProductIndexes() {
  if (!globalIndexes._adminProductIndexesPromise) {
    globalIndexes._adminProductIndexesPromise = getAdminProductsCollection().then(async (products) => {
      await Promise.all([
        products.createIndex({ slug: 1 }, { unique: true, name: "product_slug_unique" }),
        products.createIndex({ createdAt: -1, _id: -1 }, { name: "admin_products_created_desc" }),
        products.createIndex({ category: 1, createdAt: -1, _id: -1 }, { name: "admin_products_category_created_desc" }),
      ]);
    });
  }
  try {
    await globalIndexes._adminProductIndexesPromise;
  } catch (error) {
    globalIndexes._adminProductIndexesPromise = undefined;
    throw error;
  }
}

export function isDuplicateProductSlug(error: unknown): error is MongoServerError {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

export function isSupportedProductField(key: string): boolean {
  return (productFields as readonly string[]).includes(key);
}

export function validateProductFields(input: unknown, options: { allowMissingSeason?: boolean; allowMissingPurchaseCost?: boolean; allowMissingBestOffer?: boolean } = {}): ProductValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { valid: false, error: "Product data must be an object." };
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some((key) => !isSupportedProductField(key))) return { valid: false, error: "Product contains unsupported fields." };

  const requiredFields = productFields.filter((field) =>
    !(field === "season" && options.allowMissingSeason)
    && !(field === "purchaseCost" && options.allowMissingPurchaseCost)
    // Older admin clients may omit this optional field; it defaults to false.
    && field !== "bestOffer",
  );
  if (requiredFields.some((field) => !Object.hasOwn(value, field))) return { valid: false, error: "All product fields are required." };

  if (typeof value.name !== "string" || !value.name.trim() || value.name.trim().length > 160) return { valid: false, error: "Name must be between 1 and 160 characters." };
  if (typeof value.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.slug.trim()) || value.slug.trim().length > 180) return { valid: false, error: "Slug must use lowercase letters, numbers, and hyphens." };
  if (typeof value.description !== "string" || !value.description.trim() || value.description.length > 20000) return { valid: false, error: "Description is required and must not exceed 20,000 characters." };
  if (typeof value.category !== "string" || !PRODUCT_CATEGORIES.includes(value.category as ProductCategory)) return { valid: false, error: "Choose a valid product category." };
  if (typeof value.club !== "string" || !value.club.trim() || value.club.trim().length > 120) return { valid: false, error: "Club is required and must not exceed 120 characters." };
  if (value.season !== undefined && (typeof value.season !== "string" || !PRODUCT_SEASONS.includes(value.season as ProductSeason))) return { valid: false, error: "Season must be Summer or Winter." };
  if (value.season === undefined && !options.allowMissingSeason) return { valid: false, error: "Season must be Summer or Winter." };
  if (typeof value.price !== "number" || !Number.isFinite(value.price) || value.price <= 0) return { valid: false, error: "Price must be a positive number." };
  if (value.purchaseCost !== undefined && (typeof value.purchaseCost !== "number" || !Number.isFinite(value.purchaseCost) || value.purchaseCost < 0)) return { valid: false, error: "Purchase cost must be a non-negative finite number." };
  if (typeof value.hasOffer !== "boolean") return { valid: false, error: "hasOffer must be a boolean." };
  if (value.hasOffer) {
    if (typeof value.offerPrice !== "number" || !Number.isFinite(value.offerPrice) || value.offerPrice <= 0 || value.offerPrice >= value.price) return { valid: false, error: "Offer price must be positive and lower than the regular price." };
  } else if (value.offerPrice !== null) {
    return { valid: false, error: "offerPrice must be null when hasOffer is false." };
  }
  if (!Array.isArray(value.sizes)) return { valid: false, error: "Sizes must be an array." };
  if (value.sizes.length > 50) return { valid: false, error: "A product cannot have more than 50 sizes." };
  const seenSizes = new Set<string>();
  const sizes: ProductSize[] = [];
  for (const entry of value.sizes) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return { valid: false, error: "Each size must contain a name and stock quantity." };
    const sizeEntry = entry as Record<string, unknown>;
    if (Object.keys(sizeEntry).some((key) => key !== "size" && key !== "quantity")) return { valid: false, error: "Size entries may only contain size and quantity." };
    if (typeof sizeEntry.size !== "string" || !sizeEntry.size.trim() || sizeEntry.size.trim().length > 32) return { valid: false, error: "Each size must have a name up to 32 characters." };
    if (!Number.isSafeInteger(sizeEntry.quantity) || (sizeEntry.quantity as number) < 0) return { valid: false, error: "Stock quantities must be nonnegative whole numbers." };
    const sizeName = sizeEntry.size.trim();
    const normalized = sizeName.toLocaleLowerCase();
    if (seenSizes.has(normalized)) return { valid: false, error: "Size names must be unique." };
    seenSizes.add(normalized);
    sizes.push({ size: sizeName, quantity: sizeEntry.quantity as number });
  }
  if (!Array.isArray(value.images)) return { valid: false, error: "Images must be an array of HTTP or HTTPS URLs." };
  if (value.images.length > 20) return { valid: false, error: "A product cannot have more than 20 images." };
  const images: string[] = [];
  for (const entry of value.images) {
    if (typeof entry !== "string" || !entry.trim() || entry.length > 2048) return { valid: false, error: "Each image must be a valid HTTP or HTTPS URL." };
    try {
      const imageUrl = new URL(entry.trim());
      if ((imageUrl.protocol !== "http:" && imageUrl.protocol !== "https:") || !imageUrl.hostname || imageUrl.username || imageUrl.password) return { valid: false, error: "Each image must be a valid HTTP or HTTPS URL." };
      images.push(imageUrl.toString());
    } catch {
      return { valid: false, error: "Each image must be a valid HTTP or HTTPS URL." };
    }
  }
  if (typeof value.featured !== "boolean" || typeof value.isActive !== "boolean") return { valid: false, error: "featured and isActive must be booleans." };
  if (value.bestOffer !== undefined && typeof value.bestOffer !== "boolean") return { valid: false, error: "bestOffer must be a boolean." };

  return {
    valid: true,
    data: {
      name: value.name.trim(),
      slug: value.slug.trim(),
      description: value.description.trim(),
      category: value.category as ProductCategory,
      club: value.club.trim(),
      ...(value.season !== undefined ? { season: value.season as ProductSeason } : {}),
      price: value.price,
      ...(value.purchaseCost !== undefined ? { purchaseCost: value.purchaseCost as number } : {}),
      hasOffer: value.hasOffer,
      offerPrice: value.offerPrice as number | null,
      sizes,
      images,
      featured: value.featured,
      bestOffer: value.bestOffer === true,
      isActive: value.isActive,
    },
  };
}

export function serializeAdminProduct(product: AdminProductDocument) {
  const asIso = (value: Date | string | undefined) => {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  };
  return {
    _id: product._id == null ? "" : String(product._id),
    name: product.name,
    slug: product.slug,
    ...(product.season ? { season: product.season } : {}),
    description: product.description,
    category: product.category,
    club: product.club,
    price: product.price,
    ...(typeof product.purchaseCost === "number" && Number.isFinite(product.purchaseCost) && product.purchaseCost >= 0 ? { purchaseCost: product.purchaseCost } : {}),
    hasOffer: product.hasOffer,
    offerPrice: product.offerPrice ?? null,
    sizes: Array.isArray(product.sizes) ? product.sizes : [],
    images: Array.isArray(product.images) ? product.images : [],
    featured: product.featured ?? false,
    bestOffer: product.bestOffer ?? false,
    isActive: product.isActive ?? false,
    createdAt: asIso(product.createdAt),
    updatedAt: asIso(product.updatedAt),
  };
}
