"use client"

import React, { useContext, useState } from 'react'
import { Button } from './button'
import { cartContext } from '@/app/_context/CartContextProvider'
import { ShoppingBag } from 'lucide-react';
import { IProduct } from '@/interfaces/IProduct'

export default function ProductBtn({isOutOfStock , product}: { isOutOfStock: boolean; product: IProduct }) {

  const {addProductToCart}= useContext(cartContext)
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
                className="flex-1 h-11 rounded-xl font-medium cursor-pointer"
  onClick={handleAddToCart}
  disabled={isOutOfStock || loading}
              >
                <ShoppingBag className="mr-2 h-4 w-4" />
                {isOutOfStock ? "Out of Stock" : "Add to Cart"}
              </Button>
  )
}
