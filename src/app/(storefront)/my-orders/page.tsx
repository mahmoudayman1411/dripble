"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { readOrderCredentials } from "@/lib/order-access-client";

type OrderSummary = {
  orderNumber: string;
  status: string;
  createdAt: string | null;
  items: { name: string; size: string; quantity: number }[];
  total: number;
};

const CANCELLABLE_ORDER_STATUSES = new Set(["Pending", "Confirmed", "Processing"]);

export default function MyOrdersPage() {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancellingOrder, setCancellingOrder] = useState<string | null>(null);

  const fetchOrders = useCallback(async (): Promise<OrderSummary[]> => {
    const credentials = readOrderCredentials();
    if (credentials.length === 0) return [];
    const response = await fetch("/api/orders/access", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credentials }),
    });
    const result = await response.json() as { success?: boolean; orders?: OrderSummary[]; error?: string };
    if (!response.ok || !result.success) throw new Error(result.error ?? "Could not load your orders.");
    return result.orders ?? [];
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadOrders() {
      try {
        const result = await fetchOrders();
        if (!cancelled) setOrders(result);
      } catch {
        if (!cancelled) setError("We could not load your orders. Check your connection and try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadOrders();
    return () => { cancelled = true; };
  }, [fetchOrders]);

  async function retry() {
    setError("");
    setLoading(true);
    try {
      setOrders(await fetchOrders());
    } catch {
      setError("We could not load your orders. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function cancelOrder(order: OrderSummary) {
    if (!CANCELLABLE_ORDER_STATUSES.has(order.status) || cancellingOrder) return;
    if (!window.confirm(`Cancel order ${order.orderNumber}? Reserved items will be returned to stock.`)) return;
    const credential = readOrderCredentials().find((entry) => entry.orderNumber === order.orderNumber);
    if (!credential) {
      toast.error("This order's access credential is unavailable in this browser.");
      return;
    }

    setCancellingOrder(order.orderNumber);
    try {
      const response = await fetch(`/api/orders/access/${encodeURIComponent(order.orderNumber)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: credential.accessToken }),
      });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error ?? "Unable to cancel this order.");

      setOrders((current) => current.map((item) => item.orderNumber === order.orderNumber ? { ...item, status: "Cancelled" } : item));
      try {
        setOrders(await fetchOrders());
      } catch {
        // Keep the successful cancellation visible if the follow-up status read fails.
      }
      toast.success("Order cancelled successfully.");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Unable to cancel this order. Please try again.");
    } finally {
      setCancellingOrder(null);
    }
  }

  return (
    <main className="mx-auto min-h-[70vh] w-full max-w-screen-xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold">My Orders</h1>
      <p className="mt-2 text-muted-foreground">Orders saved on this browser are listed here.</p>
      {loading ? <p className="mt-8 text-muted-foreground" role="status">Loading your orders…</p> : null}
      {!loading && error ? <section className="mt-8 rounded-2xl border p-6"><p>{error}</p><Button className="mt-4" onClick={retry}>Try again</Button></section> : null}
      {!loading && !error && orders.length === 0 ? <section className="mt-8 rounded-2xl border p-8 text-center"><h2 className="text-xl font-semibold">No saved orders on this browser</h2><p className="mt-2 text-sm text-muted-foreground">Orders placed after guest tracking is enabled will appear here.</p><Button asChild className="mt-5"><Link href="/products">Shop products</Link></Button></section> : null}
      {!loading && !error && orders.length > 0 ? <div className="mt-8 grid gap-4">{orders.slice().sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")).map((order) => (
        <article key={order.orderNumber} className="rounded-2xl border p-5 sm:flex sm:items-center sm:justify-between">
          <div><div className="flex flex-wrap items-center gap-3"><h2 className="font-semibold">{order.orderNumber}</h2><span className="rounded-full bg-secondary px-3 py-1 text-xs">{order.status}</span></div>
            <p className="mt-2 text-sm text-muted-foreground">{order.createdAt ? new Date(order.createdAt).toLocaleString() : "Date unavailable"}</p>
            <p className="mt-2 text-sm">{order.items.map((item) => `${item.name} (${item.size}) × ${item.quantity}`).join(" · ")}</p>
            <p className="mt-2 font-semibold">{order.total.toFixed(2)} EGP</p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 sm:mt-0 sm:ml-4 sm:justify-end">
            <Button asChild variant="outline"><Link href={`/my-orders/${encodeURIComponent(order.orderNumber)}`}>Track order</Link></Button>
            {CANCELLABLE_ORDER_STATUSES.has(order.status) ? <Button
              type="button"
              variant="destructive"
              disabled={cancellingOrder !== null}
              onClick={() => void cancelOrder(order)}
            >{cancellingOrder === order.orderNumber ? "Cancelling…" : "Cancel order"}</Button> : null}
          </div>
        </article>
      ))}</div> : null}
    </main>
  );
}
