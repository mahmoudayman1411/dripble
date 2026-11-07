"use server"

import { IShippingAddress } from "@/interfaces/order";

export async function createCashOrder(cartId:string , shippingAddress:IShippingAddress) {


  const res =await fetch(`https://ecommerce.routemisr.com/api/v2/orders/${cartId}` , {

    headers:{
      "Content-Type" : "application/json"
    },

    method :"POST",

    body: JSON.stringify(shippingAddress)
  })

  const finalRes = await res.json()
  return finalRes
  
}






export async function createVisaOrder(cartId:string , shippingAddress:IShippingAddress) {


  const res =await fetch(`https://ecommerce.routemisr.com/api/v1/orders/checkout-session/${cartId}?url=http://localhost:3000` , {

    headers:{
      "Content-Type" : "application/json"
    },

    method :"POST",

    body: JSON.stringify(shippingAddress)
  })

  const finalRes = await res.json()
  return finalRes
  
}
