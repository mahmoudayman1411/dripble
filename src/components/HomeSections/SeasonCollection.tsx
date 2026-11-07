"use client";

import Link from "next/link";
import { ProductCard } from "@/app/products/ProductCard";
import { Button } from "@/components/ui/button";
import { useProducts } from "@/hooks/useProducts";
import type { ProductSeason } from "@/types/product";

const DISPLAY_LIMIT = 5;

export default function SeasonCollection({ season }: { season: ProductSeason }) {
  const { products, loading, error, pagination } = useProducts({ season });
  const visibleProducts = products.slice(0, DISPLAY_LIMIT);
  const seasonLabel = season.toLowerCase();

  return (
    <section className="bg-secondary py-16 lg:py-24">
      <div className="container mx-auto px-4">
        <div className="mb-8 flex flex-col items-start justify-between gap-4 sm:mb-12 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <h2 className="font-serif text-2xl font-bold sm:text-3xl md:text-4xl">{season} Collection</h2>
            <p className="mt-2 text-muted-foreground">{`Explore our ${seasonLabel} football shirts and essentials`}</p>
          </div>
          {pagination.total > DISPLAY_LIMIT && (
            <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
              <Link href={`/products?season=${season}`}>Show All</Link>
            </Button>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-5" aria-label={`Loading ${seasonLabel} products`}>
            {Array.from({ length: DISPLAY_LIMIT }).map((_, index) => (
              <div key={index} className="aspect-[4/6] animate-pulse rounded-2xl border border-border bg-background/60" />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-dashed border-border bg-background/50 px-6 py-12 text-center">
            <p className="text-sm text-muted-foreground">{season} products are unavailable right now.</p>
          </div>
        ) : visibleProducts.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-5">
            {visibleProducts.map((product) => (
              <ProductCard key={product._id} product={product} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-background/50 px-6 py-12 text-center">
            <p className="text-sm text-muted-foreground">No {seasonLabel} products are available yet.</p>
          </div>
        )}
      </div>
    </section>
  );
}
