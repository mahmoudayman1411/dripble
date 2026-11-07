import { IProduct } from "./IProduct";

export interface CartItemType {
  count:number,
  price:number,
  product : IProduct
}