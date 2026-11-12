import type { ProductDocument, SerializedProduct } from "@/types/product";

/** Public collection response allowlist; nested size records are allowlisted too. */
export function serializePublicProduct(product: ProductDocument): SerializedProduct {
  const isoDate = (value: Date) => new Date(value).toISOString();
  return {
    _id: String(product._id),
    name: product.name,
    slug: product.slug,
    ...(product.season ? { season: product.season } : {}),
    description: product.description,
    category: product.category,
    club: product.club,
    price: product.price,
    hasOffer: product.hasOffer,
    offerPrice: product.offerPrice,
    sizes: product.sizes.map(({ size, quantity }) => ({ size, quantity })),
    images: product.images,
    featured: product.featured,
    bestOffer: product.bestOffer ?? false,
    isActive: product.isActive,
    createdAt: isoDate(product.createdAt),
    updatedAt: isoDate(product.updatedAt),
  };
}
