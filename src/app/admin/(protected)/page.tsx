"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Clock3,
  CircleX,
  LayoutDashboard,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { OrderStatusBadge } from "@/components/admin/OrderStatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/order-status-policy";

type DashboardStats = {
  totalOrders: number;
  pendingOrders: number;
  confirmedOrders: number;
  processingOrders: number;
  shippedOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  currency: string;
};
type RecentOrder = {
  orderNumber: string;
  customer: { fullName: string; phone: string } | null;
  createdAt: string | null;
  total: number;
  status: string;
};
type StatsResponse = {
  success?: boolean;
  data?: DashboardStats;
  error?: string;
};
type OrdersResponse = {
  success?: boolean;
  data?: RecentOrder[];
  pagination?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  error?: string;
};
type MonthlyFinance = {
  month: string;
  totalDeliveredProductRevenue: number;
  grossProfit: number;
  totalCOGS: number;
  costCoveragePercentage: number | null;
  deliveredOrderCount: number;
};
type FinanceResponse = {
  success?: boolean;
  data?: MonthlyFinance;
  error?: string;
};

const statusColors: Record<OrderStatus, string> = {
  Pending: "#f59e0b",
  Confirmed: "#7c3aed",
  Processing: "#a855f7",
  Shipped: "#3b82f6",
  Delivered: "#10b981",
  Cancelled: "#f43f5e",
};

function formatDate(value: string | null) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-EG", { dateStyle: "medium" }).format(date);
}

function formatMoney(value: number, currency: string) {
  return `${new Intl.NumberFormat("en-EG", { maximumFractionDigits: 2 }).format(value)} ${currency}`;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading dashboard" role="status">
      <Skeleton className="h-12 w-72" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 7 }, (_, index) => (
          <Skeleton key={index} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}

function StatusDistribution({ stats }: { stats: DashboardStats }) {
  const counts: Record<OrderStatus, number> = {
    Pending: stats.pendingOrders,
    Confirmed: stats.confirmedOrders,
    Processing: stats.processingOrders,
    Shipped: stats.shippedOrders,
    Delivered: stats.deliveredOrders,
    Cancelled: stats.cancelledOrders,
  };
  const knownTotal = Object.values(counts).reduce(
    (sum, count) => sum + count,
    0,
  );
  const otherCount = Math.max(0, stats.totalOrders - knownTotal);
  const chartTotal = Math.max(stats.totalOrders, knownTotal);
  const circumference = 2 * Math.PI * 68;
  let offset = 0;
  const segments = [
    ...ORDER_STATUSES.map((status) => ({
      label: status,
      count: counts[status],
      color: statusColors[status],
    })),
    ...(otherCount > 0
      ? [{ label: "Other", count: otherCount, color: "#94a3b8" }]
      : []),
  ];
  const hasDistribution =
    chartTotal > 0 && segments.some((segment) => segment.count > 0);

  return (
    <div className="grid items-center gap-7 sm:grid-cols-[minmax(180px,.9fr)_minmax(180px,1.1fr)]">
      <div
        className="relative mx-auto aspect-square w-full max-w-[220px]"
        role="img"
        aria-label={
          hasDistribution
            ? `Order distribution across ${stats.totalOrders} orders`
            : "No order status distribution"
        }
      >
        <svg
          viewBox="0 0 200 200"
          className="h-full w-full -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="100"
            cy="100"
            r="68"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="24"
          />
          {hasDistribution
            ? segments
                .filter((segment) => segment.count > 0)
                .map((segment) => {
                  const length = (circumference * segment.count) / chartTotal;
                  const currentOffset = offset;
                  offset += length;
                  return (
                    <circle
                      key={segment.label}
                      cx="100"
                      cy="100"
                      r="68"
                      fill="none"
                      stroke={segment.color}
                      strokeWidth="24"
                      strokeDasharray={`${length} ${circumference - length}`}
                      strokeDashoffset={-currentOffset}
                    >
                      <title>{`${segment.label}: ${segment.count} orders (${Math.round((segment.count / chartTotal) * 100)}%)`}</title>
                    </circle>
                  );
                })
            : null}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-3xl font-bold text-slate-900">
            {stats.totalOrders}
          </span>
          <span className="text-sm text-slate-500">Orders</span>
        </div>
      </div>
      <ul className="grid gap-3 sm:grid-cols-1">
        {segments.map((segment) => (
          <li
            key={segment.label}
            title={`${segment.label}: ${segment.count} orders`}
            className="flex items-center justify-between gap-3 text-sm"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: segment.color }}
                aria-hidden="true"
              />
              <span className="truncate text-slate-700">{segment.label}</span>
            </span>
            <span className="font-semibold tabular-nums text-slate-900">
              {segment.count}
              {chartTotal > 0 ? (
                <span className="ml-1.5 font-normal text-slate-500">
                  {Math.round((segment.count / chartTotal) * 100)}%
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [monthlyFinance, setMonthlyFinance] = useState<MonthlyFinance | null>(
    null,
  );
  const [financeError, setFinanceError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadDashboard() {
      const [statsResponse, ordersResponse, financeResponse] =
        await Promise.all([
          fetch("/api/admin/dashboard/stats", {
            signal: controller.signal,
            cache: "no-store",
          }),
          fetch("/api/admin/orders?page=1&limit=5", {
            signal: controller.signal,
            cache: "no-store",
          }),
          fetch("/api/admin/partners/profit", {
            signal: controller.signal,
            cache: "no-store",
          }).catch(() => null),
        ]);
      const [statsResult, ordersResult, financeResult] = await Promise.all([
        statsResponse.json() as Promise<StatsResponse>,
        ordersResponse.json() as Promise<OrdersResponse>,
        financeResponse?.json() as Promise<FinanceResponse> | undefined,
      ]);
      if (!statsResponse.ok || !statsResult.success || !statsResult.data)
        throw new Error(
          statsResult.error ?? "Unable to load dashboard statistics.",
        );
      if (
        !ordersResponse.ok ||
        !ordersResult.success ||
        !ordersResult.pagination
      )
        throw new Error(ordersResult.error ?? "Unable to load recent orders.");
      setStats(statsResult.data);
      setRecentOrders(ordersResult.data ?? []);
      if (financeResponse?.ok && financeResult?.success && financeResult.data)
        setMonthlyFinance(financeResult.data);
      else
        setFinanceError(
          financeResult?.error ??
            "Current month finance summary is unavailable.",
        );
    }
    void loadDashboard()
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load dashboard data.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [retryKey]);

  if (loading) return <OverviewSkeleton />;
  if (error || !stats)
    return (
      <section className="flex min-h-72 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 text-center shadow-sm">
        <LayoutDashboard className="size-9 text-red-700" />
        <h1 className="mt-4 text-xl font-semibold">
          Dashboard data unavailable
        </h1>
        <p className="mt-2 max-w-md text-sm text-slate-600">
          {error || "The dashboard could not be loaded."}
        </p>
        <Button
          onClick={() => {
            setError("");
            setLoading(true);
            setRetryKey((value) => value + 1);
          }}
          className="mt-5 bg-red-700 hover:bg-red-800"
        >
          <RefreshCw className="mr-2 size-4" />
          Try again
        </Button>
      </section>
    );

  const cards = [
    {
      label: "Total Orders",
      value: stats.totalOrders,
      icon: ShoppingBag,
      tone: "red",
    },
    {
      label: "Pending Orders",
      value: stats.pendingOrders,
      icon: Clock3,
      tone: "amber",
    },
    {
      label: "Confirmed Orders",
      value: stats.confirmedOrders,
      icon: BadgeCheck,
      tone: "purple",
    },
    {
      label: "Shipped Orders",
      value: stats.shippedOrders,
      icon: Truck,
      tone: "blue",
    },
    {
      label: "Delivered Orders",
      value: stats.deliveredOrders,
      icon: PackageCheck,
      tone: "emerald",
    },
    {
      label: "Cancelled Orders",
      value: stats.cancelledOrders,
      icon: CircleX,
      tone: "rose",
    },
  ] as const;
  const tones: Record<(typeof cards)[number]["tone"], string> = {
    red: "bg-red-50 text-red-700 ring-red-100",
    amber: "bg-amber-50 text-amber-700 ring-amber-100",
    purple: "bg-purple-50 text-purple-700 ring-purple-100",
    blue: "bg-blue-50 text-blue-700 ring-blue-100",
    emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100",
    rose: "bg-rose-50 text-rose-700 ring-rose-100",
  };
  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-2 text-slate-600">
            Here’s what’s happening with your store.
          </p>
        </div>
      </header>

      <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-red-700">
              Monthly finance overview
            </p>
            <h2 className="mt-1 text-xl font-bold">
              {monthlyFinance
                ? new Intl.DateTimeFormat("en-EG", {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  }).format(
                    new Date(`${monthlyFinance.month}-01T12:00:00.000Z`),
                  )
                : "Current month"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Delivered product revenue excludes shipping. Profit reflects
              costed sales before operational expenses; uncosted lines are
              excluded.
            </p>
          </div>
          <Link
            href="/admin/finance"
            className="text-sm font-semibold text-red-700 hover:text-red-900"
          >
            Open monthly Finance →
          </Link>
        </div>
        {monthlyFinance ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <article className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">
                Delivered product revenue
              </p>
              <p className="mt-2 text-xl font-bold">
                {formatMoney(
                  monthlyFinance.totalDeliveredProductRevenue,
                  "EGP",
                )}
              </p>
            </article>
            <article className="rounded-xl bg-red-50 p-4">
              <p className="text-xs text-red-700">
                Net profit before operational expenses
              </p>
              <p className="mt-2 text-xl font-bold text-red-900">
                {formatMoney(monthlyFinance.grossProfit, "EGP")}
              </p>
            </article>
            <article className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">COGS</p>
              <p className="mt-2 text-xl font-bold">
                {formatMoney(monthlyFinance.totalCOGS, "EGP")}
              </p>
            </article>
            <article className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Cost coverage</p>
              <p className="mt-2 text-xl font-bold">
                {monthlyFinance.costCoveragePercentage === null
                  ? "—"
                  : `${monthlyFinance.costCoveragePercentage.toFixed(2)}%`}
              </p>
            </article>
            <article className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Delivered orders</p>
              <p className="mt-2 text-xl font-bold">
                {monthlyFinance.deliveredOrderCount}
              </p>
            </article>
          </div>
        ) : (
          <p role="status" className="mt-4 text-sm text-amber-800">
            {financeError || "Loading monthly finance summary…"}
          </p>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <article
            key={label}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600">{label}</p>
                <p className="mt-3 text-3xl font-bold tabular-nums text-slate-900">
                  {value}
                </p>
              </div>
              <span
                className={`grid size-11 place-items-center rounded-xl ring-1 ${tones[tone]}`}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>
            </div>
          </article>
        ))}
      </div>

      <div>
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <header className="mb-5">
            <h2 className="text-lg font-semibold">Orders by status</h2>
            <p className="mt-1 text-sm text-slate-500">
              Distribution from current order records
            </p>
          </header>
          {stats.totalOrders === 0 ? (
            <div className="flex min-h-52 flex-col items-center justify-center text-center">
              <div className="grid size-12 place-items-center rounded-xl bg-slate-100 text-slate-500">
                <ShoppingBag className="size-6" />
              </div>
              <p className="mt-3 font-medium">No orders to chart</p>
              <p className="mt-1 text-sm text-slate-500">
                The distribution will appear when orders exist.
              </p>
            </div>
          ) : (
            <StatusDistribution stats={stats} />
          )}
        </section>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Recent Orders</h2>
            <p className="mt-1 text-sm text-slate-500">
              Latest orders from the store
            </p>
          </div>
          <Button asChild variant="link" className="w-fit px-0 text-red-700">
            <Link href="/admin/orders">View All →</Link>
          </Button>
        </header>
        {recentOrders.length === 0 ? (
          <div className="flex min-h-48 flex-col items-center justify-center px-6 text-center">
            <ShoppingBag className="size-8 text-slate-400" />
            <p className="mt-3 font-medium">No orders yet</p>
            <p className="mt-1 text-sm text-slate-500">
              New orders will appear here when they are placed.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Order number</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentOrders.map((order) => (
                    <tr
                      key={order.orderNumber}
                      className="transition-colors hover:bg-red-50/40"
                    >
                      <td className="px-5 py-4 font-semibold">
                        <Link
                          className="text-red-800 hover:underline"
                          href={`/admin/orders/${encodeURIComponent(order.orderNumber)}`}
                        >
                          {order.orderNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-4">
                        {order.customer?.fullName || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-slate-600">
                        {formatDate(order.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 font-semibold">
                        {formatMoney(order.total, stats.currency || "EGP")}
                      </td>
                      <td className="px-5 py-4">
                        <OrderStatusBadge status={order.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-slate-100 md:hidden">
              {recentOrders.map((order) => (
                <Link
                  key={order.orderNumber}
                  href={`/admin/orders/${encodeURIComponent(order.orderNumber)}`}
                  className="block space-y-2 p-4 hover:bg-red-50/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-semibold text-red-800">
                      {order.orderNumber}
                    </span>
                    <OrderStatusBadge status={order.status} />
                  </div>
                  <p className="text-sm text-slate-700">
                    {order.customer?.fullName || "—"}
                  </p>
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="text-slate-500">
                      {formatDate(order.createdAt)}
                    </span>
                    <span className="font-semibold">
                      {formatMoney(order.total, stats.currency || "EGP")}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </section>
    </section>
  );
}
