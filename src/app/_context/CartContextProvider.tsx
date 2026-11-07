"use client";

import React, { createContext, ReactNode, useCallback, useEffect, useState } from "react";
import { GuestCartItem } from "@/interfaces/ICart";
import { IProduct } from "@/interfaces/IProduct";
import { cartItemKey, effectiveCartLineTotal, normalizeGuestCart, productStock, roundMoney } from "@/lib/cart";

const CART_STORAGE_KEY = "dripble-cart";
const WISHLIST_STORAGE_KEY = "dripble-wishlist";

function uniqueWishlist(products: IProduct[]): IProduct[] {
  const seen = new Set<string>();
  return products.filter((product) => {
    if (!product?._id || seen.has(product._id)) return false;
    seen.add(product._id);
    return true;
  });
}

type CartContextValue = {
  numOfCartItems: number;
  totalPriceOfCart: number;
  cartProducts: GuestCartItem[];
  removeCartItem: (productId: string, size?: string) => void;
  updateCartItemQuantity: (productId: string, size: string | undefined, quantity: number) => void;
  clearCart: () => void;
  wishlist: IProduct[];
  numOfwishs: number;
  setnumOfwishs: (value: number | ((prev: number) => number)) => void;
  toggleWishlist: (product: IProduct) => void;
  removeWishlistProduct: (productId: string) => void;
  reconcileWishlist: (activeProducts: IProduct[]) => void;
  addProductToCart: (product: IProduct, count?: number, size?: string, stock?: number) => boolean;
};

export const cartContext = createContext({} as CartContextValue);

export default function CartContextProvider({ children }: { children: ReactNode }) {
  const [savedState] = useState(() => {
    if (typeof window === "undefined") return { cart: [] as GuestCartItem[], wishlist: [] as IProduct[] };
    try {
      const cart = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]") as unknown;
      const wishlist = JSON.parse(localStorage.getItem(WISHLIST_STORAGE_KEY) ?? "[]") as IProduct[];
      return {
        cart: normalizeGuestCart(cart),
        wishlist: uniqueWishlist(wishlist),
      };
    } catch {
      localStorage.removeItem(CART_STORAGE_KEY);
      localStorage.removeItem(WISHLIST_STORAGE_KEY);
      return { cart: [] as GuestCartItem[], wishlist: [] as IProduct[] };
    }
  });
  const [cartProducts, setcartProducts] = useState<GuestCartItem[]>(savedState.cart);
  const [wishlist, setWishlist] = useState<IProduct[]>(savedState.wishlist);
  const [hydrated] = useState(true);

  useEffect(() => {
    if (hydrated) localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartProducts));
  }, [cartProducts, hydrated]);

  useEffect(() => {
    if (hydrated) localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
  }, [wishlist, hydrated]);

  const totalPriceOfCart = roundMoney(cartProducts.reduce((sum, item) => sum + effectiveCartLineTotal(item), 0));
  const numOfwishs = wishlist.length;

  function setnumOfwishs(value: number | ((prev: number) => number)) {
    setWishlist((current) => {
      const nextCount = typeof value === "function" ? value(current.length) : value;
      return current.slice(0, Math.max(0, nextCount));
    });
  }

  function addProductToCart(product: IProduct, count = 1, size?: string, stock?: number): boolean {
    if (!Number.isSafeInteger(count) || count <= 0) return false;
    const currentStock = productStock(product, size, stock);
    if (currentStock <= 0) return false;

    const existing = cartProducts.find((item) => cartItemKey(item.product._id, item.size) === cartItemKey(product._id, size));
    const remaining = currentStock - (existing?.count ?? 0);
    if (remaining <= 0 || count > remaining) return false;
    const safeCount = count;

    setcartProducts((current) => {
      const currentLine = current.find((item) => cartItemKey(item.product._id, item.size) === cartItemKey(product._id, size));
      if (currentLine) {
        return current.map((item) =>
          cartItemKey(item.product._id, item.size) === cartItemKey(product._id, size)
            ? { ...item, product, price: product.price, priceAfterDiscount: product.priceAfterDiscount, count: Math.min(currentStock, item.count + safeCount), stock: currentStock }
            : item,
        );
      }
      return [
        ...current,
        {
          _id: product._id,
          count: safeCount,
          price: product.price,
          priceAfterDiscount: product.priceAfterDiscount,
          size,
          stock: currentStock,
          product,
        },
      ];
    });
    setWishlist((current) => {
      const next = current.filter((item) => item._id !== product._id);
      return next.length === current.length ? current : next;
    });
    return true;
  }

  function removeCartItem(productId: string, size?: string) {
    const key = cartItemKey(productId, size);
    setcartProducts((current) => current.filter((item) => cartItemKey(item.product._id, item.size) !== key));
  }

  function updateCartItemQuantity(productId: string, size: string | undefined, quantity: number) {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return;
    const key = cartItemKey(productId, size);
    setcartProducts((current) => current.map((item) => {
      if (cartItemKey(item.product._id, item.size) !== key) return item;
      const stock = productStock(item.product, item.size, item.stock);
      if (stock <= 0) return item;
      return { ...item, count: Math.min(stock, Math.max(1, quantity)), stock };
    }));
  }

  function clearCart() {
    setcartProducts([]);
  }

  const toggleWishlist = useCallback((product: IProduct) => {
    setWishlist((current) => {
      const normalized = uniqueWishlist(current);
      return normalized.some((item) => item._id === product._id)
        ? normalized.filter((item) => item._id !== product._id)
        : [...normalized, product];
    });
  }, []);

  const removeWishlistProduct = useCallback((productId: string) => {
    setWishlist((current) => current.filter((product) => product._id !== productId));
  }, []);

  const reconcileWishlist = useCallback((activeProducts: IProduct[]) => {
    const activeById = new Map(activeProducts.map((product) => [product._id, product]));
    setWishlist((current) => uniqueWishlist(current)
      .flatMap((saved) => {
        const currentProduct = activeById.get(saved._id);
        return currentProduct ? [currentProduct] : [];
      }));
  }, []);

  return (
    <cartContext.Provider
      value={{
        numOfCartItems: cartProducts.reduce((sum, item) => sum + item.count, 0),
        totalPriceOfCart,
        cartProducts,
        removeCartItem,
        updateCartItemQuantity,
        clearCart,
        wishlist,
        numOfwishs,
        setnumOfwishs,
        toggleWishlist,
        removeWishlistProduct,
        reconcileWishlist,
        addProductToCart,
      }}
    >
      {children}
    </cartContext.Provider>
  );
}
