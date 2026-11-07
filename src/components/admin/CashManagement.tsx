"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Entry = { type: string; amountCents: number; direction: "in" | "out"; description: string; createdAt: string; actor: string; notes?: string };
type Data = { summary: { balanceCents: number; collectedRevenueCents: number; purchasesCents: number; withdrawalsCents: number; expensesCents: number }; entries: Entry[] };
const money = (cents: number) => `${(cents / 100).toFixed(2)} EGP`;

export function CashManagement() {
  const [data, setData] = useState<Data | null>(null);
  const [type, setType] = useState("inventory_purchase");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/finance/cash", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? "Unable to load cash balance.");
      setData(result as Data);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to load cash balance."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true);
    try {
      const response = await fetch("/api/admin/finance/cash", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, amount: Number(amount), description, ...(type === "manual_adjustment" ? { direction, notes } : {}), idempotencyKey: crypto.randomUUID() }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? "Unable to record cash movement.");
      setAmount(""); setDescription(""); setNotes(""); toast.success("Cash movement recorded."); await reload();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to record cash movement."); }
    finally { setSaving(false); }
  }
  return <section className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-5">
    <header><h2 className="text-xl font-semibold text-emerald-950">Cash management</h2><p className="text-sm text-slate-600">Available cash calculated from append-only cash movements. Separate from profit and partner allocations.</p></header>
    {loading ? <p role="status">Loading cash ledger…</p> : data ? <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><article className="rounded-lg bg-white p-4"><p className="text-xs text-slate-500">Current cash balance</p><strong className="text-xl">{money(data.summary.balanceCents)}</strong></article>{[["Collected product revenue", data.summary.collectedRevenueCents], ["Inventory purchases", data.summary.purchasesCents], ["Withdrawals", data.summary.withdrawalsCents], ["Operating expenses", data.summary.expensesCents]].map(([label, cents]) => <article key={String(label)} className="rounded-lg bg-white p-4"><p className="text-xs text-slate-500">{label}</p><strong>{money(Number(cents))}</strong></article>)}</div>
      <form onSubmit={submit} className="grid gap-3 rounded-lg bg-white p-4 sm:grid-cols-2 xl:grid-cols-5"><select aria-label="Cash movement type" value={type} onChange={(event) => setType(event.target.value)} className="h-10 rounded-md border px-3"><option value="opening_balance">Opening balance</option><option value="inventory_purchase">Inventory purchase</option><option value="withdrawal">Withdrawal</option><option value="operating_expense">Operating expense</option><option value="manual_adjustment">Manual adjustment</option></select><Input required type="number" min="0.01" step="0.01" placeholder="Amount actually paid (EGP)" value={amount} onChange={(event) => setAmount(event.target.value)} /><Input required maxLength={300} placeholder="Description" value={description} onChange={(event) => setDescription(event.target.value)} />{type === "manual_adjustment" ? <><select aria-label="Adjustment direction" value={direction} onChange={(event) => setDirection(event.target.value as "in" | "out")} className="h-10 rounded-md border px-3"><option value="in">Increase</option><option value="out">Decrease</option></select><Input required maxLength={500} placeholder="Reason for adjustment" value={notes} onChange={(event) => setNotes(event.target.value)} /></> : null}<Button disabled={saving}>{saving ? "Recording…" : "Record cash movement"}</Button></form>
      <div className="overflow-x-auto rounded-lg bg-white"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-3">Date</th><th className="p-3">Movement</th><th className="p-3">Description</th><th className="p-3">Amount</th><th className="p-3">Admin</th></tr></thead><tbody>{data.entries.map((entry, index) => <tr key={`${entry.createdAt}-${index}`} className="border-b last:border-0"><td className="p-3">{new Date(entry.createdAt).toLocaleString()}</td><td className="p-3">{entry.type.replaceAll("_", " ")}</td><td className="p-3">{entry.description}{entry.notes ? ` — ${entry.notes}` : ""}</td><td className="p-3">{entry.direction === "out" ? "−" : "+"}{money(entry.amountCents)}</td><td className="p-3">{entry.actor}</td></tr>)}</tbody></table>{data.entries.length === 0 ? <p className="p-4 text-sm text-slate-500">No cash movements recorded.</p> : null}</div>
    </> : <p>Cash ledger unavailable.</p>}
  </section>;
}
