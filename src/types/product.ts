import type { ObjectId } from "mongodb";

export const PRODUCT_CATEGORIES = [
  "Jersyes",
  "Track Top",
  "Jacket",
  "Shorts",
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PRODUCT_SEASONS = ["Summer", "Winter"] as const;

export type ProductSeason = (typeof PRODUCT_SEASONS)[number];

export type ProductSize = {
  size: string;
  quantity: number;
};

/** Shared approved Product model used by MongoDB, the API, and storefront. */
export interface Product {
  _id: string;
  name: string;
  slug: string;
  season: ProductSeason;
  description: string;
  category: ProductCategory;
  club: string;
  price: number;
  /** Current per-piece purchase cost in EGP; absent on older product documents. */
  purchaseCost?: number;
  hasOffer: boolean;
  offerPrice: number | null;
  sizes: ProductSize[];
  images: string[];
  featured: boolean;
  bestOffer: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Mongo's stored _id is an ObjectId; all other fields match Product. */
/** Mongo documents may omit season until the explicit legacy data migration runs. */
export type ProductDocument = Omit<Product, "_id" | "season" | "bestOffer"> & {
  _id?: ObjectId | string;
  season?: ProductSeason;
  bestOffer?: boolean;
};

/** Dates cross the JSON API as ISO strings; _id is always a string. */
export type SerializedProduct = Omit<Product, "createdAt" | "updatedAt" | "season" | "purchaseCost"> & {
  season?: ProductSeason;
  createdAt: string;
  updatedAt: string;
};

/** Protected admin product response; purchase cost must never appear on storefront types. */
export type AdminSerializedProduct = SerializedProduct & { purchaseCost?: number };

/** Storefront compatibility type for legacy Mongo records awaiting season assignment. */
export type StorefrontProduct = Omit<Product, "season" | "purchaseCost"> & { season?: ProductSeason };

export interface ProductsApiResponse {
  success: boolean;
  data?: SerializedProduct[];
  count?: number;
  total?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
  error?: string;
}

export function isValidProduct(value: unknown): value is Omit<Product, "_id"> {
  if (!value || typeof value !== "object") return false;
  const product = value as Record<string, unknown>;
  if (
    typeof product.name !== "string" ||
    !product.name.trim() ||
    typeof product.slug !== "string" ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.slug) ||
    !PRODUCT_SEASONS.includes(product.season as ProductSeason) ||
    typeof product.description !== "string" ||
    !PRODUCT_CATEGORIES.includes(product.category as ProductCategory) ||
    typeof product.club !== "string" ||
    !product.club.trim() ||
    typeof product.price !== "number" ||
    !Number.isFinite(product.price) ||
    product.price <= 0 ||
    typeof product.hasOffer !== "boolean" ||
    typeof product.featured !== "boolean" ||
    (product.bestOffer !== undefined && typeof product.bestOffer !== "boolean") ||
    typeof product.isActive !== "boolean" ||
    !Array.isArray(product.sizes) ||
    !Array.isArray(product.images) ||
    !product.images.every((image) => typeof image === "string" && image.length > 0)
  ) return false;

  if (product.hasOffer) {
    if (
      typeof product.offerPrice !== "number" ||
      !Number.isFinite(product.offerPrice) ||
      product.offerPrice <= 0 ||
      product.offerPrice >= product.price
    ) return false;
  } else if (product.offerPrice !== null) {
    return false;
  }

  if (product.purchaseCost !== undefined && (typeof product.purchaseCost !== "number" || !Number.isFinite(product.purchaseCost) || product.purchaseCost < 0)) return false;

  const sizes = product.sizes as unknown[];
  const seenSizes = new Set<string>();
  for (const entry of sizes) {
    if (!entry || typeof entry !== "object") return false;
    const size = entry as Record<string, unknown>;
    if (
      typeof size.size !== "string" ||
      !size.size.trim() ||
      typeof size.quantity !== "number" ||
      !Number.isInteger(size.quantity) ||
      size.quantity < 0
    ) return false;
    const normalizedSize = size.size.trim().toLowerCase();
    if (seenSizes.has(normalizedSize)) return false;
    seenSizes.add(normalizedSize);
  }

  return product.createdAt instanceof Date && product.updatedAt instanceof Date;
}
