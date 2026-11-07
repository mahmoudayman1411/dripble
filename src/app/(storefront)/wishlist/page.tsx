"use client";

import { useContext, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Heart, HeartCrack, Loader2, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ProductPagination } from "@/components/ui/ProductPagination";
import { cartContext } from "@/app/_context/CartContextProvider";
import { toLegacyCartProduct } from "@/lib/storefrontProduct";
import { DEFAULT_PRODUCT_PAGE_SIZE, useProducts } from "@/hooks/useProducts";
import type { IProduct } from "@/interfaces/IProduct";

export default function WishlistUI() {
  const { wishlist, reconcileWishlist, removeWishlistProduct, addProductToCart } = useContext(cartContext);
  const { products, loading, error } = useProducts({ limit: null });
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>({});
  const currentProducts = useMemo(
    () => new Map(products.map((product) => [product._id, toLegacyCartProduct(product)])),
    [products],
  );

  useEffect(() => {
    if (!loading && !error) reconcileWishlist(Array.from(currentProducts.values()));
  }, [currentProducts, error, loading, reconcileWishlist]);

  const displayedProducts: IProduct[] = error
    ? wishlist
    : loading
      ? []
      : wishlist.flatMap((savedProduct) => {
          const current = currentProducts.get(savedProduct._id);
          return current ? [current] : [];
        });

  const totalPages = Math.ceil(displayedProducts.length / DEFAULT_PRODUCT_PAGE_SIZE);
  const visibleProducts = displayedProducts.slice((page - 1) * DEFAULT_PRODUCT_PAGE_SIZE, page * DEFAULT_PRODUCT_PAGE_SIZE);

  useEffect(() => {
    if (page > Math.max(1, totalPages)) setPage(Math.max(1, totalPages));
  }, [page, totalPages]);

  async function handleRemove(productId: string) {
    setLoadingId(productId);
    removeWishlistProduct(productId);
    toast.success("Product removed from wishlist");
    setLoadingId(null);
  }

  async function handleAddToCart(product: IProduct) {
    if (error || product.quantity <= 0) return;
    const hasSizeCatalog = Array.isArray(product.sizes);
    const size = hasSizeCatalog ? selectedSizes[product._id] : undefined;
    const selectedOption = product.sizes?.find((option) => option.size === size);
    if (hasSizeCatalog && !selectedOption) {
      toast.error("Please select an available size");
      return;
    }
    setLoadingId(product._id);
    try {
      const added = addProductToCart(product, 1, size, selectedOption?.quantity ?? product.quantity);
      if (!added) {
        toast.error("This product or size is unavailable");
        return;
      }
      toast.success("Added to cart", { position: "top-center" });
    } catch {
      toast.error("Failed to add to cart");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-background py-8">
      <div className="container mx-auto px-4">
        <div className="mb-8 flex flex-wrap items-center gap-3">
          <Heart className="h-8 w-8 shrink-0 fill-primary/10 text-primary" />
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">My Wishlist</h1>
          <span className="rounded-full bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground">
            {wishlist.length} Items
          </span>
        </div>

        {error && (
          <div role="alert" className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-muted-foreground">
            Saved items are still on this device, but current product availability could not be checked. Adding items to cart is temporarily disabled.
          </div>
        )}

        {loading ? (
          <div className="flex min-h-[300px] items-center justify-center gap-3 text-muted-foreground" aria-live="polite">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading saved products…
          </div>
        ) : displayedProducts.length === 0 ? (
          <div className="flex min-h-[500px] flex-col items-center justify-center rounded-3xl border border-dashed bg-secondary/30 p-8 text-center">
            <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-secondary">
              <HeartCrack className="h-10 w-10 text-muted-foreground" />
            </div>
            <h2 className="mb-2 text-2xl font-semibold">Your wishlist is empty</h2>
            <p className="mb-8 max-w-md text-muted-foreground">You haven&apos;t saved any items yet. Start exploring our collection and add your favorite products here!</p>
            <Button asChild className="h-12 rounded-full px-8">
              <Link href="/products">Explore Products<ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {visibleProducts.map((item) => {
              const currentPrice = item.priceAfterDiscount
                ? Number(item.priceAfterDiscount)
                : item.price;
              const productHref = item.brand?._id === ""
                ? `/products/${item.slug}`
                : `/product/${item._id}`;
              const selectedOption = item.sizes?.find((option) => option.size === selectedSizes[item._id]);
              const sizeRequired = Array.isArray(item.sizes);

              return (
                <div key={item._id} className="group relative flex flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm transition-all hover:shadow-md">
                  <div className="relative aspect-square overflow-hidden bg-secondary/50">
                    <Link href={productHref}>
                      <Image src={item.imageCover || "/file.svg"} alt={item.title} fill unoptimized className="object-cover transition-transform duration-300 group-hover:scale-105" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleRemove(item._id)}
                      disabled={loadingId === item._id}
                      aria-label={`Remove ${item.title} from wishlist`}
                      className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-background/80 text-muted-foreground shadow-sm backdrop-blur-sm transition-colors hover:bg-background hover:text-destructive disabled:opacity-50"
                    >
                      {loadingId === item._id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">{item.brand?.name || "Club"}</div>
                    <Link href={productHref} className="mb-1 line-clamp-2 font-medium hover:underline">{item.title}</Link>
                    <p className="text-xs text-muted-foreground">{item.category?.name}{item.season ? ` · ${item.season}` : ""}</p>
                    <div className="mt-auto flex flex-col gap-3 pt-4 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className="text-lg font-bold">{currentPrice.toFixed(2)} EGP</p>
                        {currentPrice < item.price && <p className="text-xs text-muted-foreground line-through">{item.price.toFixed(2)} EGP</p>}
                        {!error && <p className="mt-1 text-xs text-muted-foreground">{item.quantity > 0 ? `${item.quantity} in stock` : "Out of stock"}</p>}
                        {error && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">Availability unknown</p>}
                      </div>
                      {sizeRequired && (
                        <select
                          aria-label={`Size for ${item.title}`}
                          value={selectedSizes[item._id] ?? ""}
                          onChange={(event) => setSelectedSizes((current) => ({ ...current, [item._id]: event.target.value }))}
                          className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-2 text-xs sm:h-9 sm:max-w-24"
                        >
                          <option value="">Size</option>
                          {item.sizes!.map((option) => <option key={option.size} value={option.size} disabled={option.quantity <= 0}>{option.size}{option.quantity <= 0 ? " · Out" : ""}</option>)}
                        </select>
                      )}
                      <Button
                        size="sm"
                        className="h-11 w-full cursor-pointer rounded-xl sm:h-9 sm:w-auto"
                        disabled={Boolean(error) || item.quantity <= 0 || loadingId === item._id || (sizeRequired && (!selectedOption || selectedOption.quantity <= 0))}
                        onClick={() => void handleAddToCart(item)}
                      >
                        {loadingId === item._id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShoppingCart className="mr-2 h-4 w-4" />}
                        Add
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {!loading && <ProductPagination page={page} totalPages={totalPages} onPageChange={setPage} />}
      </div>
    </div>
  );
}
