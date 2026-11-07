"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Tags,
  Layers3,
  Users,
  Settings,
  Wallet,
  LogOut,
  Search,
  Menu,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import dripbleLogo from "@/images/dripbleLogo.png";

const navigation = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard, active: true },
  { label: "Orders", href: "/admin/orders", icon: ShoppingBag, active: true },
  { label: "Products", href: "/admin/products", icon: Package, active: true },
  { label: "Settings", href: "/admin/settings", icon: Settings, active: true },
];

type FinanceMonth = { month: string; label: string };

function currentFinanceMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}`;
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [financeMonths, setFinanceMonths] = useState<FinanceMonth[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/finance/months", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { success?: boolean; data?: FinanceMonth[] };
        if (response.ok && result.success && Array.isArray(result.data)) setFinanceMonths(result.data);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  async function logout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      const response = await fetch("/api/admin/logout", { method: "POST" });
      if (!response.ok) throw new Error("Sign out failed");
      router.replace("/admin/login");
      router.refresh();
    } catch {
      setLogoutError("Unable to sign out. Please try again.");
      setLoggingOut(false);
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white text-slate-900">
      <Link href="/admin" className="flex h-20 items-center gap-3 border-b border-slate-200 px-5" onClick={() => setMobileOpen(false)}>
        <Image src={dripbleLogo} alt="Dripble Store" width={132} height={52} priority className="h-12 w-auto object-contain" />
        <span className="border-l border-slate-200 pl-3 text-xs font-semibold text-slate-500">Admin</span>
      </Link>
      <nav aria-label="Admin navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
        {navigation.map(({ label, href, icon: Icon, active }) => {
          const selected = active && href !== undefined && (pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`)));
          return active && href ? (
            <Link key={label} href={href} onClick={() => setMobileOpen(false)} aria-current={selected ? "page" : undefined}
              className={cn("flex h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors", selected ? "bg-red-700 text-white shadow-sm shadow-red-900/20" : "text-slate-600 hover:bg-red-50 hover:text-red-800")}>
              <Icon className="size-5" aria-hidden="true" />{label}
            </Link>
          ) : (
            <div key={label} aria-disabled="true" title="Available in a later phase" className="flex h-11 cursor-not-allowed items-center gap-3 rounded-lg px-3 text-sm text-slate-500">
              <Icon className="size-5" aria-hidden="true" />{label}<span className="ml-auto text-[10px]">Soon</span>
            </div>
          );
        })}
        <div className="pt-1">
          <Link href="/admin/finance" onClick={() => setMobileOpen(false)} aria-current={pathname === "/admin/finance" ? "page" : undefined}
            className={cn("flex h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors", pathname === "/admin/finance" ? "bg-red-700 text-white" : "text-slate-600 hover:bg-red-50 hover:text-red-800")}>
            <Wallet className="size-5" aria-hidden="true" />Finance
          </Link>
          {pathname.startsWith("/admin/finance") ? <nav aria-label="Finance months" className="ml-5 mt-1 space-y-1 border-l border-slate-200 pl-3">
            {financeMonths.map((item) => {
              const selected = (searchParams.get("month") ?? currentFinanceMonth()) === item.month;
              return <Link key={item.month} href={`/admin/finance?month=${encodeURIComponent(item.month)}`} onClick={() => setMobileOpen(false)} aria-current={selected ? "page" : undefined}
                className={cn("block rounded-md px-3 py-2 text-xs transition-colors", selected ? "bg-red-50 font-semibold text-red-800" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900")}>
                {item.label}{item.month === currentFinanceMonth() ? <span className="ml-1 text-[10px] text-red-700">Current</span> : null}
              </Link>;
            })}
          </nav> : null}
        </div>
      </nav>
      <div className="border-t border-slate-200 p-3">
        <Button type="button" variant="ghost" onClick={logout} disabled={loggingOut} className="w-full justify-start gap-3 text-slate-600 hover:bg-red-50 hover:text-red-800">
          <LogOut className="size-5" aria-hidden="true" />{loggingOut ? "Signing out…" : "Logout"}
        </Button>
        {logoutError ? <p className="px-3 pb-2 text-xs text-red-700" role="alert">{logoutError}</p> : null}
      </div>
    </div>
  );

  return (
    <div data-admin-theme="light" className="admin-theme min-h-screen bg-slate-50 text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">{sidebar}</aside>
      {mobileOpen ? <div className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" onClick={() => setMobileOpen(false)} /> : null}
      <aside className={cn("fixed inset-y-0 left-0 z-50 w-72 transition-transform duration-200 lg:hidden", mobileOpen ? "translate-x-0" : "-translate-x-full")}>
        <div className="absolute right-3 top-5 z-10"><Button variant="ghost" size="icon" aria-label="Close admin menu" onClick={() => setMobileOpen(false)} className="text-slate-600 hover:bg-red-50 hover:text-red-800"><X className="size-5" /></Button></div>
        {sidebar}
      </aside>
      <div className="min-h-screen lg:pl-60">
        <header className="sticky top-0 z-20 flex h-[72px] items-center gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <Button variant="ghost" size="icon" aria-label="Open admin menu" className="lg:hidden" onClick={() => setMobileOpen(true)}><Menu className="size-5" /></Button>
          <div className="relative hidden w-full max-w-md sm:block"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><Input disabled placeholder="Search orders, products…" className="h-10 rounded-xl border-0 bg-slate-100 pl-10 disabled:cursor-not-allowed disabled:opacity-100" /></div>
          <div className="ml-auto flex items-center gap-3">
            <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="text-sm font-medium">Admin</span>
            <span className="grid size-9 place-items-center rounded-full bg-red-50 text-red-700"><Users className="size-5" aria-hidden="true" /></span>
            <Button type="button" variant="ghost" size="sm" onClick={logout} disabled={loggingOut} className="hidden gap-2 sm:inline-flex">
              <LogOut className="size-4" aria-hidden="true" />{loggingOut ? "Signing out…" : "Logout"}
            </Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1500px] p-4 sm:p-6 lg:p-9">{children}</main>
      </div>
    </div>
  );
}
