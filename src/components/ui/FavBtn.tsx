"use client"

import React, { useContext } from 'react'
import { Heart } from 'lucide-react'
import { cn } from '@/lib/utils'
import { cartContext } from '@/app/_context/CartContextProvider'

export default function FavBtn({ product }: { product: import('@/interfaces/IProduct').IProduct }) {
  const { wishlist, toggleWishlist } = useContext(cartContext)
  const wishlistActive = wishlist.some((item) => item._id === product._id)

  async function handleWishlist(e: React.MouseEvent) {
    e.preventDefault()
    
    toggleWishlist(product)
  }

  return (
    <button
      onClick={handleWishlist}
      className={cn(
        "absolute top-2.5 right-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full border bg-background/90 backdrop-blur-sm shadow-sm transition-all duration-200",
        "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:translate-y-1 sm:group-hover:translate-y-0 cursor-pointer",
        wishlistActive
          ? "border-red-200 bg-red-50 text-red-500 dark:bg-red-950 dark:border-red-800"
          : "border-border text-muted-foreground hover:text-foreground hover:border-border/80",
      )}
      aria-label={wishlistActive ? "Remove from wishlist" : "Add to wishlist"}
    >
      <Heart
          className="h-3.5 w-3.5"
          fill={wishlistActive ? "currentColor" : "none"}
        />
    </button>
  )
}
