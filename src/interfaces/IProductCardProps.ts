import type { IProduct } from "./IProduct"
import type { StorefrontProduct } from "@/types/product"

type CardProduct = StorefrontProduct | IProduct;

export interface IProductCardProps {
  product: CardProduct
  onAddToCart?: (product: CardProduct) => void
  onAddToWishlist?: (product: CardProduct) => void
  onQuickView?: (product: CardProduct) => void
  isInWishlist?: boolean
}
