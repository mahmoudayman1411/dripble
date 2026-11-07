
"use client"

import { useState, useContext } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { Heart, Eye, ShoppingCart, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { IProductCardProps } from "@/interfaces/IProductCardProps"
import { toLegacyCartProduct } from "@/lib/storefrontProduct"
import { cartContext } from "@/app/_context/CartContextProvider"

export function ProductCard({
  product,
}: IProductCardProps) {
  const router = useRouter()
  const [imgError, setImgError] = useState(false)
  const [imgLoaded, setImgLoaded] = useState(false)
  const [wishlistLoading, setWishlistLoading] = useState(false)
  const [cartLoading, setCartLoading] = useState(false)

  const { wishlist, toggleWishlist, addProductToCart } = useContext(cartContext)
  const isStoreProduct = "hasOffer" in product
  const cardProduct = isStoreProduct ? toLegacyCartProduct(product) : product
  const productHref = isStoreProduct
    ? `/products/${product.slug}`
    : `/product/${cardProduct._id}`
  const wishlistActive = wishlist.some((item) => item._id === cardProduct._id)

  const hasDiscount =
    cardProduct.priceAfterDiscount !== undefined &&
    cardProduct.priceAfterDiscount !== null &&
    cardProduct.priceAfterDiscount !== "" &&
    Number(cardProduct.priceAfterDiscount) > 0 &&
    Number(cardProduct.priceAfterDiscount) < cardProduct.price

  const discountedPrice = hasDiscount
    ? Number(cardProduct.priceAfterDiscount)
    : cardProduct.price

  const discountPercent = hasDiscount
    ? Math.round(
        ((cardProduct.price - discountedPrice) / cardProduct.price) * 100
      )
    : 0

  const isOutOfStock = cardProduct.quantity === 0

  async function handleWishlist(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault()
    e.stopPropagation()

    if (wishlistLoading) return

    setWishlistLoading(true)

    try {
      const active = !wishlist.some((item) => item._id === cardProduct._id)
      toggleWishlist(cardProduct)

      toast.success(
        active ? "Added to wishlist" : "Removed from wishlist",
        { position: "top-center" }
      )
    } catch {
      toast.error("Failed to update wishlist")
    } finally {
      setWishlistLoading(false)
    }
  }

  async function handleAddToCart(
    e: React.MouseEvent<HTMLButtonElement>
  ) {
    e.preventDefault()
    e.stopPropagation()

    if (isOutOfStock || cartLoading) return

    if (isStoreProduct) {
      router.push(productHref)
      return
    }

    setCartLoading(true)

    try {
      const added = addProductToCart(cardProduct)
      if (!added) {
        toast.error("This product is unavailable")
        return
      }
      toast.success("Added to cart", { position: "top-center" })
    } catch {
      toast.error("Failed to add to cart")
    } finally {
      setCartLoading(false)
    }
  }

  return (
    <article className="group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-background transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">

      {/* Product Image */}
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-secondary">

        <Link
          href={productHref}
          aria-label={`View ${cardProduct.title}`}
          className="absolute inset-0"
        >
          {!imgLoaded && (
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-secondary text-xs text-muted-foreground">
              <ShoppingCart className="h-8 w-8 opacity-40" aria-hidden="true" />
              <span>Product image</span>
            </span>
          )}
          <Image
            src={imgError ? "/file.svg" : cardProduct.imageCover}
            alt={cardProduct.title}
            fill
            unoptimized
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className={cn(
              "object-cover transition-all duration-500 group-hover:scale-105",
              imgLoaded ? "opacity-100" : "opacity-0"
            )}
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgError(true)}
          />
        </Link>

        {/* Discount Badge */}
        {hasDiscount && (
          <span className="absolute left-3 top-3 z-10 rounded-lg bg-red-500 px-2.5 py-1 text-xs font-bold text-white shadow-sm">
            -{discountPercent}%
          </span>
        )}

        {/* Stock Badge */}
        {isOutOfStock && (
          <span className="absolute bottom-3 left-3 z-10 rounded-lg bg-background/95 px-2.5 py-1 text-xs font-semibold text-foreground shadow-sm">
            Out of stock
          </span>
        )}

        {/* Wishlist & Quick View */}
        <div className="absolute right-3 top-3 z-20 flex flex-col gap-2">

          <button
            type="button"
            onClick={handleWishlist}
            disabled={wishlistLoading}
            aria-label={
              wishlistActive ? "Remove from wishlist" : "Add to wishlist"
            }
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-background/95 shadow-sm backdrop-blur-sm transition-colors hover:bg-secondary disabled:opacity-60",
              wishlistActive && "text-red-500"
            )}
          >
            {wishlistLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Heart
                className="h-4 w-4"
                fill={wishlistActive ? "currentColor" : "none"}
              />
            )}
          </button>

        <button
            type="button"
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-background/95 shadow-sm backdrop-blur-sm transition-colors hover:bg-secondary disabled:opacity-60"
            )}
          >
            <Link
              href={productHref}
              aria-label={`Quick view ${cardProduct.title}`}
            >
              <Eye className="h-4 w-4" />
            </Link>
          </button>
      </div>
      </div>

      {/* Product Information */}
      <div className="flex flex-1 flex-col p-3.5 sm:p-4">

        {/* Brand & Category */}
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="truncate text-[10px] font-bold uppercase tracking-[0.15em] text-muted-foreground">
            {cardProduct.brand?.name ?? "Dripble"}
          </span>

          <span className="max-w-[55%] truncate rounded-full bg-secondary px-2 py-1 text-[10px] font-medium text-muted-foreground">
            {cardProduct.category?.name ?? "Football"}
          </span>
        </div>

        {/* Product Name */}
        <Link
          href={productHref}
          className="mb-2 line-clamp-2 min-h-[2.75rem] text-sm font-semibold leading-5 text-foreground transition-colors hover:text-muted-foreground sm:text-base"
        >
          {cardProduct.title}
        </Link>

        {/* Price */}
        <div className="mb-4 mt-auto flex min-h-7 flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-base font-bold tracking-tight text-foreground">
            {discountedPrice.toFixed(2)} EGP
          </span>

          {hasDiscount && (
            <span className="text-xs text-muted-foreground line-through">
              {cardProduct.price.toFixed(2)} EGP
            </span>
          )}
        </div>

        {/* Always Visible Add to Cart */}
        <Button
          type="button"
          onClick={handleAddToCart}
          disabled={isOutOfStock || cartLoading}
          className="mt-auto w-full rounded-xl font-semibold transition-all"
          aria-label={isStoreProduct ? `Choose a size for ${cardProduct.title}` : `Add ${cardProduct.title} to cart`}
        >
          {cartLoading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <ShoppingCart className="mr-2 h-4 w-4" />
          )}

          {isOutOfStock
            ? "Out of Stock"
            : cartLoading
              ? "Adding..."
              : isStoreProduct
                ? "Choose Size"
                : "Add to Cart"}
        </Button>

      </div>
    </article>
  )
}
