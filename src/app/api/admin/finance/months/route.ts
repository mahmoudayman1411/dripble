import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import { ensurePartnerWithdrawalInfrastructure, loadAvailableFinanceMonths } from "@/lib/partner-withdrawals";
import { financeMonthLabel } from "@/lib/finance-month";

export const runtime = "nodejs";

export async function GET() {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  let failedOperation = "initialize_partner_withdrawal_infrastructure";
  try {
    await ensurePartnerWithdrawalInfrastructure();
    failedOperation = "aggregate_available_finance_months";
    const months = await loadAvailableFinanceMonths();
    return NextResponse.json({
      success: true,
      data: months.map((month) => ({ month, label: financeMonthLabel(month) })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const diagnostic = error instanceof Error
      ? error as Error & { code?: unknown; codeName?: unknown; errorLabels?: unknown }
      : undefined;
    const errorCode = typeof diagnostic?.code === "number" || typeof diagnostic?.code === "string"
      ? diagnostic.code
      : undefined;
    const errorCodeName = typeof diagnostic?.codeName === "string" ? diagnostic.codeName : undefined;
    const errorLabels = Array.isArray(diagnostic?.errorLabels)
      && diagnostic.errorLabels.every((label): label is string => typeof label === "string")
      ? diagnostic.errorLabels
      : undefined;
    console.error("Finance months request failed", {
      operation: failedOperation,
      errorName: diagnostic?.name ?? "UnknownError",
      ...(typeof diagnostic?.message === "string" ? { errorMessage: diagnostic.message } : {}),
      ...(errorCode !== undefined ? { errorCode } : {}),
      ...(errorCodeName !== undefined ? { errorCodeName } : {}),
      ...(errorLabels !== undefined ? { errorLabels } : {}),
    });
    return NextResponse.json({ success: false, error: "Unable to load finance months." }, { status: 500 });
  }
}
