import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const statusColors: Record<string, string> = {
  Pending: "border-amber-200 bg-amber-50 text-amber-800",
  Confirmed: "border-violet-200 bg-violet-50 text-violet-800",
  Processing: "border-purple-200 bg-purple-50 text-purple-800",
  Shipped: "border-blue-200 bg-blue-50 text-blue-800",
  Delivered: "border-emerald-200 bg-emerald-50 text-emerald-800",
  Cancelled: "border-rose-200 bg-rose-50 text-rose-800",
};

export function OrderStatusBadge({ status, className }: { status: string; className?: string }) {
  return <Badge variant="outline" className={cn("rounded-full px-2.5 py-1 font-medium", statusColors[status] ?? "border-slate-200 bg-slate-50 text-slate-700", className)}>{status}</Badge>;
}
