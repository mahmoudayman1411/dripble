import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductForm } from "@/components/admin/ProductForm";

export default function NewAdminProductPage() {
  return <section className="mx-auto max-w-4xl space-y-6">
    <header><Button asChild variant="ghost" size="sm" className="-ml-2 mb-3 text-slate-600"><Link href="/admin/products"><ArrowLeft className="mr-1.5 size-4" />Back to products</Link></Button><h1 className="text-3xl font-bold tracking-tight">Add product</h1><p className="mt-2 text-slate-600">Add a product to your Dripble Store catalog.</p></header>
    <ProductForm />
  </section>;
}
