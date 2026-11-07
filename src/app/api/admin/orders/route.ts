import { NextResponse } from "next/server";
import type { Filter } from "mongodb";
import { authorizeAdminApi } from "@/lib/admin-auth";
import {
  ensureAdminOrderIndexes,
  escapeRegex,
  getOrdersCollection,
  isOrderStatus,
  serializeAdminOrder,
  type AdminOrderDocument,
} from "@/lib/admin-orders";

export const runtime = "nodejs";

function singleParam(params: URLSearchParams, key: string) {
  const values = params.getAll(key);
  if (values.length > 1) throw new Error(`Repeated ${key} parameter`);
  return values[0] ?? null;
}

function parsePositiveInteger(value: string | null, fallback: number, maximum: number, name: string) {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`Invalid ${name}`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) throw new Error(`Invalid ${name}`);
  return parsed;
}

function parseDate(value: string | null, name: string) {
  if (value === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Invalid ${name}`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error(`Invalid ${name}`);
  return date;
}

export async function GET(request: Request) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  try {
    const params = new URL(request.url).searchParams;
    const allowedParams = new Set(["page", "limit", "search", "status", "from", "to"]);
    if (Array.from(params.keys()).some((key) => !allowedParams.has(key))) throw new Error("Invalid query parameter");
    const page = parsePositiveInteger(singleParam(params, "page"), 1, 100_000, "page");
    const limit = parsePositiveInteger(singleParam(params, "limit"), 10, 100, "limit");
    const search = (singleParam(params, "search") ?? "").trim();
    const statusValue = singleParam(params, "status");
    const from = parseDate(singleParam(params, "from"), "from date");
    const to = parseDate(singleParam(params, "to"), "to date");
    if (search.length > 100) throw new Error("Search is too long");
    if (statusValue !== null && !isOrderStatus(statusValue)) throw new Error("Invalid status");
    if (from && to && from > to) throw new Error("Invalid date range");

    const clauses: Filter<AdminOrderDocument>[] = [];
    if (statusValue !== null) {
      clauses.push(statusValue === "Pending"
        ? { $or: [{ status: "Pending" }, { status: { $exists: false } }, { status: null }, { status: "" }] }
        : { status: statusValue });
    }
    if (from || to) {
      const createdAt: { $gte?: Date; $lt?: Date } = {};
      if (from) createdAt.$gte = from;
      if (to) {
        const exclusiveEnd = new Date(to);
        exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
        createdAt.$lt = exclusiveEnd;
      }
      clauses.push({ createdAt });
    }
    if (search) {
      const matcher = new RegExp(escapeRegex(search), "i");
      clauses.push({ $or: [
        { orderNumber: matcher },
        { "customer.fullName": matcher },
        { "customer.name": matcher },
        { "customer.phone": matcher },
        { "shippingAddress.phone": matcher },
      ] });
    }
    const filter: Filter<AdminOrderDocument> = clauses.length ? { $and: clauses } : {};

    await ensureAdminOrderIndexes();
    const orders = await getOrdersCollection();
    const [total, results] = await Promise.all([
      orders.countDocuments(filter),
      orders.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    ]);
    return NextResponse.json({
      success: true,
      data: results.map(serializeAdminOrder),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && /^(Invalid |Repeated |Search is too long)/.test(error.message)) {
      return NextResponse.json({ success: false, error: "Invalid order query parameters." }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: "Unable to load orders." }, { status: 500 });
  }
}
