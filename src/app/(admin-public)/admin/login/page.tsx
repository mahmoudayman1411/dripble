import Link from "next/link";
import { redirect } from "next/navigation";
import Image from "next/image";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { getAdminSession } from "@/lib/admin-auth";
import dripbleLogo from "@/images/dripbleLogo.png";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  if (await getAdminSession()) redirect("/admin");

  return (
    <main data-admin-theme="light" className="admin-theme flex min-h-[calc(100vh-64px)] items-center justify-center bg-slate-50 px-4 py-12">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-900/5 sm:p-9">
        <Link href="/admin/login" className="mx-auto flex w-fit items-center gap-3" aria-label="Dripble Store Admin">
          <Image src={dripbleLogo} alt="Dripble Store" width={150} height={56} priority className="h-14 w-auto object-contain" />
          <span className="border-l border-slate-200 pl-3 text-sm font-semibold text-black">Admin</span>
        </Link>
        <div className="mt-8 text-center"><h1 className="text-2xl font-bold text-black ">Admin sign in</h1><p className="mt-2 text-sm text-slate-600">Sign in to manage the Dripble Store dashboard.</p></div>
        <AdminLoginForm />
      </section>
    </main>
  );
}
