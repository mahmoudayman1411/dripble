import { IProduct } from "./IProduct"


export interface ICartItem {
  _id: string
  count: number
  price: number
  product: IProduct
}

/** Guest cart line variant; size is part of the line identity when present. */
export type GuestCartItem = ICartItem & { size?: string; stock?: number };

export interface ICart {
  cartId: string
  message: string
  numOfCartItems: number
  status: string
  data: {
    _id: string
    cartOwner: string
    products: ICartItem[]
    totalCartPrice: number
    createdAt: string
    updatedAt: string
    __v: number
  }
}
