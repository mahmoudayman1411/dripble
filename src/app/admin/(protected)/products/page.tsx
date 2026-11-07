"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Edit3, Package, Plus, Search, Star, ToggleLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PRODUCT_CATEGORIES, PRODUCT_SEASONS, type ProductCategory, type ProductSeason, type SerializedProduct } from "@/types/product";

type Pagination = { total: number; page: number; limit: number; totalPages: number };
type ProductsResponse = { success?: boolean; data?: SerializedProduct[]; pagination?: Pagination; error?: string };

const initialPagination = { total: 0, page: 1, limit: 10, totalPages: 0 };

function formatEgp(value: number) {
  return `${new Intl.NumberFormat("en-EG", { maximumFractionDigits: 2 }).format(value)} EGP`;
}

function LoadingRows() {
  return <div className="space-y-3 p-4" role="status" aria-label="Loading products">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-16 w-full rounded-lg" />)}</div>;
}

function ProductStatus({ active }: { active: boolean }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{active ? "Active" : "Inactive"}</span>;
}

export default function AdminProductsPage() {
  const router = useRouter();
  const [products, setProducts] = useState<SerializedProduct[]>([]);
  const [pagination, setPagination] = useState<Pagination>(initialPagination);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<ProductCategory | "">("");
  const [club, setClub] = useState("");
  const [season, setSeason] = useState<ProductSeason | "">("");
  const [active, setActive] = useState<"" | "true" | "false">("");
  const [featured, setFeatured] = useState<"" | "true" | "false">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [changingId, setChangingId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page), limit: "10" });
    if (search.trim()) params.set("search", search.trim());
    if (category) params.set("category", category);
    if (club.trim()) params.set("club", club.trim());
    if (season) params.set("season", season);
    if (active) params.set("isActive", active);
    if (featured) params.set("featured", featured);
    setLoading(true);
    setError("");
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/products?${params.toString()}`, { signal: controller.signal, cache: "no-store" });
        const result = await response.json() as ProductsResponse;
        if (!response.ok || !result.success || !result.pagination) throw new Error(result.error ?? "Unable to load products.");
        setProducts(result.data ?? []);
        setPagination(result.pagination);
      } catch (reason) {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "Unable to load products. Please try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, search ? 300 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [page, search, category, club, season, active, featured, retry]);

  function resetPage() { setPage(1); }

  async function toggleProduct(product: SerializedProduct) {
    const action = product.isActive ? "deactivate" : "activate";
    if (!window.confirm(`Are you sure you want to ${action} “${product.name}”?`)) return;
    setChangingId(product._id);
    try {
      const response = await fetch(`/api/admin/products/${encodeURIComponent(product._id)}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !product.isActive }),
      });
      const result = await response.json() as ProductsResponse;
      if (!response.ok || !result.success) throw new Error(result.error ?? `Unable to ${action} product.`);
      toast.success(`Product ${product.isActive ? "deactivated" : "activated"}.`);
      setRetry((value) => value + 1);
      router.refresh();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : `Unable to ${action} product.`);
    } finally {
      setChangingId("");
    }
  }

  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const to = Math.min(pagination.page * pagination.limit, pagination.total);

  return <section className="space-y-6">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><h1 className="text-3xl font-bold tracking-tight">Products</h1><p className="mt-2 text-slate-600">Manage your catalog, inventory, and storefront visibility.</p></div><Button asChild className="bg-violet-700 hover:bg-violet-800"><Link href="/admin/products/new"><Plus className="mr-2 size-4" />Add product</Link></Button></header>

    <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <label className="relative block xl:col-span-2"><span className="sr-only">Search product name or slug</span><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" /><Input value={search} maxLength={100} onChange={(event) => { setSearch(event.target.value); resetPage(); }} placeholder="Search name or slug…" className="h-10 pl-9" /></label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600"><span>Category</span><select value={category} onChange={(event) => { setCategory(event.target.value as ProductCategory | ""); resetPage(); }} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">All categories</option>{PRODUCT_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600"><span>Club</span><Input value={club} maxLength={120} onChange={(event) => { setClub(event.target.value); resetPage(); }} placeholder="Exact club name" className="h-10" /></label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600"><span>Season</span><select value={season} onChange={(event) => { setSeason(event.target.value as ProductSeason | ""); resetPage(); }} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">All seasons</option>{PRODUCT_SEASONS.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600"><span>Status</span><select value={active} onChange={(event) => { setActive(event.target.value as typeof active); resetPage(); }} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">All statuses</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600"><span>Featured</span><select value={featured} onChange={(event) => { setFeatured(event.target.value as typeof featured); resetPage(); }} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"><option value="">All products</option><option value="true">Featured</option><option value="false">Not featured</option></select></label>
    </div>

    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {loading ? <LoadingRows /> : error ? <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><p className="font-semibold">Products could not be loaded</p><p className="mt-2 max-w-md text-sm text-slate-600">{error}</p><Button className="mt-4 bg-violet-700 hover:bg-violet-800" onClick={() => setRetry((value) => value + 1)}>Try again</Button></div> : products.length === 0 ? <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><span className="grid size-12 place-items-center rounded-xl bg-violet-50 text-violet-700"><Package className="size-6" /></span><h2 className="mt-4 font-semibold">No products found</h2><p className="mt-1 max-w-md text-sm text-slate-600">Try different filters or add a product to your catalog.</p><Button asChild className="mt-4 bg-violet-700 hover:bg-violet-800"><Link href="/admin/products/new"><Plus className="mr-2 size-4" />Add product</Link></Button></div> : <>
        <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Product</th><th className="px-4 py-3">Category / Club</th><th className="px-4 py-3">Season</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Visibility</th><th className="px-4 py-3">Featured</th><th className="px-5 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{products.map((product) => <tr key={product._id} className="hover:bg-violet-50/30"><td className="px-5 py-3"><div className="flex min-w-64 items-center gap-3"><div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">{product.images?.[0] ? <Image src={product.images[0]} alt="" width={48} height={48} unoptimized className="size-full object-cover" /> : <Package className="size-5 text-slate-400" />}</div><div className="min-w-0"><p className="truncate font-semibold text-slate-900">{product.name}</p><p className="truncate text-xs text-slate-500">/{product.slug}</p></div></div></td><td className="px-4 py-3"><p>{product.category}</p><p className="text-xs text-slate-500">{product.club}</p></td><td className="px-4 py-3">{product.season ?? "—"}</td><td className="whitespace-nowrap px-4 py-3"><p className="font-semibold">{formatEgp(product.hasOffer && product.offerPrice ? product.offerPrice : product.price)}</p>{product.hasOffer && product.offerPrice ? <p className="text-xs text-slate-500 line-through">{formatEgp(product.price)}</p> : null}</td><td className="px-4 py-3"><ProductStatus active={product.isActive} /></td><td className="px-4 py-3">{product.featured ? <span className="inline-flex items-center gap-1 text-amber-700"><Star className="size-4 fill-amber-400" />Featured</span> : <span className="text-slate-400">—</span>}</td><td className="px-5 py-3"><div className="flex justify-end gap-2"><Button asChild size="sm" variant="outline" className="border-violet-200 text-violet-800"><Link href={`/admin/products/${encodeURIComponent(product._id)}/edit`}><Edit3 className="mr-1.5 size-3.5" />Edit</Link></Button><Button type="button" size="sm" variant="outline" disabled={changingId === product._id} onClick={() => toggleProduct(product)} aria-label={`${product.isActive ? "Deactivate" : "Activate"} ${product.name}`} title={product.isActive ? "Deactivate product" : "Activate product"}><ToggleLeft className="mr-1.5 size-4" />{product.isActive ? "Deactivate" : "Activate"}</Button></div></td></tr>)}</tbody></table></div>
        <div className="divide-y divide-slate-100 md:hidden">{products.map((product) => <article key={product._id} className="space-y-3 p-4"><div className="flex gap-3"><div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">{product.images?.[0] ? <Image src={product.images[0]} alt="" width={64} height={64} unoptimized className="size-full object-cover" /> : <Package className="size-6 text-slate-400" />}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{product.name}</h2><ProductStatus active={product.isActive} /></div><p className="truncate text-xs text-slate-500">/{product.slug}</p><p className="mt-1 text-sm text-slate-600">{product.category} · {product.club} · {product.season ?? "—"}</p></div></div><div className="flex items-center justify-between"><div><p className="font-semibold">{formatEgp(product.hasOffer && product.offerPrice ? product.offerPrice : product.price)}</p>{product.hasOffer && product.offerPrice ? <p className="text-xs text-slate-500 line-through">{formatEgp(product.price)}</p> : null}</div>{product.featured ? <span className="inline-flex items-center gap-1 text-xs text-amber-700"><Star className="size-3.5 fill-amber-400" />Featured</span> : null}</div><div className="flex gap-2"><Button asChild size="sm" variant="outline" className="flex-1 border-violet-200 text-violet-800"><Link href={`/admin/products/${encodeURIComponent(product._id)}/edit`}><Edit3 className="mr-1.5 size-4" />Edit</Link></Button><Button size="sm" variant="outline" className="flex-1" disabled={changingId === product._id} onClick={() => toggleProduct(product)}><ToggleLeft className="mr-1.5 size-4" />{product.isActive ? "Deactivate" : "Activate"}</Button></div></article>)}</div>
        <footer className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-5"><p className="text-slate-500">Showing {from}–{to} of {pagination.total}</p><div className="flex items-center justify-between gap-3 sm:justify-end"><span className="text-slate-600">Page {pagination.page} of {Math.max(pagination.totalPages, 1)}</span><div className="flex gap-2"><Button variant="outline" size="sm" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft className="size-4" /><span className="hidden sm:inline">Previous</span></Button><Button variant="outline" size="sm" aria-label="Next page" disabled={page >= pagination.totalPages} onClick={() => setPage((value) => value + 1)}><span className="hidden sm:inline">Next</span><ChevronRight className="size-4" /></Button></div></div></footer>
      </>}
    </div>
  </section>;
}
