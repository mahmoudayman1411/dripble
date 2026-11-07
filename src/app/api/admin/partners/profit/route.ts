import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/admin-auth";
import { ensurePartnerWithdrawalInfrastructure, loadPartnerProfitSummary } from "@/lib/partner-withdrawals";
import { parseFinanceMonth } from "@/lib/finance-month";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authorization = await authorizeAdminApi();
  if (authorization.response) return authorization.response;

  try {
    const params = new URL(request.url).searchParams;
    if (Array.from(params.keys()).some((key) => key !== "month") || params.getAll("month").length > 1) {
      return NextResponse.json({ success: false, error: "Invalid finance month." }, { status: 400 });
    }
    let month: string;
    try {
      month = parseFinanceMonth(params.get("month"));
    } catch {
      return NextResponse.json({ success: false, error: "Invalid finance month." }, { status: 400 });
    }
    await ensurePartnerWithdrawalInfrastructure();
    const data = await loadPartnerProfitSummary(month);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to calculate partner profit." }, { status: 500 });
  }
}
