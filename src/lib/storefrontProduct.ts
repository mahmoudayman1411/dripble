import type { ICategory } from "@/interfaces/ICategory";
import type { IProduct } from "@/interfaces/IProduct";
import type { SerializedProduct, StorefrontProduct } from "@/types/product";

/** Hydrate ISO timestamps from the API into the shared Product model. */
export function toProduct(product: SerializedProduct): StorefrontProduct {
  return {
    ...product,
    createdAt: new Date(product.createdAt),
    updatedAt: new Date(product.updatedAt),
  };
}

/** Keep the existing guest cart/favorites context compatible with old product routes. */
export function toLegacyCartProduct(product: StorefrontProduct): IProduct {
  const categoryName = product.category;
  const category: ICategory = {
    _id: "",
    name: categoryName,
    slug: categoryName.toLowerCase(),
    image: "",
  };
  const brand = {
    _id: "",
    name: product.club,
    slug: product.club.toLowerCase().replace(/\s+/g, "-"),
    image: "",
  };

  return {
    _id: product._id,
    id: product._id,
    title: product.name,
    slug: product.slug,
    season: product.season,
    sizes: product.sizes.map((size) => ({ ...size })),
    description: product.description,
    quantity: product.sizes.reduce((total, size) => total + size.quantity, 0),
    price: product.price,
    priceAfterDiscount: product.hasOffer && product.offerPrice !== null
      ? String(product.offerPrice)
      : undefined,
    imageCover: product.images[0] || "/file.svg",
    images: product.images.slice(1),
    category,
    brand,
    sold: 0,
    subcategory: [],
    ratingsQuantity: 0,
    ratingsAverage: 0,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}
