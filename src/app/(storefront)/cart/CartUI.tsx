"use client"

import Image from "next/image"
import Link from "next/link"
import {
  ArrowRight,
  Loader2,
  Trash2,
  ShoppingBag, 
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { useContext, useState } from "react"
import { cartContext } from "@/app/_context/CartContextProvider"
import { toast } from "sonner"
import { cartItemKey, effectiveProductPrice, productStock, roundMoney } from "@/lib/cart"

export default function CartUI() {
  const [loadingId, setLoadingId] = useState<{
    id: string | null
    type: "delete" | "inc" | "dec" | null
  }>({
    id: null,
    type: null,
  })

  const isLoading = (id: string, type: string) =>
    loadingId.id === id && loadingId.type === type

  const { numOfCartItems, totalPriceOfCart, cartProducts, removeCartItem, updateCartItemQuantity, clearCart } = useContext(cartContext)

  const itemKey = (item: (typeof cartProducts)[number]) => cartItemKey(item.product._id, item.size)

  const [clearLoading, setClearLoading] = useState(false)
  

  async function handleDelete(item: (typeof cartProducts)[number]) {
    const key = itemKey(item)
    setLoadingId({ id: key, type: "delete" })

    removeCartItem(item.product._id, item.size)
    toast.success("Removed from cart", { position: "top-center" })
    setLoadingId({ id: null, type: null })
  }

  async function handleUpdate(item: (typeof cartProducts)[number], count: number) {
    updateCartItemQuantity(item.product._id, item.size, count)
    setLoadingId({ id: null, type: null })
  }

  async function deleteAllCart() {
    setClearLoading(true)
    clearCart()
    toast.success("Cart cleared")
    setClearLoading(false)
  }


  if (!cartProducts || cartProducts.length === 0) {
    return (
      <div className="min-h-screen py-8">
        <div className="container mx-auto px-4">
          <div className="flex min-h-[400px] flex-col items-center justify-center rounded-2xl bg-secondary/50 border border-dashed">
            <ShoppingBag className="mb-4 h-16 w-16 text-muted-foreground" />
            <h2 className="text-xl font-medium mb-2">Your cart is empty</h2>
            <p className="text-muted-foreground mb-6">Looks like you haven&apos;t added anything to your cart yet.</p>

            <Button asChild className="rounded-full cursor-pointer">
              <Link href="/"> 
                Start Shopping
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen py-8">
      <div className="container mx-auto px-4">
        <div className="mb-8 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <h1 className="text-2xl font-bold sm:text-3xl">Shopping Cart</h1>

          <Button
            disabled={clearLoading || cartProducts.length === 0}
            variant="destructive"
            size="sm"
            className="min-h-11 cursor-pointer"
            onClick={deleteAllCart}
          >
            {clearLoading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="mr-2 h-4 w-4" />
            )}
            Clear Cart
          </Button>
        </div>

        <div className="grid gap-8 lg:grid-cols-3">
          {/* ITEMS */}
          <div className="lg:col-span-2">
            <div className="space-y-4">
              {cartProducts.map((item) => {
                const stock = productStock(item.product, item.size, item.stock)
                const unitPrice = effectiveProductPrice(item.product)
                const lineTotal = roundMoney(unitPrice * item.count)
                const originalLineTotal = roundMoney(item.product.price * item.count)
                return (
                <div
                  key={itemKey(item)}
                  className="min-w-0 rounded-2xl border bg-background shadow-sm"
                >
                  <div className="flex min-w-0 gap-3 p-3 sm:gap-4 sm:p-6">
                    {/* IMAGE */}
                    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-secondary sm:h-24 sm:w-24">
                      <Image
                        src={item.product.imageCover}
                        alt={item.product.title}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </div>

                    {/* INFO */}
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex min-w-0 justify-between gap-1">
                        <div className="min-w-0">
                          <Link
                            href={item.product.brand?._id === ""
                              ? `/products/${item.product.slug}`
                              : `/product/${item.product._id}`}
                            className="break-words font-medium hover:underline"
                          >
                            {item.product.title}
                          </Link>

                          {/* BRAND + CATEGORY */}
                          <div className="mt-1 text-xs text-muted-foreground space-y-1">
                            <p>{item.product.brand?.name}</p>
                            <p>{item.product.category?.name}</p>
                            {item.size && <p>Size: {item.size}</p>}
                            <p>quantity orderd : {item.count}</p>
                          </div>
                        </div>

                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-10 shrink-0 cursor-pointer"
                          disabled={isLoading(itemKey(item), "delete")}
                          aria-label={`Remove ${item.product.title}${item.size ? ` size ${item.size}` : ""} from cart`}
                          onClick={() => handleDelete(item)}
                        >
                          {isLoading(itemKey(item), "delete") ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
                )
              })}
            </div>
          </div>

          {/* SUMMARY */}
          <div>
            <div className="rounded-2xl border p-4 sm:p-6 lg:sticky lg:top-24">
              <h2 className="text-lg font-semibold">Order Summary</h2>

              <div className="flex justify-between gap-3 text-sm sm:text-base">
                <span>Cart Products</span>
                <span>{numOfCartItems} Products</span>
              </div>

              <div className="flex justify-between gap-3 text-sm sm:text-base">
                <span>Subtotal</span>
                <span>{totalPriceOfCart.toFixed(2)} EGP</span>
              </div>

              <div className="flex justify-between gap-3 text-sm sm:text-base">
                <span>Shipping</span>
                <span>When Governorate Selected</span>
              </div>

              <Separator className="my-6" />

              <div className="flex justify-between gap-3 font-semibold">
                <span>Total</span>
                <span>{totalPriceOfCart.toFixed(2)} EGP + Shipping</span>
              </div>

              <Link href={"/checkout"}>
                <Button className="mt-6 w-full cursor-pointer">
                  Checkout
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
