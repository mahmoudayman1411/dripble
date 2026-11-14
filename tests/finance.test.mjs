import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { calculatePartnerProfit } from "../src/lib/partner-profit.ts";
import { allocatedFinanceMonthAggregationPipeline, collectAvailableFinanceMonths, financeMonthRange, egyptMonthKeyForDate, isDateInFinanceMonth, withdrawalMonthAggregationPipeline } from "../src/lib/finance-month.ts";
import { calculatePartnerBalancesCents, isPartnerNumber, PARTNER_WITHDRAWAL_IDEMPOTENCY_INDEX_OPTIONS, splitProfitFourWaysCents } from "../src/lib/partner-withdrawal-rules.ts";

test("splits positive, negative, and remainder cents deterministically", () => {
  assert.deepEqual(splitProfitFourWaysCents(4_000_000), [1_000_000, 1_000_000, 1_000_000, 1_000_000]);
  assert.deepEqual(splitProfitFourWaysCents(101), [26, 25, 25, 25]);
  assert.deepEqual(splitProfitFourWaysCents(-101), [-26, -25, -25, -25]);
});

test("calculates month profit from delivered item snapshots and reports uncosted records", () => {
  const summary = calculatePartnerProfit("2026-11", [
    { items: [
      { quantity: 2, unitPrice: 500, lineTotal: 1000, purchaseCostAtOrder: 300 },
      { quantity: 1, unitPrice: 200, lineTotal: 200 },
    ] },
  ], [], 3);

  assert.equal(summary.totalDeliveredProductRevenue, 1200);
  assert.equal(summary.totalCOGS, 600);
  assert.equal(summary.profitBeforeOperationalExpenses, 400);
  assert.equal(summary.costedProductRevenue, 1000);
  assert.equal(summary.uncostedProductRevenue, 200);
  assert.equal(summary.missingPurchaseCostItemsCount, 1);
  assert.equal(summary.missingDeliveryDateOrderCount, 3);
  assert.deepEqual(summary.partners.map((item) => item.profitShare), [100, 100, 100]);
  assert.equal(summary.brandCapital, 100);
});

test("includes manual sale price and cost snapshots in the existing monthly finance distribution", () => {
  const summary = calculatePartnerProfit("2026-11", [
    { source: "manual", items: [{ quantity: 2, unitPrice: 375, lineTotal: 750, purchaseCostAtOrder: 250 }] },
  ]);
  assert.equal(summary.deliveredOrderCount, 0);
  assert.equal(summary.manualSaleCount, 1);
  assert.equal(summary.totalDeliveredProductRevenue, 750);
  assert.equal(summary.totalCOGS, 500);
  assert.equal(summary.grossProfit, 250);
  assert.deepEqual(summary.partners.map((item) => item.profitShare), [62.5, 62.5, 62.5]);
  assert.equal(summary.brandCapital, 62.5);
});

test("keeps withdrawals within an individual monthly partner allocation", () => {
  const balances = calculatePartnerBalancesCents([2500, 2500, 2500], [
    { partnerNumber: 1, amountCents: 1000 },
    { partnerNumber: 2, amountCents: 3000 },
  ]);
  assert.equal(balances[0].remainingShareCents, 1500);
  assert.equal(balances[1].remainingShareCents, 0);
  assert.deepEqual(balances.map((item) => item.partnerName), ["Mahmoud", "Khaled", "Ziad"]);
  assert.equal(balances.length, 3); // Brand Capital is retained and has no withdrawal balance.
  assert.equal(isPartnerNumber(4), false);
});

test("computes November 2026 boundaries using Egypt local midnight", () => {
  const { start, end } = financeMonthRange("2026-11");
  assert.equal(egyptMonthKeyForDate(start), "2026-11");
  assert.equal(egyptMonthKeyForDate(new Date(end.getTime() - 1)), "2026-11");
  assert.equal(egyptMonthKeyForDate(end), "2026-12");
  assert.equal(isDateInFinanceMonth(new Date("2026-11-30T00:00:00.000Z"), "2026-11"), true);
  assert.equal(isDateInFinanceMonth(new Date("2026-12-01T00:00:00.000Z"), "2026-11"), false);
  assert.throws(() => financeMonthRange("2026-13"), /Invalid finance month/);
  const summer = financeMonthRange("2026-05");
  assert.equal(egyptMonthKeyForDate(summer.start), "2026-05");
  assert.equal(egyptMonthKeyForDate(new Date(summer.end.getTime() - 1)), "2026-05");
});

test("collects finance months from delivered, legacy, and allocated groups and ignores unexpected values", () => {
  const now = new Date("2026-11-07T10:00:00.000Z");
  assert.deepEqual(collectAvailableFinanceMonths([], [], [], now), ["2026-11"]);
  assert.deepEqual(collectAvailableFinanceMonths(
    [{ _id: "2026-10" }, null, { _id: null }, { _id: "not-a-month" }],
    [{ _id: "2026-09" }, {}],
    ["2026-08", null, 202608, "2026-13"],
    now,
  ), ["2026-11", "2026-10", "2026-09", "2026-08"]);
});

test("withdrawal month aggregation safely converts legacy dates and excludes invalid values", () => {
  const pipeline = withdrawalMonthAggregationPipeline();
  const conversion = pipeline.find((stage) => "$set" in stage)?.$set?._financeWithdrawalAt.$convert;
  assert.deepEqual(conversion, { input: "$withdrawalDate", to: "date", onError: null, onNull: null });
  assert.equal(pipeline.some((stage) => "$match" in stage && stage.$match._financeWithdrawalAt?.$type === "date"), true);
  const grouping = pipeline.find((stage) => "$group" in stage)?.$group?._id.$dateToString;
  assert.equal(grouping.timezone, "Africa/Cairo");
});

test("allocated month aggregation preserves distinct semantics for arrays, null, and missing fields", () => {
  assert.deepEqual(allocatedFinanceMonthAggregationPipeline(), [
    { $unwind: { path: "$allocationMonth", preserveNullAndEmptyArrays: true } },
    { $group: { _id: "$allocationMonth" } },
  ]);
  assert.deepEqual(collectAvailableFinanceMonths([], [], [
    "2026-08", "2026-08", null, undefined, "legacy-value", "2026-09", 202609,
  ], new Date("2026-11-07T10:00:00.000Z")), ["2026-11", "2026-09", "2026-08"]);
});

test("withdrawal idempotency index excludes legacy records without string keys", () => {
  assert.deepEqual(PARTNER_WITHDRAWAL_IDEMPOTENCY_INDEX_OPTIONS.partialFilterExpression, {
    idempotencyKey: { $type: "string" },
  });
  assert.equal(PARTNER_WITHDRAWAL_IDEMPOTENCY_INDEX_OPTIONS.unique, true);
});

test("finance months route returns the existing Admin authorization response before database work", () => {
  const source = readFileSync(new URL("../src/app/api/admin/finance/months/route.ts", import.meta.url), "utf8");
  const authorize = source.indexOf("const authorization = await authorizeAdminApi();");
  const unauthorizedReturn = source.indexOf("if (authorization.response) return authorization.response;");
  const infrastructure = source.indexOf("await ensurePartnerWithdrawalInfrastructure();");
  assert.ok(authorize >= 0 && unauthorizedReturn > authorize && infrastructure > unauthorizedReturn);
});

test("finance months logs safe MongoDB diagnostics without returning them to clients", () => {
  const source = readFileSync(new URL("../src/app/api/admin/finance/months/route.ts", import.meta.url), "utf8");
  assert.match(source, /errorMessage:\s*diagnostic\.message/);
  assert.match(source, /errorCodeName/);
  assert.match(source, /errorLabels/);
  assert.match(source, /errorCode/);
  assert.match(source, /error:\s*"Unable to load finance months\."/);
  assert.doesNotMatch(source, /NextResponse\.json\(\{[^}]*errorMessage|NextResponse\.json\(\{[^}]*errorCodeName/s);
});
