"use client"

import { useContext, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import {
  Heart,
  Minus,
  Plus,
  Share2,
  ShoppingBag,
  Star,
  Truck,
  ChevronRight,
  Package,
  BadgeCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { IProduct } from "@/interfaces/IProduct"
import { Skeleton } from "@/components/ui/skeleton"
import { CardContent } from "@/components/ui/card"
import Breadcrumb from "@/components/ui/breadcrumb"
import ProductBtn from "@/components/ui/ProductBtn"
import { cartContext } from "@/app/_context/CartContextProvider"

type Props = {
  product: IProduct
}

export default function ProductUI({ product }: Props) {
  const [selectedImage, setSelectedImage] = useState(product.imageCover)
  const [quantity, setQuantity] = useState(1)
  const [imgError, setImgError] = useState(false)
  const [imgLoading, setImgLoading] = useState(false)
  const { wishlist, toggleWishlist } = useContext(cartContext)
  const wishlistActive = wishlist.some((item) => item._id === product._id)
  const images = [product.imageCover, ...(product.images || [])]
  const isOutOfStock = product.quantity === 0
  const hasDiscount = !!product.priceAfterDiscount
  const discountPercent = hasDiscount
    ? Math.round(
        ((product.price - parseFloat(product.priceAfterDiscount!)) /
          product.price) *
          100
      )
    : 0

  const avgRating = product.ratingsAverage ?? 0
  const reviewCount = product.ratingsQuantity ?? 0

  return (
    <div className="min-h-screen bg-background py-8">
      <div className="mx-auto max-w-screen-xl px-4">

        {/* ── Breadcrumb ── */}

<Breadcrumb
  items={[
    { label: "Home", href: "/" },
    { label: "Categories", href: "/categories" },
    {
      label: product.category.name,
      href: `/categories/${product.category._id}`,
    },
    { label: product.title }, // آخر عنصر مفيش href
  ]}
/>

        {/* ── Main grid ── */}
        <div className="grid gap-10 lg:grid-cols-2">

          {/* ── Gallery ── */}
          <div className="flex flex-col gap-4">
            {/* Main image */}
            <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-border bg-secondary">
  
  {/* Skeleton overlay */}
  {imgLoading && (
    <div className="absolute inset-0 z-10">
      <Skeleton className="h-full w-full" />
    </div>
  )}

  <Image
    src={selectedImage}
    alt={product.title}
    fill
    priority
    sizes="(max-width: 1024px) 100vw, 50vw"
    className={cn(
      "object-cover transition-opacity duration-500",
      imgLoading && "opacity-0"
    )}
    onLoad={() => setImgLoading(false)}
    onError={() => {
      setImgError(true)
      setImgLoading(false)
    }}
  />

  {hasDiscount && (
    <span className="absolute top-4 left-4 rounded-lg bg-red-500 px-2.5 py-1 text-xs font-semibold text-white">
      -{discountPercent}%
    </span>
  )}

  {isOutOfStock && (
    <div className="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-sm rounded-2xl">
      <span className="rounded-xl border border-border bg-background px-4 py-2 text-sm font-medium text-muted-foreground">
        Out of Stock
      </span>
    </div>
  )}
</div>

            {/* Thumbnails */}
<div className="mt-5 flex gap-3 overflow-x-auto px-1 py-3 scrollbar-hide">
  {images.map((img, i) => (
    <button
      key={i}
      onClick={() => {
        setSelectedImage(img)
        setImgLoading(true)
      }}
      className={cn(
        "relative cursor-pointer h-20 w-20 ms-2 shrink-0 rounded-xl transition-all duration-200",
        selectedImage === img
          ? "ring-2 ring-foreground ring-offset-2 ring-offset-background scale-105 shadow-md opacity-100"
          : "ring-1 ring-border hover:ring-border/80 hover:scale-105 opacity-70 hover:opacity-100"
      )}
    >
      <div className="relative w-full h-full overflow-hidden rounded-xl">
        <Image
          src={img}
          alt={`Thumbnail ${i + 1}`}
          fill
          sizes="80px"
          className="object-cover"
        />
      </div>
    </button>
  ))}
</div>
          </div>

          {/* ── Info panel ── */}
          <div className="flex flex-col gap-5">

            {/* Brand + title */}
            <div>
              <div className="flex items-center gap-2 mb-2">
                {product.brand?.image && (
                  <div className="relative h-6 w-12 overflow-hidden rounded">
                    <Image
                      src={product.brand.image}
                      alt={product.brand.name}
                      fill
                      className="object-contain"
                    />
                  </div>
                )}
                <span className="text-sm font-medium text-muted-foreground">
                  {product.brand?.name}
                </span>
                <span className="text-muted-foreground/40">·</span>
                <span className="text-sm text-muted-foreground">
                  {product.category?.name}
                </span>
              </div>

              <h1 className="text-2xl font-bold leading-snug text-foreground lg:text-3xl">
                {product.title}
              </h1>

              {/* Rating row */}
              <div className="mt-3 flex items-center gap-2">
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className="h-4 w-4"
                      fill={i < Math.round(avgRating) ? "#f59e0b" : "transparent"}
                      stroke={i < Math.round(avgRating) ? "#f59e0b" : "currentColor"}
                      strokeWidth={1.5}
                    />
                  ))}
                </div>
                <span className="text-sm font-medium text-foreground">
                  {avgRating.toFixed(1)}
                </span>
                <span className="text-sm text-muted-foreground">
                  ({reviewCount} {reviewCount === 1 ? "review" : "reviews"})
                </span>
                <span className="text-muted-foreground/40">·</span>
                <span className="text-sm text-muted-foreground">
                  {product.sold} sold
                </span>
              </div>
            </div>

            <Separator />

            {/* Price */}
            <div className="flex items-baseline gap-3">
              {hasDiscount ? (
                <>
                  <span className="text-3xl font-bold text-foreground">
                    {parseFloat(product.priceAfterDiscount!).toLocaleString()} EGP
                  </span>
                  <span className="text-lg text-muted-foreground line-through">
                    {product.price.toLocaleString()} EGP
                  </span>
                  <span className="rounded-md bg-red-50 px-2 py-0.5 text-sm font-medium text-red-600 dark:bg-red-950 dark:text-red-400">
                    Save {(product.price - parseFloat(product.priceAfterDiscount!)).toLocaleString()} EGP
                  </span>
                </>
              ) : (
                <span className="text-3xl font-bold text-foreground">
                  {product.price.toLocaleString()} EGP
                </span>
              )}
            </div>

            {/* Stock indicator */}
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  "h-2 w-2 rounded-full",
                  isOutOfStock ? "bg-red-500" : product.quantity < 10 ? "bg-amber-500" : "bg-green-500"
                )}
              />
              <span className="text-sm text-muted-foreground">
                {isOutOfStock
                  ? "Out of stock"
                  : product.quantity < 10
                  ? `Only ${product.quantity} left`
                  : "In stock"}
              </span>
            </div>

            <Separator />

            {/* Quantity */}
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-foreground">Quantity</span>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background hover:bg-secondary transition-colors disabled:opacity-40"
                  disabled={quantity <= 1}
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-semibold">{quantity}</span>
                <button
                  onClick={() => setQuantity((q) => Math.min(product.quantity, q + 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background hover:bg-secondary transition-colors disabled:opacity-40"
                  disabled={quantity >= product.quantity}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex gap-3">
              <ProductBtn isOutOfStock={isOutOfStock} product={product}/>

              <button
                onClick={() => toggleWishlist(product)}
                className={cn(
                  "flex h-11 w-11 items-center justify-center rounded-xl border border-border transition-all duration-200",
                  wishlistActive
                    ? "bg-red-50 border-red-200 text-red-500 dark:bg-red-950 dark:border-red-800"
                    : "bg-background text-muted-foreground hover:text-foreground hover:bg-secondary"
                )}
                aria-label={wishlistActive ? "Remove from wishlist" : "Add to wishlist"}
                aria-pressed={wishlistActive}
              >
                <Heart
                  className="h-4 w-4"
                  fill={wishlistActive ? "currentColor" : "none"}
                />
              </button>

              <button
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                aria-label="Share"
              >
                <Share2 className="h-4 w-4" />
              </button>
            </div>

            {/* Perks */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex items-center gap-2.5 rounded-xl border border-border bg-secondary/50 p-3">
                <Truck className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-xs font-medium text-foreground">Free Shipping</p>
                  <p className="text-xs text-muted-foreground">3–5 business days</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-border bg-secondary/50 p-3">
                <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-xs font-medium text-foreground">Easy Returns</p>
                  <p className="text-xs text-muted-foreground">30-day policy</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-border bg-secondary/50 p-3">
                <BadgeCheck className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-xs font-medium text-foreground">Authentic</p>
                  <p className="text-xs text-muted-foreground">100% genuine</p>
                </div>
              </div>
            </div>

          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="mt-14">
          <Tabs defaultValue="desc">
            <TabsList className="h-11 rounded-xl border border-border bg-secondary/50 p-1">
              <TabsTrigger value="desc" className="rounded-lg text-sm">
                Description
              </TabsTrigger>
              <TabsTrigger value="reviews" className="rounded-lg text-sm">
                Reviews
                {reviewCount > 0 && (
                  <span className="ml-1.5 rounded-full bg-foreground/10 px-1.5 py-0.5 text-xs font-medium">
                    {reviewCount}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>

            {/* Description */}
            <TabsContent value="desc" className="mt-6">
              <div className="max-w-2xl">
                <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {product.description}
                </p>

                {/* Meta pills */}
                <div className="mt-6 flex flex-wrap gap-2">
                  {product.subcategory?.map((sub) => (
                    <span
                      key={sub._id}
                      className="rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground"
                    >
                      {sub.name}
                    </span>
                  ))}
                </div>
              </div>
            </TabsContent>

            {/* Reviews */}
            <TabsContent value="reviews" className="mt-6">
              <div className="grid gap-8 lg:grid-cols-3">

                {/* Rating summary */}
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-secondary/40 p-6 text-center lg:col-span-1">
                  <span className="text-5xl font-bold text-foreground">
                    {avgRating.toFixed(1)}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className="h-5 w-5"
                        fill={i < Math.round(avgRating) ? "#f59e0b" : "transparent"}
                        stroke={i < Math.round(avgRating) ? "#f59e0b" : "currentColor"}
                        strokeWidth={1.5}
                      />
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Based on {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
                  </p>
                </div>

                {/* Review list + form */}
                <div className="space-y-4 lg:col-span-2">
                  {product.reviews?.length ? (
                    product.reviews.map((rev) => (
                      <div
                        key={rev._id}
                        className="rounded-2xl border border-border bg-background p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-foreground border border-border">
                              {rev.user?.name?.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="text-sm font-medium text-foreground">
                                {rev.user?.name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {new Date(rev.createdAt).toLocaleDateString("en-US", {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                })}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star
                                key={i}
                                className="h-3.5 w-3.5"
                                fill={i < rev.rating ? "#f59e0b" : "transparent"}
                                stroke={i < rev.rating ? "#f59e0b" : "currentColor"}
                                strokeWidth={1.5}
                              />
                            ))}
                          </div>
                        </div>
                        <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
                          {rev.review}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-2xl border border-border bg-secondary/40 p-8 text-center">
                      <p className="text-sm text-muted-foreground">
                        No reviews yet. Be the first to review this product.
                      </p>
                    </div>
                  )}

                  {/* Write a review */}
                  <div className="rounded-2xl border border-border bg-background p-4">
                    <p className="mb-3 text-sm font-medium text-foreground">
                      Write a Review
                    </p>

                    {/* Star picker */}
                    <div className="mb-3 flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <button key={i} className="group">
                          <Star
                            className="h-5 w-5 text-muted-foreground transition-colors group-hover:text-amber-400 group-hover:fill-amber-400"
                            strokeWidth={1.5}
                          />
                        </button>
                      ))}
                    </div>

                    <Textarea
                      placeholder="Share your experience with this product…"
                      className="resize-none rounded-xl border-border bg-secondary/50 text-sm"
                      rows={3}
                    />
                    <Button className="mt-3 h-9 rounded-xl text-sm font-medium">
                      Submit Review
                    </Button>
                  </div>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

      </div>
    </div>
  )
}
