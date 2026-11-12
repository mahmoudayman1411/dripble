"use client"

import React from 'react'
import { Button } from '../ui/button'
import { ProductCard } from '@/app/products/ProductCard'
import Link from 'next/link.js'
import { useProducts } from '@/hooks/useProducts'

export default function FeaturedSection() {
  const { products, loading, error } = useProducts({ featured: true, limit: 5 })
  const featured = products.filter((product) => product.featured).slice(0, 4)

  return (
          <section className="bg-secondary py-16 lg:py-24">
        <div className="container mx-auto px-4">
<div className="mb-8 flex flex-col items-start justify-between gap-4 sm:mb-12 sm:flex-row sm:items-end">
  <div className="min-w-0">
    <h2 className="font-serif text-2xl font-bold sm:text-3xl md:text-4xl">
      Featured Products
    </h2>
    <p className="mt-2 text-muted-foreground">
      Handpicked items just for you
    </p>
  </div>

  <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
    <Link href="/products">
      Show All
    </Link>
  </Button>
</div>

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-5" aria-label="Loading featured products">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="aspect-[4/6] animate-pulse rounded-2xl border border-border bg-background/60" />
              ))}
            </div>
          ) : error ? (
            <div role="alert" className="rounded-2xl border border-dashed border-border bg-background/50 px-6 py-12 text-center">
              <p className="text-sm text-muted-foreground">Featured products are unavailable right now.</p>
            </div>
          ) : featured.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
              {featured.map((product) => (
                <ProductCard key={product._id} product={product} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border bg-background/50 px-6 py-12 text-center">
              <p className="text-sm text-muted-foreground">No featured products are available yet.</p>
            </div>
          )}
        </div>
      </section>
  )
}
