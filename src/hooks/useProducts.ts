"use client";

import { useEffect, useState } from "react";
import type { ProductCategory, ProductSeason, ProductsApiResponse, StorefrontProduct } from "@/types/product";
import { toProduct } from "@/lib/storefrontProduct";

export const DEFAULT_PRODUCT_PAGE_SIZE = 20;

export function useProducts(filters: { season?: ProductSeason; category?: ProductCategory; search?: string; featured?: boolean; bestOffers?: boolean; page?: number; limit?: number | null }) {
  const season = filters.season;
  const category = filters.category;
  const search = filters.search?.trim();
  const featured = filters.featured;
  const bestOffers = filters.bestOffers ?? false;
  const page = filters.page ?? 1;
  const limit = filters.limit === undefined ? DEFAULT_PRODUCT_PAGE_SIZE : filters.limit;
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [pagination, setPagination] = useState({ total: 0, page, limit: limit ?? 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    async function loadProducts() {
      try {
        const params = new URLSearchParams();
        if (season) params.set("season", season);
        if (category) params.set("category", category);
        if (search) params.set("search", search);
        if (featured !== undefined) params.set("featured", String(featured));
        if (bestOffers) params.set("bestOffers", "true");
        const requestPage = limit === null ? 1 : page;
        const requestLimit = limit === null ? 100 : limit;
        params.set("page", String(requestPage));
        params.set("limit", String(requestLimit));
        const fetchPage = async (requestedPage: number) => {
          params.set("page", String(requestedPage));
          const response = await fetch(`/api/products?${params.toString()}`, {
            cache: "no-store",
            signal: controller.signal,
          });
          const result = (await response.json()) as ProductsApiResponse;
          if (!response.ok || !result.success || !Array.isArray(result.data)) {
            throw new Error(result.error || "Unable to load products");
          }
          return result;
        };
        const result = await fetchPage(requestPage);
        let allProducts = result.data ?? [];
        if (limit === null) {
          for (let nextPage = 2; nextPage <= (result.totalPages ?? 1); nextPage += 1) {
            const nextResult = await fetchPage(nextPage);
            allProducts = allProducts.concat(nextResult.data ?? []);
          }
        }

        setProducts(allProducts.map(toProduct));
        setPagination({
          total: result.total ?? result.count ?? result.data?.length ?? 0,
          page: result.page ?? requestPage,
          limit: result.limit ?? requestLimit,
          totalPages: result.totalPages ?? 1,
        });
      } catch (fetchError) {
        if (controller.signal.aborted) return;
        setError(fetchError instanceof Error ? fetchError.message : "Unable to load products");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadProducts();
    return () => controller.abort();
  }, [season, category, search, featured, bestOffers, page, limit]);

  return { products, loading, error, pagination };
}
