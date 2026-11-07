"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import { CheckCircle2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function OrderConfirmationPage() {
  const searchParams = useSearchParams();
  const orderNumber = searchParams.get("orderNumber") ?? "";
  const whatsappUrl = useSyncExternalStore(
    () => () => undefined,
    () => /^DRP-\d{8}-[A-F0-9]{6}$/.test(orderNumber)
      ? sessionStorage.getItem(`dripble-order-confirmation:${orderNumber}`) ?? ""
      : "",
    () => "",
  );

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-4 py-12 text-center">
      <CheckCircle2 className="h-14 w-14 text-green-600" aria-hidden="true" />
      <h1 className="mt-5 text-3xl font-bold">Your order is saved</h1>
      {orderNumber ? <p className="mt-3 text-lg">Order number: <strong>{orderNumber}</strong></p> : null}
      <p className="mt-4 max-w-xl text-muted-foreground">Your order has been recorded by Dripble Store. WhatsApp opening does not send the message automatically. Review the prepared order message in WhatsApp and press Send to contact the store.</p>
      {whatsappUrl ? <Button asChild className="mt-6"><a href={whatsappUrl} target="_blank" rel="noreferrer">Open WhatsApp message <ExternalLink className="ml-2 h-4 w-4" /></a></Button> : <p className="mt-6 text-sm text-muted-foreground">If WhatsApp did not open, contact the store at 01275461223 and provide your order number.</p>}
      <Button asChild variant="link" className="mt-2"><Link href="/my-orders">View My Orders</Link></Button>
      <Button asChild variant="outline" className="mt-3"><Link href="/products">Continue shopping</Link></Button>
    </main>
  );
}
