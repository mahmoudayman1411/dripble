"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import localLogo from "@/images/dripbleLogo.png";
import { toast } from "sonner";
import { Check, LoaderCircle, Save, Store, Truck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EGYPT_GOVERNORATES, type GovernorateCode } from "@/lib/shipping";
import type { AdminStoreSettings } from "@/types/store-settings";

type SettingsResponse = { success?: boolean; data?: AdminStoreSettings; error?: string };
type SettingsPatch = {
  brand?: { name?: string; logoUrl?: string | null };
  contact?: {
    whatsappNumber?: string;
    email?: string;
    social?: Partial<AdminStoreSettings["contact"]["social"]>;
  };
  shipping?: {
    standardFee?: number;
    specialFee?: number;
    specialGovernorates?: GovernorateCode[];
  };
  checkoutEnabled?: boolean;
};
type SettingPath =
  | "brand.name" | "brand.logoUrl"
  | "contact.whatsappNumber" | "contact.email"
  | "contact.social.instagram" | "contact.social.facebook" | "contact.social.tiktok"
  | "shipping.standardFee" | "shipping.specialFee" | "shipping.specialGovernorates"
  | "checkoutEnabled";

function Section({ title, description, icon: Icon, children }: { title: string; description: string; icon: typeof Store; children: ReactNode }) {
  return <section className="rounded-xl border border-slate-200 bg-white shadow-sm"><header className="flex items-start gap-3 border-b border-slate-100 p-5 sm:p-6"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-violet-50 text-violet-700"><Icon className="size-5" /></span><div><h2 className="font-semibold text-slate-900">{title}</h2><p className="mt-1 text-sm text-slate-500">{description}</p></div></header><div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">{children}</div></section>;
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return <div className="space-y-1.5"><label htmlFor={id} className="text-sm font-medium text-slate-700">{label}</label>{children}{error ? <p className="text-xs text-rose-600" role="alert">{error}</p> : null}</div>;
}

function LoadingSettings() {
  return <div className="space-y-5" role="status" aria-label="Loading settings">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-48 rounded-xl" />)}</div>;
}

function isValidHttpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isValidImageUrl(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isValidEgyptianWhatsApp(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, "");
  const digits = compact.replace(/^\+/, "").replace(/^00/, "");
  return /^01[0125]\d{8}$/.test(digits) || /^201[0125]\d{8}$/.test(digits);
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<AdminStoreSettings | null>(null);
  const [dirty, setDirty] = useState<Set<SettingPath>>(() => new Set());
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/settings", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as SettingsResponse;
        if (!response.ok || !result.success || !result.data) throw new Error(result.error ?? "Unable to load settings.");
        setSettings(result.data);
        setDirty(new Set());
        setFieldErrors({});
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadingError(error instanceof Error ? error.message : "Unable to load settings.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);

  function retryLoad() {
    setLoading(true);
    setLoadingError("");
    setRetry((value) => value + 1);
  }

  function setField(path: SettingPath, value: unknown) {
    setSettings((current) => {
      if (!current) return current;
      if (path === "brand.name") return { ...current, brand: { ...current.brand, name: value as string } };
      if (path === "brand.logoUrl") return { ...current, brand: { ...current.brand, logoUrl: value as string | null } };
      if (path === "contact.whatsappNumber") return { ...current, contact: { ...current.contact, whatsappNumber: value as string } };
      if (path === "contact.email") return { ...current, contact: { ...current.contact, email: value as string } };
      if (path.startsWith("contact.social.")) {
        const platform = path.split(".")[2] as keyof AdminStoreSettings["contact"]["social"];
        return { ...current, contact: { ...current.contact, social: { ...current.contact.social, [platform]: value as string } } };
      }
      if (path === "shipping.standardFee") return { ...current, shipping: { ...current.shipping, standardFee: Number(value) } };
      if (path === "shipping.specialFee") return { ...current, shipping: { ...current.shipping, specialFee: Number(value) } };
      if (path === "shipping.specialGovernorates") return { ...current, shipping: { ...current.shipping, specialGovernorates: value as GovernorateCode[] } };
      return { ...current, checkoutEnabled: value as boolean };
    });
    setDirty((current) => new Set(current).add(path));
    setFieldErrors((current) => ({ ...current, [path]: "" }));
    setSaved(false);
  }

  function validate() {
    if (!settings) return false;
    const next: Record<string, string> = {};
    if (!settings.brand.name.trim() || settings.brand.name.trim().length > 120) next["brand.name"] = "Enter a store name up to 120 characters.";
    if (settings.brand.logoUrl?.trim() && !isValidImageUrl(settings.brand.logoUrl.trim())) next["brand.logoUrl"] = "Enter a valid HTTP or HTTPS image URL, or leave empty to use the local logo.";
    if (!isValidEgyptianWhatsApp(settings.contact.whatsappNumber)) next["contact.whatsappNumber"] = "Enter a valid Egyptian WhatsApp mobile number.";
    if (settings.contact.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.contact.email.trim())) next["contact.email"] = "Enter a valid email address or leave empty.";
    for (const [platform, url] of Object.entries(settings.contact.social)) {
      if (url.trim() && !isValidHttpsUrl(url.trim())) next[`contact.social.${platform}`] = "Enter a valid HTTPS link or leave empty.";
    }
    for (const [key, fee] of [["standardFee", settings.shipping.standardFee], ["specialFee", settings.shipping.specialFee]] as const) {
      if (!Number.isFinite(fee) || fee < 0 || fee > 100000) next[`shipping.${key}`] = "Enter an amount from 0 to 100,000 EGP.";
    }
    if (new Set(settings.shipping.specialGovernorates).size !== settings.shipping.specialGovernorates.length || settings.shipping.specialGovernorates.some((code) => !EGYPT_GOVERNORATES.some((item) => item.code === code))) {
      next["shipping.specialGovernorates"] = "Choose valid governorates without duplicates.";
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  function buildPatch(): SettingsPatch {
    const patch: SettingsPatch = {};
    for (const path of dirty) {
      if (!settings) continue;
      switch (path) {
        case "brand.name": patch.brand = { ...patch.brand, name: settings.brand.name.trim() }; break;
        case "brand.logoUrl": patch.brand = { ...patch.brand, logoUrl: settings.brand.logoUrl?.trim() || null }; break;
        case "contact.whatsappNumber": patch.contact = { ...patch.contact, whatsappNumber: settings.contact.whatsappNumber }; break;
        case "contact.email": patch.contact = { ...patch.contact, email: settings.contact.email.trim() }; break;
        case "contact.social.instagram":
        case "contact.social.facebook":
        case "contact.social.tiktok": {
          const platform = path.split(".")[2] as keyof AdminStoreSettings["contact"]["social"];
          patch.contact = { ...patch.contact, social: { ...patch.contact?.social, [platform]: settings.contact.social[platform].trim() } };
          break;
        }
        case "shipping.standardFee": patch.shipping = { ...patch.shipping, standardFee: settings.shipping.standardFee }; break;
        case "shipping.specialFee": patch.shipping = { ...patch.shipping, specialFee: settings.shipping.specialFee }; break;
        case "shipping.specialGovernorates": patch.shipping = { ...patch.shipping, specialGovernorates: settings.shipping.specialGovernorates }; break;
        case "checkoutEnabled": patch.checkoutEnabled = settings.checkoutEnabled; break;
      }
    }
    return patch;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate() || saving || dirty.size === 0) return;
    setSaving(true);
    setSaved(false);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPatch()),
      });
      const result = await response.json() as SettingsResponse;
      if (!response.ok || !result.success || !result.data) throw new Error(result.error ?? "Unable to save settings.");
      setSettings(result.data);
      setDirty(new Set());
      setSaved(true);
      toast.success("Store settings saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save settings.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="mx-auto max-w-5xl space-y-6">
    <header><h1 className="text-3xl font-bold tracking-tight">Store Settings</h1><p className="mt-2 text-slate-600">Manage your store information, contact details, delivery fees, and checkout availability.</p></header>
    {loading ? <LoadingSettings /> : loadingError ? <div className="flex min-h-64 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 text-center"><h2 className="font-semibold">Settings could not be loaded</h2><p className="mt-2 text-sm text-slate-600">{loadingError}</p><Button className="mt-4 bg-violet-700 hover:bg-violet-800" onClick={retryLoad}>Try again</Button></div> : settings ? <form onSubmit={save} className="space-y-5">
      <Section title="Store Information" description="The name and logo associated with your storefront." icon={Store}>
        <Field id="store-name" label="Store name" error={fieldErrors["brand.name"]}><Input id="store-name" maxLength={120} value={settings.brand.name} onChange={(event) => setField("brand.name", event.target.value)} /></Field>
        <Field id="store-logo" label="Logo URL" error={fieldErrors["brand.logoUrl"]}><Input id="store-logo" type="url" value={settings.brand.logoUrl ?? ""} onChange={(event) => setField("brand.logoUrl", event.target.value)} placeholder="Leave empty to use the Dripble logo" /></Field>
        <div className="flex items-center gap-4 rounded-lg bg-slate-50 p-3 sm:col-span-2"><Image src={settings.brand.logoUrl?.trim() || localLogo} alt="Store logo preview" width={72} height={72} unoptimized className="size-16 rounded-lg bg-white object-contain p-1" /><div><p className="text-sm font-medium text-slate-800">Logo preview</p><p className="mt-1 text-xs text-slate-500">{settings.brand.logoUrl?.trim() ? "Using the configured logo URL." : "Using the existing local Dripble logo."}</p></div></div>
      </Section>

      <Section title="Contact Information" description="Customer-facing ways to contact the store." icon={UserRound}>
        <Field id="whatsapp" label="WhatsApp number" error={fieldErrors["contact.whatsappNumber"]}><Input id="whatsapp" type="tel" value={settings.contact.whatsappNumber} onChange={(event) => setField("contact.whatsappNumber", event.target.value)} placeholder="01275461223" /></Field>
        <Field id="contact-email" label="Email address" error={fieldErrors["contact.email"]}><Input id="contact-email" type="email" value={settings.contact.email} onChange={(event) => setField("contact.email", event.target.value)} placeholder="store@example.com" /></Field>
        {(["instagram", "facebook", "tiktok"] as const).map((platform) => <Field key={platform} id={`social-${platform}`} label={platform[0].toUpperCase() + platform.slice(1)} error={fieldErrors[`contact.social.${platform}`]}><Input id={`social-${platform}`} type="url" value={settings.contact.social[platform]} onChange={(event) => setField(`contact.social.${platform}`, event.target.value)} placeholder={`https://${platform}.com/…`} /></Field>)}
      </Section>

      <Section title="Shipping" description="Configure standard and special delivery fees for Egypt." icon={Truck}>
        <Field id="standard-fee" label="Standard fee (EGP)" error={fieldErrors["shipping.standardFee"]}><Input id="standard-fee" type="number" min="0" max="100000" step="0.01" value={settings.shipping.standardFee} onChange={(event) => setField("shipping.standardFee", event.target.value)} /></Field>
        <Field id="special-fee" label="Special fee (EGP)" error={fieldErrors["shipping.specialFee"]}><Input id="special-fee" type="number" min="0" max="100000" step="0.01" value={settings.shipping.specialFee} onChange={(event) => setField("shipping.specialFee", event.target.value)} /></Field>
        <div className="space-y-2 sm:col-span-2"><p className="text-sm font-medium text-slate-700">Special-shipping governorates</p><div className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-3">{EGYPT_GOVERNORATES.map((governorate) => <label key={governorate.code} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"><input type="checkbox" checked={settings.shipping.specialGovernorates.includes(governorate.code)} onChange={(event) => { const selected = new Set(settings.shipping.specialGovernorates); if (event.target.checked) selected.add(governorate.code); else selected.delete(governorate.code); setField("shipping.specialGovernorates", Array.from(selected)); }} className="size-4 accent-violet-700" />{governorate.label}</label>)}</div>{fieldErrors["shipping.specialGovernorates"] ? <p className="text-xs text-rose-600" role="alert">{fieldErrors["shipping.specialGovernorates"]}</p> : null}</div>
      </Section>

      <Section title="Store Availability" description="Control whether customers can submit new orders." icon={Check}>
        <div className="sm:col-span-2"><label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4"><input type="checkbox" checked={settings.checkoutEnabled} onChange={(event) => { if (!event.target.checked && !window.confirm("Customers will not be able to place new orders while checkout is disabled. Continue?")) return; setField("checkoutEnabled", event.target.checked); }} className="mt-1 size-4 accent-violet-700" /><span><span className="block text-sm font-medium text-slate-800">Checkout enabled</span><span className="mt-1 block text-sm text-slate-500">{settings.checkoutEnabled ? "Customers can place orders." : "Checkout is currently disabled."}</span></span></label></div>
      </Section>

      <div className="sticky bottom-3 flex flex-col-reverse items-stretch justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:px-4"><div aria-live="polite" className="text-sm">{saved ? <span className="inline-flex items-center gap-1.5 text-emerald-700"><Check className="size-4" />Settings saved</span> : dirty.size > 0 ? <span className="text-slate-500">Unsaved changes</span> : <span className="text-slate-500">Last updated {new Date(settings.updatedAt).toLocaleString()}</span>}</div><Button type="submit" disabled={saving || dirty.size === 0} className="bg-violet-700 hover:bg-violet-800">{saving ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}{saving ? "Saving…" : "Save settings"}</Button></div>
    </form> : null}
  </section>;
}
