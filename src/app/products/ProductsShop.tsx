"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Breadcrumb from "@/components/ui/breadcrumb";
import { ProductCard } from "@/app/products/ProductCard";
import { useProducts } from "@/hooks/useProducts";
import { ProductPagination } from "@/components/ui/ProductPagination";
import { PRODUCT_CATEGORIES, PRODUCT_SEASONS, type ProductCategory, type ProductSeason } from "@/types/product";

export default function ProductsShop({ initialSeason, initialCategory, initialSearch = "", initialPage = 1, initialBestOffers = false }: { initialSeason?: ProductSeason; initialCategory?: ProductCategory; initialSearch?: string; initialPage?: number; initialBestOffers?: boolean }) {
  const router = useRouter();
  const { products, loading, error, pagination } = useProducts({ season: initialSeason, category: initialCategory, search: initialSearch, bestOffers: initialBestOffers, page: initialPage });

  function changePage(page: number) {
    const params = new URLSearchParams();
    if (initialSeason) params.set("season", initialSeason);
    if (initialCategory) params.set("category", initialCategory);
    if (initialSearch) params.set("search", initialSearch);
    if (initialBestOffers) params.set("bestOffers", "true");
    if (page > 1) params.set("page", String(page));
    router.push(`/products${params.size ? `?${params.toString()}` : ""}`, { scroll: false });
  }

  function changeSeason(value: string) {
    const params = new URLSearchParams();
    if (PRODUCT_SEASONS.includes(value as ProductSeason)) params.set("season", value);
    if (initialCategory) params.set("category", initialCategory);
    if (initialSearch) params.set("search", initialSearch);
    if (initialBestOffers) params.set("bestOffers", "true");
    params.delete("page");
    router.push(`/products${params.size ? `?${params.toString()}` : ""}`);
  }

  function changeCategory(value: string) {
    const params = new URLSearchParams();
    if (initialSeason) params.set("season", initialSeason);
    if (PRODUCT_CATEGORIES.includes(value as ProductCategory)) params.set("category", value);
    if (initialSearch) params.set("search", initialSearch);
    if (initialBestOffers) params.set("bestOffers", "true");
    router.push(`/products${params.size ? `?${params.toString()}` : ""}`);
  }


  const pageTitle = initialBestOffers
    ? "Best Offers"
    : initialSearch
    ? `Search results for “${initialSearch}”`
    : initialCategory
      ? `${initialCategory} Products`
      : initialSeason
        ? `${initialSeason} Collection`
        : "All Products";

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-screen-xl px-4 py-10 sm:px-6 lg:px-8">
        <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Products" }]} />

        <div className="mb-10 mt-4 rounded-3xl border border-border/60 bg-secondary/40 p-6 shadow-sm backdrop-blur-xl sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                {pageTitle}
              </h1>
              <p className="mt-2 max-w-md text-sm text-muted-foreground">{initialBestOffers ? "Shop active products with valid discounts, sorted by highest discount." : initialSearch ? "Products matching your search." : "Explore our latest collection and find what you need."}</p>
            </div>


            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="category-filter" className="text-sm font-medium">Category</label>
              <select
                id="category-filter"
                value={initialCategory ?? "all"}
                onChange={(event) => changeCategory(event.target.value)}
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="all">All Categories</option>
                {PRODUCT_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </div>


            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="season-filter" className="text-sm font-medium">Season</label>
              <select
                id="season-filter"
                value={initialSeason ?? "all"}
                onChange={(event) => changeSeason(event.target.value)}
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="all">All seasons</option>
                {PRODUCT_SEASONS.map((season) => <option key={season} value={season}>{season}</option>)}
              </select>
              <span className="inline-flex items-center rounded-full border border-border bg-background px-4 py-1.5 text-sm font-medium text-foreground shadow-sm">
                {loading ? "Loading products…" : `${pagination.total} Products`}
              </span>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-label="Loading products">
            {Array.from({ length: 20 }).map((_, index) => (
              <div key={index} className="aspect-[4/6] animate-pulse rounded-2xl border border-border bg-secondary/50" />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="rounded-3xl border border-dashed border-border bg-secondary/30 px-6 py-16 text-center">
            <h2 className="text-lg font-semibold">Products are unavailable</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{error}</p>
          </div>
        ) : products.length > 0 ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {products.map((product) => <ProductCard key={product._id} product={product} />)}
            </div>
            <ProductPagination page={pagination.page} totalPages={pagination.totalPages} onPageChange={changePage} />
          </>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-secondary/30 py-24 text-center">
            <h2 className="text-lg font-semibold">No products found</h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">Looks like there are no products available right now.</p>
            <Link href="/products" className="mt-6 inline-flex rounded-xl bg-foreground px-5 py-2 text-sm font-medium text-background hover:opacity-90">Browse all products</Link>
          </div>
        )}
      </div>
    </div>
  );
}
