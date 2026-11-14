"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowDownToLine, BadgeDollarSign, ChevronLeft, ChevronRight, CircleAlert, Coins, RefreshCw, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { CashManagement } from "@/components/admin/CashManagement";

type PartnerNumber = 1 | 2 | 3;
const PARTNER_NAMES: Record<PartnerNumber, string> = { 1: "Mahmoud", 2: "Khaled", 3: "Ziad" };
type PartnerProfit = {
  partner: PartnerNumber;
  partnerName: string;
  profitShare: number;
  totalWithdrawals: number;
  remainingShare: number;
};
type ProfitData = {
  month: string;
  deliveredOrderCount: number;
  manualSaleCount: number;
  totalDeliveredProductRevenue: number;
  costedProductRevenue: number;
  uncostedProductRevenue: number;
  totalCOGS: number;
  grossProfit: number;
  profitBeforeOperationalExpenses: number;
  totalPiecesSold: number;
  costedPiecesCount: number;
  uncostedPiecesCount: number;
  averageProfitPerPiece: number | null;
  costCoveragePercentage: number | null;
  invalidItemsCount: number;
  missingPurchaseCostItemsCount: number;
  missingDeliveryDateOrderCount: number;
  brandCapital: number;
  partners: PartnerProfit[];
};
type Withdrawal = {
  partnerNumber: PartnerNumber;
  amount: number;
  withdrawalDate: string;
  allocationMonth?: string;
  notes?: string;
  createdAt: string;
  createdBy: "primary";
};
type Pagination = { total: number; page: number; limit: number; totalPages: number };
type ProfitResponse = { success?: boolean; data?: ProfitData; error?: string };
type WithdrawalsResponse = { success?: boolean; data?: Withdrawal[]; pagination?: Pagination; error?: string };
type CreateWithdrawalResponse = { success?: boolean; data?: Withdrawal; error?: string };
type MonthsResponse = { success?: boolean; data?: { month: string; label: string }[]; error?: string };

const HISTORY_PAGE_SIZE = 10;

function formatEgp(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${new Intl.NumberFormat("en-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} EGP`;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat("en-EG", { dateStyle: "medium" }).format(date);
}

function localToday() {
  const date = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function currentEgyptMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}`;
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat("en-EG", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00.000Z`));
}

function LoadingCards() {
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="status" aria-label="Loading finance summary">{Array.from({ length: 7 }, (_, index) => <Skeleton key={index} className="h-32 rounded-xl" />)}</div>;
}

const summaryCards = [
  { key: "totalDeliveredProductRevenue", label: "Product revenue", description: "Delivered website orders and manual sales; excludes shipping", icon: Coins, color: "bg-red-50 text-red-700" },
  { key: "totalCOGS", label: "Cost of goods sold", description: "From order cost snapshots", icon: BadgeDollarSign, color: "bg-amber-50 text-amber-700" },
  { key: "grossProfit", label: "Net profit before operational expenses", description: "Costed sales only; excludes shipping and operational expenses", icon: Wallet, color: "bg-emerald-50 text-emerald-700" },
  { key: "costedProductRevenue", label: "Costed product revenue", description: "Revenue with known cost", icon: Coins, color: "bg-blue-50 text-blue-700" },
  { key: "uncostedProductRevenue", label: "Uncosted product revenue", description: "Historical cost unavailable", icon: CircleAlert, color: "bg-orange-50 text-orange-700" },
  { key: "costCoveragePercentage", label: "Cost coverage", description: "Costed revenue / total revenue", icon: BadgeDollarSign, color: "bg-rose-50 text-rose-700" },
  { key: "averageProfitPerPiece", label: "Average profit per piece", description: "Costed pieces only", icon: ArrowDownToLine, color: "bg-pink-50 text-pink-700" },
] as const;

export default function AdminFinancePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedMonth = searchParams.get("month");
  const month = requestedMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) && Number(requestedMonth.slice(0, 4)) >= 2000 && Number(requestedMonth.slice(0, 4)) <= 2100
    ? requestedMonth
    : currentEgyptMonth();
  const [profit, setProfit] = useState<ProfitData | null>(null);
  const [availableMonths, setAvailableMonths] = useState<{ month: string; label: string }[]>([]);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ total: 0, page: 1, limit: HISTORY_PAGE_SIZE, totalPages: 0 });
  const [historyPage, setHistoryPage] = useState(1);
  const [profitLoading, setProfitLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [profitError, setProfitError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [amount, setAmount] = useState("");
  const [partner, setPartner] = useState<PartnerNumber>(1);
  const [withdrawalDate, setWithdrawalDate] = useState(localToday);
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const idempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const loadRequestRef = useRef(0);

  const loadData = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setProfitLoading(true);
    setHistoryLoading(true);
    setProfitError("");
    setHistoryError("");
    const query = new URLSearchParams({ page: String(historyPage), limit: String(HISTORY_PAGE_SIZE), month });
    const monthQuery = new URLSearchParams({ month });
    const results = await Promise.allSettled([
      fetch(`/api/admin/partners/profit?${monthQuery}`, { cache: "no-store" }).then(async (response) => {
        const result = await response.json() as ProfitResponse;
        if (!response.ok || !result.success || !result.data) throw new Error(result.error ?? "Unable to load profit data.");
        return result.data;
      }),
      fetch(`/api/admin/partner-withdrawals?${query.toString()}`, { cache: "no-store" }).then(async (response) => {
        const result = await response.json() as WithdrawalsResponse;
        if (!response.ok || !result.success || !result.pagination) throw new Error(result.error ?? "Unable to load withdrawal history.");
        return { data: result.data ?? [], pagination: result.pagination };
      }),
      fetch("/api/admin/finance/months", { cache: "no-store" }).then(async (response) => {
        const result = await response.json() as MonthsResponse;
        if (!response.ok || !result.success || !result.data) throw new Error(result.error ?? "Unable to load finance months.");
        return result.data;
      }),
    ]);

    if (requestId !== loadRequestRef.current) return;
    const [profitResult, historyResult, monthsResult] = results;
    if (profitResult.status === "fulfilled") setProfit(profitResult.value);
    else setProfitError(profitResult.reason instanceof Error ? profitResult.reason.message : "Unable to load profit data.");
    if (historyResult.status === "fulfilled") {
      setWithdrawals(historyResult.value.data);
      setPagination(historyResult.value.pagination);
    } else {
      setHistoryError(historyResult.reason instanceof Error ? historyResult.reason.message : "Unable to load withdrawal history.");
    }
    if (monthsResult.status === "fulfilled") setAvailableMonths(monthsResult.value);
    setProfitLoading(false);
    setHistoryLoading(false);
  }, [historyPage, month]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function submitWithdrawal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || Math.abs(Math.round(parsedAmount * 100) - parsedAmount * 100) > 1e-7) {
      setFormError("Enter a positive amount with no more than two decimal places.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(withdrawalDate) || Number.isNaN(new Date(`${withdrawalDate}T00:00:00`).getTime())) {
      setFormError("Choose a valid withdrawal date.");
      return;
    }
    if (withdrawalDate.slice(0, 7) !== month) {
      setFormError("The withdrawal date must fall within the selected allocation month.");
      return;
    }
    if (notes.length > 500) {
      setFormError("Notes must be 500 characters or fewer.");
      return;
    }

    const normalizedNotes = notes.trim();
    const fingerprint = JSON.stringify({ partnerNumber: partner, amount: parsedAmount, withdrawalDate, allocationMonth: month, notes: normalizedNotes });
    const key = idempotencyRef.current?.fingerprint === fingerprint
      ? idempotencyRef.current.key
      : crypto.randomUUID();
    idempotencyRef.current = { fingerprint, key };

    setSaving(true);
    try {
      const response = await fetch("/api/admin/partner-withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerNumber: partner, amount: parsedAmount, withdrawalDate, allocationMonth: month, ...(normalizedNotes ? { notes: normalizedNotes } : {}), idempotencyKey: key }),
      });
      const result = await response.json() as CreateWithdrawalResponse;
      if (!response.ok || !result.success || !result.data) throw new Error(result.error ?? "Unable to record withdrawal.");
      idempotencyRef.current = null;
      setAmount("");
      setNotes("");
      setHistoryPage(1);
      toast.success("Withdrawal recorded.");
      await loadData();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to record withdrawal.";
      setFormError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  function retryData() {
    void loadData();
  }

  const selectedBalance = profit?.partners.find((item) => item.partner === partner)?.remainingShare ?? 0;
  const selectedMonthLabel = profit ? monthLabel(profit.month) : monthLabel(month);
  const showingFrom = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const showingTo = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <section className="space-y-6">
      <CashManagement />
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div><h1 className="text-3xl font-bold tracking-tight">Finance</h1><p className="mt-2 text-slate-600">Monthly delivered sales, profit before operational expenses, and partner distributions.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="finance-month" className="text-sm font-medium text-slate-700">Report month</label>
          <select id="finance-month" value={month} onChange={(event) => { setHistoryPage(1); router.push(`/admin/finance?month=${encodeURIComponent(event.target.value)}`); }} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:ring-2 focus-visible:ring-red-600">
            {(availableMonths.some((item) => item.month === month) ? availableMonths : [{ month, label: monthLabel(month) }, ...availableMonths]).map((item) => <option key={item.month} value={item.month}>{item.label}{item.month === currentEgyptMonth() ? " · Current" : ""}</option>)}
          </select>
          <Button variant="outline" onClick={retryData} disabled={profitLoading || historyLoading} className="w-fit"><RefreshCw className="mr-2 size-4" />Refresh</Button>
        </div>
      </header>

      {profit && <p className="-mt-3 text-sm font-medium text-red-700">Report: {selectedMonthLabel} · Monthly allocation and withdrawal balances</p>}

      {profitLoading ? <LoadingCards /> : profitError ? (
        <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 text-center shadow-sm"><p className="font-semibold">Finance summary unavailable</p><p className="mt-2 text-sm text-slate-600">{profitError}</p><Button onClick={retryData} className="mt-4 bg-violet-700 hover:bg-violet-800">Try again</Button></div>
      ) : profit ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {summaryCards.map(({ key, label, description, icon: Icon, color }) => {
            const value = profit[key];
            const display = key === "costCoveragePercentage"
              ? value === null ? "—" : `${value.toFixed(2)}%`
              : key === "averageProfitPerPiece" ? formatEgp(value) : formatEgp(value as number);
            return <article key={key} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium text-slate-500">{label}</p><p className="mt-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{display}</p></div><span className={`grid size-10 shrink-0 place-items-center rounded-xl ${color}`}><Icon className="size-5" /></span></div><p className="mt-3 text-xs text-slate-500">{description}</p></article>;
          })}
        </div>
      ) : null}

      {profit && !profitLoading && !profitError ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Delivered orders</p><p className="mt-2 text-2xl font-bold tabular-nums">{profit.deliveredOrderCount}</p></article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Manual sales</p><p className="mt-2 text-2xl font-bold tabular-nums">{profit.manualSaleCount}</p></article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pieces sold</p><p className="mt-2 text-2xl font-bold tabular-nums">{profit.totalPiecesSold}</p></article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Profit basis</p><p className="mt-2 font-semibold">Profit before operational expenses</p></article>
        <article className="rounded-xl border border-red-200 bg-red-50 p-4 shadow-sm"><p className="text-xs font-medium uppercase tracking-wide text-red-700">Brand Capital · 25%</p><p className="mt-2 text-xl font-bold text-red-900">{formatEgp(profit.brandCapital)}</p><p className="mt-1 text-xs text-red-800">Retained by the business; not withdrawable</p></article>
      </div> : null}

      {profit && (profit.invalidItemsCount > 0 || profit.missingPurchaseCostItemsCount > 0 || profit.missingDeliveryDateOrderCount > 0) ? <aside className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="status">
        <h2 className="font-semibold">Financial records need attention</h2>
        <ul className="mt-2 list-inside list-disc space-y-1">
          {profit.invalidItemsCount > 0 && <li>{profit.invalidItemsCount} invalid item record(s) excluded from calculations.</li>}
          {profit.missingPurchaseCostItemsCount > 0 && <li>{profit.missingPurchaseCostItemsCount} item record(s) have no usable order-time cost; their revenue is shown as uncosted.</li>}
          {profit.missingDeliveryDateOrderCount > 0 && <li>{profit.missingDeliveryDateOrderCount} Delivered order(s) have no reliable Delivered timestamp and are unassigned to a month.</li>}
        </ul>
      </aside> : null}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-5 py-4 sm:px-6"><h2 className="text-lg font-semibold">Monthly profit distribution</h2><p className="mt-1 text-sm text-slate-500">Four equal portions of this month’s profit before operational expenses. Withdrawals reduce only the selected month’s partner allocation.</p></header>
        {profitLoading ? <div className="space-y-3 p-5" role="status" aria-label="Loading partner balances">{[1, 2, 3].map((item) => <Skeleton key={item} className="h-12 w-full" />)}</div> : profitError || !profit ? <p className="p-6 text-sm text-slate-600">Partner balances are unavailable until profit data loads.</p> : <>
          <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Allocation</th><th className="px-4 py-3">Share</th><th className="px-4 py-3">Allocated</th><th className="px-4 py-3">Withdrawals</th><th className="px-5 py-3 text-right">Remaining this month</th></tr></thead><tbody className="divide-y divide-slate-100">{profit.partners.map((item) => <tr key={item.partner}><td className="px-5 py-4 font-semibold">{PARTNER_NAMES[item.partner]}</td><td className="px-4 py-4">25%</td><td className="px-4 py-4">{formatEgp(item.profitShare)}</td><td className="px-4 py-4">{formatEgp(item.totalWithdrawals)}</td><td className="px-5 py-4 text-right font-semibold text-red-700">{formatEgp(item.remainingShare)}</td></tr>)}<tr className="bg-red-50"><td className="px-5 py-4 font-semibold text-red-900">Brand Capital</td><td className="px-4 py-4">25%</td><td className="px-4 py-4">{formatEgp(profit.brandCapital)}</td><td className="px-4 py-4 text-slate-500">Retained</td><td className="px-5 py-4 text-right font-semibold text-red-900">{formatEgp(profit.brandCapital)}</td></tr></tbody></table></div>
          <div className="divide-y divide-slate-100 md:hidden">{profit.partners.map((item) => <article key={item.partner} className="space-y-2 p-4"><h3 className="font-semibold">{PARTNER_NAMES[item.partner]} — 25%</h3><div className="grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs text-slate-500">Monthly allocation</p><p>{formatEgp(item.profitShare)}</p></div><div><p className="text-xs text-slate-500">Withdrawn this month</p><p>{formatEgp(item.totalWithdrawals)}</p></div><div className="col-span-2"><p className="text-xs text-slate-500">Remaining this month</p><p className="font-semibold text-red-700">{formatEgp(item.remainingShare)}</p></div></div></article>)}<article className="space-y-2 bg-red-50 p-4"><h3 className="font-semibold text-red-900">Brand Capital — 25%</h3><p className="font-bold text-red-900">{formatEgp(profit.brandCapital)}</p><p className="text-xs text-red-800">Retained by the business; not a partner withdrawal balance.</p></article></div>
        </>}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex items-start gap-3 border-b border-slate-100 p-5 sm:p-6"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-red-50 text-red-700"><Wallet className="size-5" /></span><div><h2 className="font-semibold">Record a partner withdrawal</h2><p className="mt-1 text-sm text-slate-500">{PARTNER_NAMES[partner]} available from {selectedMonthLabel} allocation: {formatEgp(selectedBalance)}</p><p className="mt-1 text-xs text-slate-500">Balances are monthly, not cumulative. Brand Capital cannot be withdrawn here.</p></div></header>
        <form onSubmit={submitWithdrawal} className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6 xl:grid-cols-4">
          <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Partner</span><select value={partner} onChange={(event) => setPartner(Number(event.target.value) as PartnerNumber)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-red-600"><option value={1}>Mahmoud</option><option value={2}>Khaled</option><option value={3}>Ziad</option></select></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Amount (EGP)</span><Input type="number" inputMode="decimal" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" className="h-10" /></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Withdrawal date</span><Input type="date" required value={withdrawalDate} onChange={(event) => setWithdrawalDate(event.target.value)} className="h-10" /></label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700"><span>Notes <span className="font-normal text-slate-400">(optional)</span></span><Input maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional note" className="h-10" /></label>
          <div className="sm:col-span-2 xl:col-span-4">
            {formError ? <p className="mb-3 flex items-start gap-2 text-sm text-rose-700" role="alert"><CircleAlert className="mt-0.5 size-4 shrink-0" />{formError}</p> : null}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-slate-500">The server verifies this month’s remaining allocation inside a transaction. Entries are append-only.</p><Button type="submit" disabled={saving || profitLoading || Boolean(profitError) || !profit} className="bg-red-700 hover:bg-red-800">{saving ? <><RefreshCw className="mr-2 size-4 animate-spin" />Saving…</> : <><ArrowDownToLine className="mr-2 size-4" />Record withdrawal</>}</Button></div>
          </div>
        </form>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-col justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:px-6"><div><h2 className="text-lg font-semibold">{selectedMonthLabel} withdrawals</h2><p className="mt-1 text-sm text-slate-500">Append-only cash-out ledger attributed to this allocation month. Historical entries use their withdrawal date.</p></div><span className="text-sm text-slate-500">{pagination.total} {pagination.total === 1 ? "entry" : "entries"}</span></header>
        {historyLoading ? <div className="space-y-3 p-5" role="status" aria-label="Loading withdrawal history">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-12 w-full" />)}</div> : historyError ? <div className="flex min-h-48 flex-col items-center justify-center px-6 text-center"><p className="font-semibold">Withdrawal history unavailable</p><p className="mt-2 text-sm text-slate-600">{historyError}</p><Button onClick={retryData} className="mt-4 bg-violet-700 hover:bg-violet-800">Try again</Button></div> : withdrawals.length === 0 ? <div className="flex min-h-48 flex-col items-center justify-center px-6 text-center"><span className="grid size-11 place-items-center rounded-xl bg-violet-50 text-violet-700"><ArrowDownToLine className="size-5" /></span><h3 className="mt-3 font-semibold">No withdrawals recorded</h3><p className="mt-1 text-sm text-slate-500">Recorded partner withdrawals will appear here.</p></div> : <>
          <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Partner</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Withdrawal date</th><th className="px-4 py-3">Allocation month</th><th className="px-5 py-3">Notes</th></tr></thead><tbody className="divide-y divide-slate-100">{withdrawals.map((entry, index) => <tr key={`${entry.createdAt}-${entry.partnerNumber}-${index}`}><td className="px-5 py-4 font-medium">{PARTNER_NAMES[entry.partnerNumber]}</td><td className="px-4 py-4 font-semibold">{formatEgp(entry.amount)}</td><td className="whitespace-nowrap px-4 py-4 text-slate-600">{formatDate(entry.withdrawalDate)}</td><td className="px-4 py-4 text-slate-600">{entry.allocationMonth ?? selectedMonthLabel}</td><td className="max-w-sm truncate px-5 py-4 text-slate-600" title={entry.notes}>{entry.notes || "—"}</td></tr>)}</tbody></table></div>
          <div className="divide-y divide-slate-100 md:hidden">{withdrawals.map((entry, index) => <article key={`${entry.createdAt}-${entry.partnerNumber}-${index}`} className="space-y-2 p-4"><div className="flex items-start justify-between gap-3"><h3 className="font-semibold">{PARTNER_NAMES[entry.partnerNumber]}</h3><span className="font-semibold">{formatEgp(entry.amount)}</span></div><p className="text-sm text-slate-500">Withdrawal: {formatDate(entry.withdrawalDate)} · Allocation: {entry.allocationMonth ?? selectedMonthLabel}</p>{entry.notes ? <p className="break-words text-sm text-slate-600">{entry.notes}</p> : null}</article>)}</div>
          <footer className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-5"><p className="text-slate-500">Showing {showingFrom}–{showingTo} of {pagination.total}</p><div className="flex items-center justify-between gap-3 sm:justify-end"><span className="text-slate-600">Page {pagination.page} of {Math.max(1, pagination.totalPages)}</span><div className="flex gap-2"><Button variant="outline" size="sm" aria-label="Previous withdrawal page" disabled={historyPage <= 1 || historyLoading} onClick={() => setHistoryPage((value) => Math.max(1, value - 1))}><ChevronLeft className="size-4" /><span className="hidden sm:inline">Previous</span></Button><Button variant="outline" size="sm" aria-label="Next withdrawal page" disabled={historyPage >= pagination.totalPages || historyLoading} onClick={() => setHistoryPage((value) => value + 1)}><span className="hidden sm:inline">Next</span><ChevronRight className="size-4" /></Button></div></div></footer>
        </>}
      </section>
    </section>
  );
}
