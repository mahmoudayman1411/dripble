import {
  calculatePartnerBalancesCents,
  splitProfitFourWaysCents,
  type PartnerNumber,
} from "@/lib/partner-withdrawal-rules";

export type ProfitOrderItem = {
  quantity?: unknown;
  unitPrice?: unknown;
  lineTotal?: unknown;
  purchaseCostAtOrder?: unknown;
};

export type DeliveredProfitOrder = { items?: unknown; source?: "manual" | "website" };

export type PartnerProfitSummary = {
  month: string;
  deliveredOrderCount: number;
  manualSaleCount: number;
  totalDeliveredProductRevenue: number;
  costedProductRevenue: number;
  uncostedProductRevenue: number;
  totalCOGS: number;
  grossProfit: number;
  netProfitBeforeOperationalExpenses: number;
  profitBeforeOperationalExpenses: number;
  totalPiecesSold: number;
  costedPiecesCount: number;
  uncostedPiecesCount: number;
  averageProfitPerPiece: number | null;
  costCoveragePercentage: number | null;
  invalidItemsCount: number;
  missingPurchaseCostItemsCount: number;
  missingDeliveryDateOrderCount: number;
  partners: {
    partner: PartnerNumber;
    partnerName: string;
    profitShare: number;
    totalWithdrawals: number;
    remainingShare: number;
  }[];
  brandCapital: number;
};

function toCents(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Calculates one delivery month using order-time cost snapshots only. */
export function calculatePartnerProfit(
  month: string,
  orders: DeliveredProfitOrder[],
  withdrawals: readonly { partnerNumber: PartnerNumber; amountCents: number }[] = [],
  missingDeliveryDateOrderCount = 0,
): PartnerProfitSummary {
  let revenueCents = 0;
  let costedRevenueCents = 0;
  let uncostedRevenueCents = 0;
  let cogsCents = 0;
  let grossProfitCents = 0;
  let costedPiecesCount = 0;
  let uncostedPiecesCount = 0;
  let invalidItemsCount = 0;
  let missingPurchaseCostItemsCount = 0;

  for (const order of orders) {
    if (!Array.isArray(order.items)) continue;
    for (const rawItem of order.items) {
      if (!isRecord(rawItem)) {
        invalidItemsCount += 1;
        continue;
      }
      const quantity = rawItem.quantity;
      if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity <= 0) {
        invalidItemsCount += 1;
        continue;
      }
      const revenue = rawItem.lineTotal === undefined || rawItem.lineTotal === null
        ? (() => {
            const unitPriceCents = toCents(rawItem.unitPrice);
            const lineCents = unitPriceCents === null ? null : unitPriceCents * quantity;
            return lineCents !== null && Number.isSafeInteger(lineCents) ? lineCents : null;
          })()
        : toCents(rawItem.lineTotal);
      if (revenue === null) {
        invalidItemsCount += 1;
        continue;
      }
      const unitCostCents = toCents(rawItem.purchaseCostAtOrder);
      if (unitCostCents !== null && !Number.isSafeInteger(unitCostCents * quantity)) {
        invalidItemsCount += 1;
        continue;
      }
      revenueCents += revenue;
      if (!Number.isSafeInteger(revenueCents)) throw new Error("Profit totals exceed safe integer precision");

      if (unitCostCents === null) {
        uncostedRevenueCents += revenue;
        uncostedPiecesCount += quantity;
        if (rawItem.purchaseCostAtOrder === undefined || rawItem.purchaseCostAtOrder === null) {
          missingPurchaseCostItemsCount += 1;
        } else {
          invalidItemsCount += 1;
        }
      } else {
        const itemCogsCents = unitCostCents * quantity;
        costedRevenueCents += revenue;
        cogsCents += itemCogsCents;
        grossProfitCents += revenue - itemCogsCents;
        costedPiecesCount += quantity;
      }
      if (![costedRevenueCents, uncostedRevenueCents, cogsCents, grossProfitCents, costedPiecesCount, uncostedPiecesCount, missingPurchaseCostItemsCount].every(Number.isSafeInteger)) {
        throw new Error("Profit totals exceed safe integer precision");
      }
    }
  }

  const [mahmoudShare, khaledShare, ziadShare, brandCapitalShare] = splitProfitFourWaysCents(grossProfitCents);
  const partnerBalances = calculatePartnerBalancesCents(
    [mahmoudShare, khaledShare, ziadShare],
    withdrawals,
  );
  const money = (cents: number) => Number((cents / 100).toFixed(2));
  const totalPiecesSold = costedPiecesCount + uncostedPiecesCount;

  return {
    month,
    deliveredOrderCount: orders.filter((order) => order.source !== "manual").length,
    manualSaleCount: orders.filter((order) => order.source === "manual").length,
    totalDeliveredProductRevenue: money(revenueCents),
    costedProductRevenue: money(costedRevenueCents),
    uncostedProductRevenue: money(uncostedRevenueCents),
    totalCOGS: money(cogsCents),
    grossProfit: money(grossProfitCents),
    netProfitBeforeOperationalExpenses: money(grossProfitCents),
    profitBeforeOperationalExpenses: money(grossProfitCents),
    totalPiecesSold,
    costedPiecesCount,
    uncostedPiecesCount,
    averageProfitPerPiece: costedPiecesCount === 0 ? null : money(grossProfitCents / costedPiecesCount),
    costCoveragePercentage: revenueCents === 0 ? null : Number((costedRevenueCents / revenueCents * 100).toFixed(2)),
    invalidItemsCount,
    missingPurchaseCostItemsCount,
    missingDeliveryDateOrderCount,
    partners: partnerBalances.map((balance) => ({
      partner: balance.partnerNumber,
      partnerName: balance.partnerName,
      profitShare: money(balance.profitShareCents),
      totalWithdrawals: money(balance.totalWithdrawalsCents),
      remainingShare: money(balance.remainingShareCents),
    })),
    brandCapital: money(brandCapitalShare),
  };
}

/** Convert a projected MongoDB result to safe calculator input. */
export function normalizeProfitOrders(value: unknown[]): DeliveredProfitOrder[] {
  return value.map((order) => ({ items: isRecord(order) ? order.items : undefined, source: isRecord(order) && order.source === "manual" ? "manual" : "website" }));
}
