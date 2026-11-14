import "server-only";

import type { ClientSession, ObjectId } from "mongodb";
import { getMongoClient } from "@/lib/mongodb";
import { getOrdersCollection } from "@/lib/admin-orders";
import { calculatePartnerProfit, normalizeProfitOrders, type DeliveredProfitOrder } from "@/lib/partner-profit";
import { allocatedFinanceMonthAggregationPipeline, collectAvailableFinanceMonths, financeMonthRange, parseFinanceMonth, withdrawalMonthAggregationPipeline } from "@/lib/finance-month";
import { PARTNER_WITHDRAWAL_IDEMPOTENCY_INDEX_OPTIONS, type PartnerNumber } from "@/lib/partner-withdrawal-rules";

export type PartnerWithdrawalDocument = {
  _id?: ObjectId;
  partnerNumber: PartnerNumber;
  amountCents: number;
  withdrawalDate: Date;
  allocationMonth?: string | null;
  notes?: string;
  idempotencyKey: string;
  requestHash: string;
  createdAt: Date;
  createdBy: "primary";
};

type WithdrawalGuardDocument = { _id: "partner-withdrawal-serialization"; sequence: number };
const globalIndexes = globalThis as typeof globalThis & { _partnerWithdrawalSetup?: Promise<void> };

function getDatabaseName() {
  const name = process.env.MONGODB_DB;
  if (!name) throw new Error("Database is not configured");
  return name;
}

export async function getPartnerWithdrawalsCollection() {
  const client = await getMongoClient();
  return client.db(getDatabaseName()).collection<PartnerWithdrawalDocument>("partner_withdrawals");
}

export async function ensurePartnerWithdrawalInfrastructure() {
  if (!globalIndexes._partnerWithdrawalSetup) {
    globalIndexes._partnerWithdrawalSetup = setupPartnerWithdrawalInfrastructure();
  }
  try {
    await globalIndexes._partnerWithdrawalSetup;
  } catch (error) {
    globalIndexes._partnerWithdrawalSetup = undefined;
    throw error;
  }
}

async function setupPartnerWithdrawalInfrastructure() {
  const client = await getMongoClient();
  const database = client.db(getDatabaseName());
  const withdrawals = database.collection<PartnerWithdrawalDocument>("partner_withdrawals");
  const guards = database.collection<WithdrawalGuardDocument>("partner_withdrawal_guard");

  await Promise.all([
    withdrawals.createIndex({ idempotencyKey: 1 }, PARTNER_WITHDRAWAL_IDEMPOTENCY_INDEX_OPTIONS),
    withdrawals.createIndex({ createdAt: -1, _id: -1 }, { name: "partner_withdrawals_created_desc" }),
    withdrawals.createIndex({ partnerNumber: 1, withdrawalDate: -1 }, { name: "partner_withdrawals_partner_date" }),
      withdrawals.createIndex({ allocationMonth: 1, partnerNumber: 1, withdrawalDate: -1 }, { name: "partner_withdrawals_allocation_month" }),
  ]);
  try {
    await guards.updateOne(
      { _id: "partner-withdrawal-serialization" },
      { $setOnInsert: { sequence: 0 } },
      { upsert: true },
    );
  } catch (error) {
    // Multiple app instances can race on first initialization; accept the
    // duplicate only if the singleton guard now exists.
    const duplicate = typeof error === "object" && error !== null && "code" in error && error.code === 11000;
    if (!duplicate || !(await guards.findOne({ _id: "partner-withdrawal-serialization" }))) throw error;
  }
}

/**
 * Loads the exact profit basis and withdrawal totals used by the public admin
 * profit endpoint. Supplying a session keeps both reads inside a transaction.
 */
function deliveryTimestampExpression() {
  return {
    $max: {
      $map: {
        input: {
          $filter: {
            input: { $cond: [{ $isArray: "$statusHistory" }, "$statusHistory", []] },
            as: "entry",
            cond: { $eq: ["$$entry.newStatus", "Delivered"] },
          },
        },
        as: "entry",
        in: { $convert: { input: "$$entry.changedAt", to: "date", onError: null, onNull: null } },
      },
    },
  };
}

export async function loadPartnerProfitSummary(monthValue?: string, session?: ClientSession) {
  const month = parseFinanceMonth(monthValue ?? null);
  const { start, end } = financeMonthRange(month);
  const orders = await getOrdersCollection();
  const withdrawals = await getPartnerWithdrawalsCollection();
  const deliveredQuery = async () => {
    const [result] = await orders.aggregate<{
      monthOrders?: DeliveredProfitOrder[];
      missingDeliveryDates?: { count: number }[];
    }>([
      { $match: { status: "Delivered", source: { $ne: "manual" } } },
      { $set: { _financeDeliveryAt: deliveryTimestampExpression() } },
      { $facet: {
        monthOrders: [
          { $match: { _financeDeliveryAt: { $gte: start, $lt: end } } },
          { $project: { _id: 0, items: 1, source: 1 } },
        ],
        missingDeliveryDates: [
          { $match: { $or: [{ _financeDeliveryAt: null }, { _financeDeliveryAt: { $exists: false } }] } },
          { $count: "count" },
        ],
      } },
    ], { ...(session ? { session } : {}) }).toArray();
    const manualSales = await orders.find<DeliveredProfitOrder>({ source: "manual", createdAt: { $gte: start, $lt: end } }, { projection: { _id: 0, items: 1, source: 1 }, ...(session ? { session } : {}) }).toArray();
    return {
      orders: [...(result?.monthOrders ?? []), ...manualSales],
      missingDeliveryDateOrderCount: result?.missingDeliveryDates?.[0]?.count ?? 0,
    };
  };
  const withdrawalFilter = {
    $or: [
      { allocationMonth: month },
      { allocationMonth: { $exists: false }, withdrawalDate: { $gte: start, $lt: end } },
      { allocationMonth: null, withdrawalDate: { $gte: start, $lt: end } },
    ],
  };
  const withdrawalQuery = () => withdrawals.find<PartnerWithdrawalDocument>(
    withdrawalFilter,
    { projection: { _id: 0, partnerNumber: 1, amountCents: 1 }, ...(session ? { session } : {}) },
  ).toArray();
  let delivered: { orders: DeliveredProfitOrder[]; missingDeliveryDateOrderCount: number };
  let withdrawalRows: PartnerWithdrawalDocument[];
  if (session) {
    // The MongoDB driver does not support parallel operations in a transaction.
    delivered = await deliveredQuery();
    withdrawalRows = await withdrawalQuery();
  } else {
    [delivered, withdrawalRows] = await Promise.all([deliveredQuery(), withdrawalQuery()]);
  }
  return calculatePartnerProfit(
    month,
    normalizeProfitOrders(delivered.orders),
    withdrawalRows.map(({ partnerNumber, amountCents }) => ({ partnerNumber, amountCents })),
    delivered.missingDeliveryDateOrderCount,
  );
}

export async function loadAvailableFinanceMonths() {
  const orders = await getOrdersCollection();
  const withdrawals = await getPartnerWithdrawalsCollection();
  const [manualMonths, deliveryMonths, withdrawalMonths, allocatedMonthRows] = await Promise.all([
    orders.aggregate<{ _id: string }>([
      { $match: { source: "manual", createdAt: { $type: "date" } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "Africa/Cairo" } } } },
      { $sort: { _id: -1 } },
    ]).toArray(),
    orders.aggregate<{ _id: string }>([
      { $match: { status: "Delivered", source: { $ne: "manual" } } },
      { $set: { _financeDeliveryAt: deliveryTimestampExpression() } },
      { $match: { _financeDeliveryAt: { $type: "date" } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$_financeDeliveryAt", timezone: "Africa/Cairo" } } } },
      { $sort: { _id: -1 } },
    ]).toArray(),
    withdrawals.aggregate<{ _id: string }>(withdrawalMonthAggregationPipeline()).toArray(),
    withdrawals.aggregate<{ _id: unknown }>(allocatedFinanceMonthAggregationPipeline()).toArray(),
  ]);
  const allocatedMonths = allocatedMonthRows.map(({ _id }) => _id);
  return collectAvailableFinanceMonths([...deliveryMonths, ...manualMonths], withdrawalMonths, allocatedMonths);
}

export function serializePartnerWithdrawal(withdrawal: PartnerWithdrawalDocument) {
  return {
    partnerNumber: withdrawal.partnerNumber,
    amount: Number((withdrawal.amountCents / 100).toFixed(2)),
    withdrawalDate: withdrawal.withdrawalDate.toISOString(),
    ...(withdrawal.allocationMonth ? { allocationMonth: withdrawal.allocationMonth } : {}),
    ...(withdrawal.notes ? { notes: withdrawal.notes } : {}),
    createdAt: withdrawal.createdAt.toISOString(),
    createdBy: withdrawal.createdBy,
  };
}

export async function getWithdrawalGuardCollection() {
  const client = await getMongoClient();
  return client.db(getDatabaseName()).collection<WithdrawalGuardDocument>("partner_withdrawal_guard");
}

