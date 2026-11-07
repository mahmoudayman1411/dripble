"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductForm } from "@/components/admin/ProductForm";
import type { AdminSerializedProduct } from "@/types/product";

type ProductResponse = { success?: boolean; data?: AdminSerializedProduct; error?: string };

export default function EditAdminProductPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [product, setProduct] = useState<AdminSerializedProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    if (!/^[a-f\d]{24}$/i.test(id)) return () => controller.abort();
    fetch(`/api/admin/products/${encodeURIComponent(id)}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as ProductResponse;
        if (!response.ok || !result.success || !result.data) throw new Error(result.error ?? "Unable to load product.");
        setProduct(result.data);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load product.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, retry]);

  const validId = /^[a-f\d]{24}$/i.test(id);
  const displayError = validId ? error : "This product link has an invalid ID.";
  function retryLoad() {
    setLoading(true);
    setError("");
    setRetry((value) => value + 1);
  }

  return <section className="mx-auto max-w-4xl space-y-6">
    <header><Button asChild variant="ghost" size="sm" className="-ml-2 mb-3 text-slate-600"><Link href="/admin/products"><ArrowLeft className="mr-1.5 size-4" />Back to products</Link></Button><h1 className="text-3xl font-bold tracking-tight">Edit product</h1><p className="mt-2 text-slate-600">Review product information, pricing, and inventory.</p></header>
    {displayError && (!validId || !loading) ? <div className="flex min-h-64 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 text-center"><span className="grid size-12 place-items-center rounded-xl bg-rose-50 text-rose-700"><Package className="size-6" /></span><h2 className="mt-4 font-semibold">Product could not be loaded</h2><p className="mt-2 text-sm text-slate-600">{displayError}</p><div className="mt-4 flex gap-2"><Button variant="outline" asChild><Link href="/admin/products">Back to products</Link></Button>{validId ? <Button className="bg-violet-700 hover:bg-violet-800" onClick={retryLoad}>Try again</Button> : null}</div></div> : loading ? <div className="space-y-4" role="status" aria-label="Loading product"><Skeleton className="h-40 rounded-xl" /><Skeleton className="h-64 rounded-xl" /><Skeleton className="h-48 rounded-xl" /></div> : product ? <ProductForm product={product} productId={id} /> : null}
  </section>;
}
