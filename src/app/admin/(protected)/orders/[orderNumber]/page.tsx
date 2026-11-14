"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ImageOff,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { OrderStatusBadge } from "@/components/admin/OrderStatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  isOrderStatus,
  type OrderStatus,
  nextOrderStatuses,
} from "@/lib/order-status-policy";
import type { ProductsApiResponse, SerializedProduct } from "@/types/product";

type OrderItem = {
  productId: string | null;
  name: string;
  size: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  availableStock: number | null;
};
type OrderDetail = {
  orderNumber: string;
  source?: "website" | "manual";
  customer: {
    fullName: string;
    phone: string;
    governorate: string;
    governorateLabel: string;
    address: string;
    postalCode: string;
  } | null;
  items: OrderItem[];
  productsSubtotal: number;
  shippingFee: number;
  total: number;
  currency: string;
  paymentMethod: string;
  whatsappStatus: string;
  status: string;
  collection: { status: string; collectedAt: string | null; collectedBy: string } | null;
  statusHistory: {
    previousStatus: OrderStatus | null;
    newStatus: OrderStatus;
    changedAt: string | null;
  }[];
  createdAt: string | null;
  updatedAt: string | null;
};
type DetailResponse = { success?: boolean; data?: OrderDetail; error?: string };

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

function formatMoney(value: number, currency = "EGP") {
  return `${new Intl.NumberFormat("en-EG", { maximumFractionDigits: 2 }).format(value)} ${currency}`;
}

function displayValue(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default function AdminOrderDetailsPage() {
  const params = useParams<{ orderNumber: string }>();
  const orderNumber = params.orderNumber;
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [productImages, setProductImages] = useState<Map<string, string>>(
    new Map(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | "">("");
  const [updating, setUpdating] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const updatingRef = useRef(false);

  const refreshOrder = useCallback(async () => {
    const response = await fetch(
      `/api/admin/orders/${encodeURIComponent(orderNumber)}`,
      { cache: "no-store" },
    );
    const result = (await response.json()) as DetailResponse;
    if (!response.ok || !result.success || !result.data)
      throw new Error(result.error ?? "Unable to load order details.");
    setOrder(result.data);
  }, [orderNumber]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        await refreshOrder();
      } catch (reason) {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load order details.",
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [refreshOrder]);

  useEffect(() => {
    let active = true;
    async function loadImages() {
      try {
        const params = new URLSearchParams({ limit: "100", page: "1" });
        const firstResponse = await fetch(`/api/products?${params}`, { cache: "no-store" });
        if (!firstResponse.ok) return;
        const firstResult = (await firstResponse.json()) as ProductsApiResponse;
        if (!active || !firstResult.success || !firstResult.data) return;
        const images = new Map<string, string>();
        const addImages = (products: SerializedProduct[]) => {
          for (const product of products) {
            if (product.images[0]) images.set(product._id, product.images[0]);
          }
        };
        addImages(firstResult.data);
        for (let page = 2; page <= (firstResult.totalPages ?? 1); page += 1) {
          params.set("page", String(page));
          const response = await fetch(`/api/products?${params}`, { cache: "no-store" });
          if (!response.ok) break;
          const result = (await response.json()) as ProductsApiResponse;
          if (!active || !result.success || !result.data) break;
          addImages(result.data);
        }
        setProductImages(images);
      } catch {
        // Order details remain usable when the optional current-product image lookup fails.
      }
    }
    void loadImages();
    return () => {
      active = false;
    };
  }, []);

  const nextStatuses = useMemo(() => {
    if (!order || order.source === "manual" || !isOrderStatus(order.status)) return [];
    return nextOrderStatuses(order.status as OrderStatus);
  }, [order]);

  async function updateStatus() {
    if (!order || !selectedStatus || updatingRef.current) return;
    const accepted = window.confirm(
      `Change order ${order.orderNumber} from ${order.status} to ${selectedStatus}?`,
    );
    if (!accepted) return;
    updatingRef.current = true;
    setUpdating(true);
    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(order.orderNumber)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: selectedStatus }),
        },
      );
      const result = (await response.json()) as DetailResponse;
      if (!response.ok || !result.success)
        throw new Error(result.error ?? "Unable to update order status.");
      setSelectedStatus("");
      toast.success("Order status updated.");
      await refreshOrder().catch(() =>
        toast.error(
          "Status was updated, but the order could not be refreshed.",
        ),
      );
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : "Unable to update order status.",
      );
    } finally {
      updatingRef.current = false;
      setUpdating(false);
    }
  }

  async function collectOrder() {
    if (!order || order.source === "manual" || order.status !== "Delivered" || order.collection?.status === "Collected" || collecting) return;
    setCollecting(true);
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(order.orderNumber)}/collection`, { method: "POST" });
      const result = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !result.success) throw new Error(result.error ?? "Unable to mark order collected.");
      toast.success("Order marked collected; product revenue added to cash balance.");
      await refreshOrder();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to collect order."); }
    finally { setCollecting(false); }
  }

  if (loading)
    return (
      <div className="space-y-5">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );

  if (error || !order)
    return (
      <section className="mx-auto flex min-h-64 max-w-xl flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-7 text-center">
        <Package className="size-9 text-violet-700" />
        <h1 className="mt-4 text-xl font-semibold">Order unavailable</h1>
        <p className="mt-2 text-sm text-slate-600">
          {error || "This order could not be found."}
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/admin/orders">
              <ArrowLeft className="mr-2 size-4" />
              Orders
            </Link>
          </Button>
          <Button
            onClick={() => {
              setError("");
              setLoading(true);
              void refreshOrder()
                .catch((reason) =>
                  setError(
                    reason instanceof Error
                      ? reason.message
                      : "Unable to load order details.",
                  ),
                )
                .finally(() => setLoading(false));
            }}
            className="bg-violet-700 hover:bg-violet-800"
          >
            <RefreshCw className="mr-2 size-4" />
            Retry
          </Button>
        </div>
      </section>
    );

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            href="/admin/orders"
            className="inline-flex items-center text-sm text-slate-500 hover:text-violet-700"
          >
            <ArrowLeft className="mr-1.5 size-4" />
            Back to orders
          </Link>
          <h1 className="mt-3 break-all text-2xl font-bold tracking-tight sm:text-3xl">
            Order {order.orderNumber}
          </h1>
          {order.source === "manual" ? <span className="mt-2 inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">Manual sale</span> : null}
          <p className="mt-2 text-sm text-slate-600">
            Placed {formatDate(order.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OrderStatusBadge status={order.status} className="w-fit px-3 py-1.5 text-sm" />
          {order.collection?.status === "Collected" ? <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800">Collected · {formatDate(order.collection.collectedAt)}</span> : null}
          {order.source !== "manual" && order.status === "Delivered" && order.collection?.status !== "Collected" ? <Button disabled={collecting} onClick={() => void collectOrder()}>{collecting ? "Recording…" : "Mark as Collected"}</Button> : null}
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,.9fr)]">
        <div className="space-y-5">
          <Section title="Ordered products">
            {order.items.length ? (
              <div className="divide-y divide-slate-100">
                {order.items.map((item, index) => {
                  const image = item.productId
                    ? productImages.get(item.productId)
                    : undefined;
                  return (
                    <article
                      key={`${item.productId ?? item.name}-${item.size}-${index}`}
                      className="flex gap-4 py-4 first:pt-0 last:pb-0"
                    >
                      <div className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-slate-400 sm:size-20">
                        {image ? (
                          <Image
                            src={image}
                            alt={item.name}
                            fill
                            unoptimized
                            sizes="80px"
                            className="object-contain p-1"
                          />
                        ) : (
                          <ImageOff
                            className="size-6"
                            aria-label="Product image unavailable"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-medium text-slate-900">
                          {item.name}
                        </h3>
                        <p className="mt-1 text-sm text-slate-600">
                          Size {item.size || "—"} · Qty {item.quantity}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          Unit price:{" "}
                          {formatMoney(item.unitPrice, order.currency)}
                        </p>
                      </div>
                      <p className="shrink-0 text-right text-sm font-semibold text-slate-900">
                        {formatMoney(item.lineTotal, order.currency)}
                      </p>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                No item details are available for this order.
              </p>
            )}
          </Section>

          <Section title="Status history">
            {order.statusHistory.length ? (
              <ol className="space-y-4">
                {order.statusHistory.map((entry, index) => (
                  <li
                    key={`${entry.changedAt ?? "history"}-${index}`}
                    className="flex gap-3"
                  >
                    <span className="mt-1 size-2.5 shrink-0 rounded-full bg-violet-600" />
                    <div>
                      <p className="text-sm font-medium">
                        {entry.previousStatus ?? "Order created"}{" "}
                        <span className="text-slate-400">→</span>{" "}
                        {entry.newStatus}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatDate(entry.changedAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-slate-500">
                No status changes have been recorded yet.
              </p>
            )}
          </Section>
        </div>

        <div className="space-y-5">
          <Section title="Update status">
            {nextStatuses.length ? (
              <>
                <label
                  htmlFor="next-status"
                  className="mb-2 block text-sm text-slate-600"
                >
                  Select an allowed next status
                </label>
                <div className="flex flex-col gap-3 sm:flex-row xl:flex-col 2xl:flex-row">
                  <select
                    id="next-status"
                    value={selectedStatus}
                    onChange={(event) =>
                      setSelectedStatus(event.target.value as OrderStatus | "")
                    }
                    className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                  >
                    <option value="">Choose status</option>
                    {nextStatuses.map((nextStatus) => (
                      <option key={nextStatus} value={nextStatus}>
                        {nextStatus}
                      </option>
                    ))}
                  </select>
                  <Button
                    disabled={!selectedStatus || updating}
                    onClick={updateStatus}
                    className="bg-violet-700 hover:bg-violet-800"
                  >
                    {updating ? "Saving…" : "Update status"}
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-600">
                This order is in a terminal status and has no available next
                status.
              </p>
            )}
          </Section>

          <Section title="Customer and delivery">
            {order.customer ? (
              <div className="space-y-4 text-sm">
                <div>
                  <p className="font-semibold text-slate-900">
                    {order.customer.fullName || "Customer name unavailable"}
                  </p>
                  <a
                    href={`tel:${order.customer.phone}`}
                    className="mt-1 inline-flex items-center gap-2 text-slate-600 hover:text-violet-700"
                  >
                    <Phone className="size-4" />
                    {order.customer.phone || "Phone unavailable"}
                  </a>
                </div>
                <div className="flex gap-2 text-slate-600">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-violet-700" />
                  <p>
                    {order.customer.governorateLabel ||
                      order.customer.governorate ||
                      "Governorate unavailable"}
                    <br />
                    {order.customer.address || "Address unavailable"}
                    {order.customer.postalCode ? (
                      <>
                        <br />
                        {order.customer.postalCode}
                      </>
                    ) : null}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Customer details are unavailable.
              </p>
            )}
          </Section>

          <Section title="Order summary">
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Products subtotal</dt>
                <dd className="font-medium">
                  {formatMoney(order.productsSubtotal, order.currency)}
                </dd>
              </div>
              {order.source !== "manual" ? <div className="flex justify-between gap-3">
                <dt className="text-slate-600">Shipping fee</dt>
                <dd className="font-medium">
                  {formatMoney(order.shippingFee, order.currency)}
                </dd>
              </div> : null}
              <div className="flex justify-between gap-3 border-t border-slate-100 pt-3 text-base">
                <dt className="font-semibold">Final total</dt>
                <dd className="font-bold">
                  {formatMoney(order.total, order.currency)}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-slate-100 pt-3">
                <dt className="text-slate-600">Payment</dt>
                <dd className="font-medium">
                  {displayValue(order.paymentMethod)}
                </dd>
              </div>
              {order.source !== "manual" ? <div className="flex justify-between gap-3">
                <dt className="text-slate-600">WhatsApp message</dt>
                <dd className="font-medium">
                {order.status !== "Pending"
                    ? "Sent"
                    : displayValue(order.whatsappStatus)}
                </dd>
              </div> : null}
            </dl>
          </Section>
        </div>
      </div>
      {order.source !== "manual" ? <p className="flex items-center gap-2 text-xs text-slate-500">
        <Truck className="size-4" />
        Checkout deducts reserved stock. Cancelling a new checkout order restores its quantities once; legacy orders do not change inventory.
      </p> : null}
    </section>
  );
}
