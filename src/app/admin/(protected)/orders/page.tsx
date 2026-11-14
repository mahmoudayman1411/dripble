"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  Search,
  ShoppingBag,
  X,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderStatusBadge } from "@/components/admin/OrderStatusBadge";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/order-status-policy";

type AdminOrderRow = {
  orderNumber: string;
  source?: "website" | "manual";
  customer: { fullName: string; phone: string } | null;
  createdAt: string | null;
  total: number;
  status: string;
};
type SaleProduct = { id: string; name: string; sizes: { size: string; quantity: number }[] };
type Pagination = {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};
type ListResponse = {
  success?: boolean;
  data?: AdminOrderRow[];
  pagination?: Pagination;
  error?: string;
};

function formatDate(value: string | null) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-EG", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function formatEgp(value: number) {
  return `${new Intl.NumberFormat("en-EG", { maximumFractionDigits: 2 }).format(value)} EGP`;
}

function LoadingState() {
  return (
    <div className="space-y-3 p-4" role="status" aria-label="Loading orders">
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className="h-14 w-full rounded-lg" />
      ))}
    </div>
  );
}

export default function AdminOrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 0,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [saleOpen, setSaleOpen] = useState(false);
  const [saleProducts, setSaleProducts] = useState<SaleProduct[]>([]);
  const [saleProductId, setSaleProductId] = useState("");
  const [saleSize, setSaleSize] = useState("");
  const [saleQuantity, setSaleQuantity] = useState("1");
  const [soldPrice, setSoldPrice] = useState("");
  const [saleBusy, setSaleBusy] = useState(false);
  const [saleError, setSaleError] = useState("");
  const [saleSuccess, setSaleSuccess] = useState("");
  const saleIdempotencyKey = useRef<string | null>(null);

  const selectedProduct = saleProducts.find((product) => product.id === saleProductId);
  const selectedSize = selectedProduct?.sizes.find((item) => item.size === saleSize);

  async function openManualSale() {
    setSaleOpen(true);
    setSaleError("");
    if (!saleIdempotencyKey.current) saleIdempotencyKey.current = crypto.randomUUID();
    try {
      const response = await fetch("/api/admin/orders/manual-sale", { cache: "no-store" });
      const result = await response.json() as { success?: boolean; data?: SaleProduct[]; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error ?? "Unable to load products.");
      setSaleProducts(result.data ?? []);
    } catch (reason) {
      setSaleError(reason instanceof Error ? reason.message : "Unable to load products.");
    }
  }

  async function submitManualSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaleBusy(true);
    setSaleError("");
    setSaleSuccess("");
    try {
      const response = await fetch("/api/admin/orders/manual-sale", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": saleIdempotencyKey.current ?? (saleIdempotencyKey.current = crypto.randomUUID()) },
        body: JSON.stringify({ productId: saleProductId, size: saleSize, quantity: Number(saleQuantity), soldPrice: Number(soldPrice) }),
      });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error ?? "Unable to record manual sale.");
      setSaleOpen(false);
      saleIdempotencyKey.current = null;
      setSaleSuccess("Manual sale recorded successfully.");
      setPage(1);
      setRetryKey((value) => value + 1);
    } catch (reason) {
      setSaleError(reason instanceof Error ? reason.message : "Unable to record manual sale.");
    } finally {
      setSaleBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (search.trim()) params.set("search", search.trim());
    if (status) params.set("status", status);
    if (from) params.set("from", from);
    if (to) params.set("to", to);

    setLoading(true);
    setError("");
    const timer = window.setTimeout(
      async () => {
        try {
          const response = await fetch(
            `/api/admin/orders?${params.toString()}`,
            { signal: controller.signal, cache: "no-store" },
          );
          const result = (await response.json()) as ListResponse;
          if (!response.ok || !result.success || !result.pagination)
            throw new Error(result.error ?? "Unable to load orders.");
          setOrders(result.data ?? []);
          setPagination(result.pagination);
        } catch (reason) {
          if (controller.signal.aborted) return;
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load orders. Please try again.",
          );
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      },
      search ? 300 : 0,
    );

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [page, search, status, from, to, retryKey]);

  const resetFilters = useCallback(() => {
    setSearch("");
    setStatus("");
    setFrom("");
    setTo("");
    setPage(1);
  }, []);

  function handleFiltersSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
  }

  const start =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const end = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <section className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Orders</h1>
          <p className="mt-2 text-slate-600">
            Search, review, and track customer orders.
          </p>
        </div>
        <div className="flex items-center gap-3"><div className="text-sm text-slate-500">
          {pagination.total} {pagination.total === 1 ? "order" : "orders"}
        </div><Button onClick={() => void openManualSale()} className="bg-violet-700 hover:bg-violet-800"><Plus className="mr-2 size-4" />Add Manual Sale</Button></div>
      </header>
      {saleSuccess ? <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{saleSuccess}</p> : null}
      {saleOpen ? <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSaleOpen(false); }}><form onSubmit={(event) => void submitManualSale(event)} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-6 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="manual-sale-title">
        <div><h2 id="manual-sale-title" className="text-xl font-semibold">Add Manual Sale</h2><p className="mt-1 text-sm text-slate-500">Record a sale and deduct the selected stock.</p></div>
        <label className="block space-y-1 text-sm font-medium">Product<select required value={saleProductId} onChange={(event) => { setSaleProductId(event.target.value); setSaleSize(""); }} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3"><option value="">Select a product</option>{saleProducts.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
        <label className="block space-y-1 text-sm font-medium">Size<select required value={saleSize} onChange={(event) => setSaleSize(event.target.value)} disabled={!selectedProduct} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3"><option value="">Select a size</option>{selectedProduct?.sizes.filter((item) => item.quantity > 0).map((item) => <option key={item.size} value={item.size}>{item.size} · {item.quantity} available</option>)}</select></label>
        <label className="block space-y-1 text-sm font-medium">Quantity<Input required type="number" min="1" max={selectedSize?.quantity ?? undefined} step="1" value={saleQuantity} onChange={(event) => setSaleQuantity(event.target.value)} /></label>
        <label className="block space-y-1 text-sm font-medium">Sold Price<Input required type="number" min="0.01" step="0.01" value={soldPrice} onChange={(event) => setSoldPrice(event.target.value)} /></label>
        {saleError ? <p role="alert" className="text-sm text-red-700">{saleError}</p> : null}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSaleOpen(false)}>Cancel</Button><Button type="submit" disabled={saleBusy || !saleProducts.length} className="bg-violet-700 hover:bg-violet-800">{saleBusy ? "Saving…" : "Save Sale"}</Button></div>
      </form></div> : null}

      <form
        onSubmit={handleFiltersSubmit}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.5fr)_minmax(150px,.8fr)_minmax(160px,.8fr)_minmax(160px,.8fr)_auto]">
          <label className="relative block">
            <span className="sr-only">
              Search order number, customer name, or phone
            </span>
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              maxLength={100}
              placeholder="Search orders, customers, phone…"
              className="h-10 rounded-lg pl-9"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            <span>Status</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as OrderStatus | "");
                setPage(1);
              }}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            >
              <option value="">All statuses</option>
              {ORDER_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            <span>From</span>
            <span className="relative">
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-lg pl-9"
              />
            </span>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            <span>To</span>
            <span className="relative">
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => {
                  setTo(event.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-lg pl-9"
              />
            </span>
          </label>
          <div className="flex items-end gap-2">
            <Button
              type="submit"
              className="h-10 flex-1 bg-violet-700 hover:bg-violet-800"
            >
              Apply
            </Button>
            <Button
              type="button"
              variant="outline"
              aria-label="Clear filters"
              title="Clear filters"
              className="h-10 px-3"
              onClick={resetFilters}
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <LoadingState />
        ) : error ? (
          <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
            <p className="font-semibold text-slate-900">
              Orders could not be loaded
            </p>
            <p className="mt-2 max-w-md text-sm text-slate-600">{error}</p>
            <Button
              className="mt-4 bg-violet-700 hover:bg-violet-800"
              onClick={() => setRetryKey((value) => value + 1)}
            >
              Try again
            </Button>
          </div>
        ) : orders.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center">
            <span className="grid size-12 place-items-center rounded-xl bg-violet-50 text-violet-700">
              <ShoppingBag className="size-6" />
            </span>
            <h2 className="mt-4 font-semibold">No orders found</h2>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              No orders match the current search and filters.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Order number</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Order date</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((order) => (
                    <tr
                      key={order.orderNumber}
                      tabIndex={0}
                      aria-label={`View order ${order.orderNumber}`}
                      onClick={() =>
                        router.push(
                          `/admin/orders/${encodeURIComponent(order.orderNumber)}`,
                        )
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          router.push(
                            `/admin/orders/${encodeURIComponent(order.orderNumber)}`,
                          );
                        }
                      }}
                      className="cursor-pointer transition-colors hover:bg-violet-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-500"
                    >
                      <td className="px-5 py-4 font-semibold text-slate-900">
                        {order.orderNumber}
                      </td>
                      <td className="px-4 py-4">{order.source === "manual" ? <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">Manual sale</span> : "Website"}</td>
                      <td className="px-4 py-4">
                        {order.customer?.fullName || "—"}
                      </td>
                      <td className="px-4 py-4">
                        {order.customer?.phone || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-slate-600">
                        {formatDate(order.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 font-semibold">
                        {formatEgp(order.total)}
                      </td>
                      <td className="px-4 py-4">
                        <OrderStatusBadge status={order.status} />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="border-violet-200 text-violet-800 hover:bg-violet-50"
                        >
                          <Link
                            href={`/admin/orders/${encodeURIComponent(order.orderNumber)}`}
                          >
                            <Eye className="mr-1.5 size-4" />
                            View
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-slate-100 md:hidden">
              {orders.map((order) => (
                <article key={order.orderNumber} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold">{order.orderNumber}</h2>
                      <p className="mt-1 text-sm text-slate-600">
                        {order.customer?.fullName || "—"}
                      </p>
                    </div>
                    <OrderStatusBadge status={order.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <p className="text-xs text-slate-500">Phone</p>
                      <p>{order.customer?.phone || "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Order date</p>
                      <p>{formatDate(order.createdAt)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Total</p>
                      <p className="font-semibold">{formatEgp(order.total)}</p>
                    </div>
                  </div>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="w-full border-violet-200 text-violet-800"
                  >
                    <Link
                      href={`/admin/orders/${encodeURIComponent(order.orderNumber)}`}
                    >
                      <Eye className="mr-1.5 size-4" />
                      View details
                    </Link>
                  </Button>
                </article>
              ))}
            </div>
          </>
        )}
        {!loading && !error && orders.length > 0 ? (
          <footer className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-slate-500">
              Showing {start}–{end} of {pagination.total}
            </p>
            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <span className="text-slate-600">
                Page {pagination.page} of {Math.max(pagination.totalPages, 1)}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Previous page"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  <ChevronLeft className="size-4" />
                  <span className="hidden sm:inline">Previous</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Next page"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          </footer>
        ) : null}
      </div>
    </section>
  );
}
