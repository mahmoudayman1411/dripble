"use client"

import React, { useContext, useState } from 'react'
import { Button } from './button'
import { Loader2, ShoppingCart } from 'lucide-react'
import { cartContext } from '@/app/_context/CartContextProvider'
import { IProduct } from '@/interfaces/IProduct'

export default function CardBtn({isOutOfStock , product}: { isOutOfStock: boolean; product: IProduct }) {

  const { addProductToCart }= useContext(cartContext)
  const [loading, setLoading] = useState(false)

  async function handleAddToCart(e: React.MouseEvent){
  e.preventDefault()
  e.stopPropagation()
  try {
    setLoading(true)
    const added = addProductToCart(product)
    if (!added) return
  } finally {
    setLoading(false)
  }


  }



  return (
            <Button
  size="sm"
  className="h-8 cursor-pointer flex-1 rounded-xl bg-background/95 text-[11px] font-semibold text-foreground shadow-sm backdrop-blur-sm hover:bg-background disabled:opacity-60"
  onClick={handleAddToCart}
  disabled={isOutOfStock || loading}
>
  {loading ? (
    <>
      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
      Adding...
    </>
  ) : (
    <>
      <ShoppingCart className="mr-1.5 h-3.5 w-3.5" />
      {isOutOfStock ? "Unavailable" : "Add to cart"}
    </>
  )}
</Button>
  )
}
