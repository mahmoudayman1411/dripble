"use client";

import { ProductCard } from "@/app/products/ProductCard";
import { useProducts } from "@/hooks/useProducts";
import { Button } from "@/components/ui/button";
import Link from "next/link.js";

const DISPLAY_LIMIT = 4;

export default function BestOffers() {
  const { products, loading, error } = useProducts({ bestOffers: true, limit: DISPLAY_LIMIT });

  return (
    <section className="bg-secondary py-16 lg:py-24" aria-labelledby="best-offers-title">
      <div className="container mx-auto px-4">
        <div className="mb-8 flex flex-col items-start justify-between gap-4 sm:mb-12 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <h2 id="best-offers-title" className="font-serif text-2xl font-bold sm:text-3xl md:text-4xl">Best Offers</h2>
            <p className="mt-2 text-muted-foreground">Shop our biggest discounts, sorted from highest to lowest.</p>
          </div>

          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
              <Link href={`/products?bestOffers=true`}>Show All</Link>
            </Button>
        </div>

        {loading ? <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4" aria-label="Loading Best Offers">
          {Array.from({ length: DISPLAY_LIMIT }).map((_, index) => <div key={index} className="aspect-[4/6] animate-pulse rounded-2xl border border-border bg-background/60" />)}
        </div> : error ? <div role="alert" className="rounded-2xl border border-dashed border-border bg-background/50 px-6 py-12 text-center">
          <p className="text-sm text-muted-foreground">Best Offers are unavailable right now.</p>
        </div> : products.length > 0 ? <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product._id} product={product} />
            ))}
          </div> : null}
      </div>
    </section>
  );
}
