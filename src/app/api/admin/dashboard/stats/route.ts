import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import { ensureAdminOrderIndexes, getOrdersCollection, ORDER_STATUSES, type OrderStatus } from "@/lib/admin-orders";

export const runtime = "nodejs";

type StatsResult = {
  totalOrders?: number;
  statusCounts?: { _id: string; count: number }[];
  revenue?: number;
};

export async function GET() {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  try {
    await ensureAdminOrderIndexes();
    const orders = await getOrdersCollection();
    const [result] = await orders.aggregate<StatsResult>([
      { $facet: {
        total: [{ $count: "count" }],
        statuses: [
          { $group: {
            _id: { $cond: [{ $in: [{ $ifNull: ["$status", ""] }, ["", "Pending"]] }, "Pending", "$status"] },
            count: { $sum: 1 },
          } },
        ],
        deliveredRevenue: [
          { $match: { status: "Delivered" } },
          { $group: { _id: null, value: { $sum: { $convert: { input: "$total", to: "double", onError: 0, onNull: 0 } } } } },
        ],
      } },
      { $project: {
        _id: 0,
        totalOrders: { $ifNull: [{ $arrayElemAt: ["$total.count", 0] }, 0] },
        statusCounts: "$statuses",
        revenue: { $ifNull: [{ $arrayElemAt: ["$deliveredRevenue.value", 0] }, 0] },
      } },
    ]).toArray();

    const counts = new Map((result?.statusCounts ?? []).map(({ _id, count }) => [_id, count]));
    const stats = Object.fromEntries(ORDER_STATUSES.map((status) => [status, counts.get(status) ?? 0])) as Record<OrderStatus, number>;
    return NextResponse.json({
      success: true,
      data: {
        totalOrders: result?.totalOrders ?? 0,
        pendingOrders: stats.Pending,
        confirmedOrders: stats.Confirmed,
        processingOrders: stats.Processing,
        shippedOrders: stats.Shipped,
        deliveredOrders: stats.Delivered,
        cancelledOrders: stats.Cancelled,
        totalRevenue: result?.revenue ?? 0,
        currency: "EGP",
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to load dashboard statistics." }, { status: 500 });
  }
}
