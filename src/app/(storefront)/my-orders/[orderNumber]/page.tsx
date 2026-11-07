"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type OrderDetail = {
  orderNumber: string;
  customer: { fullName: string; phone: string; governorateLabel: string; address: string } | null;
  items: { name: string; size: string; quantity: number; unitPrice: number; lineTotal: number }[];
  productsSubtotal: number;
  shippingFee: number;
  total: number;
  status: string;
  createdAt: string | null;
};

const STEPS = ["Pending", "Confirmed", "Shipped", "Delivered"];

export default function MyOrderDetailsPage() {
  const params = useParams<{ orderNumber: string }>();
  const orderNumber = decodeURIComponent(params.orderNumber);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadOrder() {
      try {
        const credentials: unknown = JSON.parse(localStorage.getItem("dripble-order-access") ?? "[]");
        const credential = Array.isArray(credentials)
          ? credentials.find((entry) => entry && typeof entry === "object" && entry.orderNumber === orderNumber && typeof entry.accessToken === "string") as { accessToken: string } | undefined
          : undefined;
        if (!credential) {
          if (!cancelled) setError("This order is not saved on this browser, or its access credential is unavailable.");
          return;
        }
        const response = await fetch(`/api/orders/access/${encodeURIComponent(orderNumber)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken: credential.accessToken }),
        });
        const result = await response.json() as { success?: boolean; order?: OrderDetail; error?: string };
        if (!response.ok || !result.success || !result.order) throw new Error("Order not found or access denied.");
        if (!cancelled) setOrder(result.order);
      } catch {
        if (!cancelled) setError("Order not found or access denied. Check that you are using the browser where the order was placed.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadOrder();
    return () => { cancelled = true; };
  }, [orderNumber]);

  const cancelled = order?.status.toLowerCase() === "cancelled";
  const currentStep = STEPS.findIndex((step) => step.toLowerCase() === order?.status.toLowerCase());

  return (
    <main className="mx-auto min-h-[70vh] w-full max-w-3xl px-4 py-10 sm:px-6">
      <Link href="/my-orders" className="text-sm text-muted-foreground hover:text-foreground">← My Orders</Link>
      {loading ? <p className="mt-8 text-muted-foreground" role="status">Loading order details…</p> : null}
      {!loading && error ? <section className="mt-6 rounded-2xl border p-6"><h1 className="text-xl font-semibold">Order unavailable</h1><p className="mt-2 text-muted-foreground">{error}</p><Button asChild variant="outline" className="mt-5"><Link href="/my-orders">Back to My Orders</Link></Button></section> : null}
      {!loading && order ? <>
        <header className="mt-6 min-w-0"><h1 className="break-all text-2xl font-bold sm:text-3xl">Order {order.orderNumber}</h1><p className="mt-2 text-muted-foreground">{order.createdAt ? new Date(order.createdAt).toLocaleString() : "Date unavailable"}</p></header>
        <section className="mt-6 rounded-2xl border p-5"><div className="flex items-center justify-between"><h2 className="font-semibold">Status</h2><span className="rounded-full bg-secondary px-3 py-1 text-sm">{order.status}</span></div>
          {cancelled ? <p className="mt-4 rounded-lg bg-destructive/10 p-4 font-medium text-destructive">This order was cancelled.</p> : <ol className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">{STEPS.map((step, index) => <li key={step} className="flex items-center gap-2"><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${index <= currentStep ? "bg-foreground text-background" : "bg-secondary text-muted-foreground"}`}>{index + 1}</span><span className={index <= currentStep ? "font-medium" : "text-muted-foreground"}>{step}</span></li>)}</ol>}
        </section>
        <section className="mt-5 rounded-2xl border p-4 sm:p-5"><h2 className="font-semibold">Products</h2><div className="mt-4 divide-y">{order.items.map((item, index) => <div key={`${item.name}-${item.size}-${index}`} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"><div className="min-w-0"><p className="break-words font-medium">{item.name}</p><p className="text-sm text-muted-foreground">Size {item.size} · Qty {item.quantity} · {item.unitPrice.toFixed(2)} EGP each</p></div><span className="font-medium sm:shrink-0">{item.lineTotal.toFixed(2)} EGP</span></div>)}</div>
          <div className="mt-4 space-y-2 border-t pt-4 text-sm"><div className="flex justify-between"><span>Products subtotal</span><span>{order.productsSubtotal.toFixed(2)} EGP</span></div><div className="flex justify-between"><span>Shipping</span><span>{order.shippingFee.toFixed(2)} EGP</span></div><div className="flex justify-between text-base font-bold"><span>Final total</span><span>{order.total.toFixed(2)} EGP</span></div></div>
        </section>
        {order.customer ? <section className="mt-5 rounded-2xl border p-5"><h2 className="font-semibold">Shipping address</h2><p className="mt-3">{order.customer.fullName}</p><p>{order.customer.phone}</p><p>{order.customer.governorateLabel}</p><p>{order.customer.address}</p></section> : null}
      </> : null}
    </main>
  );
}
