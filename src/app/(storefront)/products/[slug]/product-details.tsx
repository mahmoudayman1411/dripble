"use client";

import Image from "next/image";
import Link from "next/link";
import { useContext, useState } from "react";
import { Heart, Minus, Plus, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import Breadcrumb from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { cartContext } from "@/app/_context/CartContextProvider";
import { toLegacyCartProduct } from "@/lib/storefrontProduct";
import { normalizeSizeLabel } from "@/lib/cart";
import type { StorefrontProduct } from "@/types/product";

export default function ProductDetails({ product }: { product: StorefrontProduct }) {
  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedSize, setSelectedSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [imageFailed, setImageFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const { addProductToCart, cartProducts, wishlist, toggleWishlist } = useContext(cartContext);
  const sizeOption = product.sizes.find((item) => normalizeSizeLabel(item.size) === normalizeSizeLabel(selectedSize));
  const available = sizeOption?.quantity ?? 0;
  const alreadyInCart = cartProducts
    .filter((item) => item.product._id === product._id && normalizeSizeLabel(item.size ?? "") === normalizeSizeLabel(selectedSize))
    .reduce((total, item) => total + item.count, 0);
  const remainingForCart = Math.max(0, available - alreadyInCart);
  const images = product.images.length > 0 ? product.images : ["/file.svg"];
  const currentPrice = product.hasOffer && product.offerPrice !== null
    ? product.offerPrice
    : product.price;
  const isWishlisted = wishlist.some((item) => item._id === product._id);

  async function handleAddToCart() {
    if (!sizeOption) {
      toast.error("Please select a size");
      return;
    }
    if (quantity > remainingForCart) {
      toast.error("Selected quantity exceeds available stock");
      return;
    }

    setAdding(true);
    try {
      const added = addProductToCart(toLegacyCartProduct(product), quantity, selectedSize, available);
      if (!added) {
        toast.error("This product or size is no longer available");
        return;
      }
      toast.success("Added to cart", { position: "top-center" });
    } catch {
      toast.error("Unable to add this product to cart");
    } finally {
      setAdding(false);
    }
  }

  function handleToggleWishlist() {
    toggleWishlist(toLegacyCartProduct(product));
    toast.success(isWishlisted ? "Removed from wishlist" : "Added to wishlist", { position: "top-center" });
  }

  return (
    <main className="min-h-screen bg-background py-8">
      <div className="mx-auto max-w-screen-xl px-4 sm:px-6 lg:px-8">
        <Breadcrumb items={[
          { label: "Home", href: "/" },
          { label: "Products", href: "/products" },
          { label: product.name },
        ]} />

        <div className="grid gap-10 lg:grid-cols-2">
          <section className="min-w-0">
            <div className="relative aspect-square overflow-hidden rounded-2xl border border-border bg-secondary">
              <Image
                key={`${images[selectedImage]}-${imageFailed}`}
                src={imageFailed ? "/file.svg" : images[selectedImage]}
                alt={product.name}
                fill
                priority
                unoptimized
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
                onError={() => setImageFailed(true)}
              />
            </div>
            {images.length > 1 && (
              <div className="mt-4 flex gap-3 overflow-x-auto">
                {images.map((image, index) => (
                  <button
                    key={`${image}-${index}`}
                    type="button"
                    aria-label={`View product image ${index + 1}`}
                    aria-pressed={selectedImage === index}
                    onClick={() => { setSelectedImage(index); setImageFailed(false); }}
                    className={`relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border bg-secondary ${selectedImage === index ? "border-foreground" : "border-border"}`}
                  >
                    <Image src={image} alt="" fill unoptimized sizes="80px" className="object-cover" />
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.15em] text-muted-foreground">{product.club}</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{product.name}</h1>
              <p className="mt-2 text-sm text-muted-foreground">{product.category} · {product.season ?? "Season not assigned"}</p>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-bold">{currentPrice.toFixed(2)} EGP</span>
              {product.hasOffer && (
                <span className="text-base text-muted-foreground line-through">{product.price.toFixed(2)} EGP</span>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleToggleWishlist}
              aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
              aria-pressed={isWishlisted}
              className={`h-10 w-10 rounded-full ${isWishlisted ? "text-red-500" : ""}`}
            >
              <Heart className="h-5 w-5" fill={isWishlisted ? "currentColor" : "none"} />
            </Button>

            <p className="whitespace-pre-line text-sm leading-7 text-muted-foreground">{product.description}</p>

            <div>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Select size</h2>
                {selectedSize && <span className="text-xs text-muted-foreground">{available} in stock{alreadyInCart > 0 ? ` · ${alreadyInCart} in cart` : ""}</span>}
              </div>
              <div className="flex flex-wrap gap-2">
                {product.sizes.map(({ size, quantity: stock }) => (
                  <Button
                    key={size}
                    type="button"
                    variant={selectedSize === size ? "default" : "outline"}
                    disabled={stock === 0}
                    aria-pressed={selectedSize === size}
                    onClick={() => { setSelectedSize(size); setQuantity(1); }}
                    className="min-w-14 rounded-xl"
                  >
                    {size}{stock === 0 ? " · Out" : ""}
                  </Button>
                ))}
              </div>
              {product.sizes.length === 0 && <p className="text-sm text-muted-foreground">No sizes are currently listed.</p>}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-11 items-center rounded-xl border border-border">
                <Button type="button" variant="ghost" size="icon" aria-label="Decrease quantity" disabled={!sizeOption || quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))}>
                  <Minus className="h-4 w-4" />
                </Button>
                <span className="w-10 text-center text-sm" aria-live="polite">{quantity}</span>
                <Button type="button" variant="ghost" size="icon" aria-label="Increase quantity" disabled={!sizeOption || quantity >= remainingForCart} onClick={() => setQuantity((value) => Math.min(remainingForCart, value + 1))}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
                {selectedSize && <span className="text-xs text-muted-foreground">Size {selectedSize}: {remainingForCart} available to add</span>}
            </div>

            <Button type="button" onClick={handleAddToCart} disabled={adding || !sizeOption || remainingForCart === 0 || quantity > remainingForCart} className="h-12 w-full rounded-xl sm:w-auto sm:min-w-64">
              <ShoppingCart className="mr-2 h-4 w-4" />
              {adding ? "Adding…" : "Add to Cart"}
            </Button>

            <Link href="/products" className="text-sm text-muted-foreground underline-offset-4 hover:underline">Continue browsing</Link>
          </section>
        </div>
      </div>
    </main>
  );
}
