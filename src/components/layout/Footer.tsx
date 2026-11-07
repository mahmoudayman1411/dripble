"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ExternalLink, Mail, MessageCircle } from "lucide-react";
import localLogo from "@/images/dripbleLogo.png";
import { PRODUCT_CATEGORIES } from "@/types/product";
import type { PublicStoreSettings } from "@/types/store-settings";

type SettingsResponse = { success?: boolean; data?: PublicStoreSettings; error?: string };

const primaryLinks = [
  { label: "Home", href: "/" },
  { label: "Shop all shirts", href: "/products" },
];

function safeExternalUrl(value: string, protocols: string[]) {
  try {
    const url = new URL(value.trim());
    if (!protocols.includes(url.protocol) || !url.hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function validEmail(value: string) {
  const email = value.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function validWhatsApp(value: string) {
  const number = value.replace(/\D/g, "");
  return /^201[0125]\d{8}$/.test(number) ? number : null;
}

export function Footer() {
  const [settings, setSettings] = useState<PublicStoreSettings | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/store-settings", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as SettingsResponse;
        if (!response.ok || !result.success || !result.data) throw new Error("Unable to load store contact details.");
        setSettings(result.data);
      })
      .catch(() => {
        // Brand and navigation remain available when settings cannot be fetched.
      });
    return () => controller.abort();
  }, []);

  const brandName = settings?.brand.name.trim() || "Dripble Store";
  const remoteLogo = settings?.brand.logoUrl ? safeExternalUrl(settings.brand.logoUrl, ["http:", "https:"]) : null;
  const logoSource = remoteLogo || localLogo;
  const whatsappNumber = settings ? validWhatsApp(settings.contact.whatsappNumber) : null;
  const email = settings ? validEmail(settings.contact.email) : null;
  const socials = settings ? ([
    { label: "Instagram", href: safeExternalUrl(settings.contact.social.instagram, ["https:"]) },
    { label: "Facebook", href: safeExternalUrl(settings.contact.social.facebook, ["https:"]) },
    { label: "TikTok", href: safeExternalUrl(settings.contact.social.tiktok, ["https:"]) },
  ].filter((item): item is { label: string; href: string } => Boolean(item.href))) : [];

  return (
    <footer className="border-t border-border bg-background text-foreground">
      <div className="mx-auto max-w-screen-xl px-4 py-12 sm:px-6 lg:px-8 lg:py-14">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.35fr_.8fr_1fr_1fr] lg:gap-12">
          <section aria-labelledby="footer-brand" className="space-y-4">
            <Link href="/" className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
              <Image src={logoSource} alt={`${brandName} logo`} width={58} height={58} unoptimized className="size-12 rounded-lg object-contain" />
              <span id="footer-brand" className="text-xl font-bold tracking-tight">{brandName}</span>
            </Link>
            <p className="text-sm font-medium text-violet-700 dark:text-violet-300">Where dribble meets drip</p>
            <p className="max-w-sm text-sm leading-6 text-muted-foreground">Football shirts for matchdays, collections, and everyday streetwear. Find a piece that brings the game into your style.</p>
          </section>

          <nav aria-label="Footer navigation">
            <h2 className="text-sm font-semibold uppercase tracking-wider">Explore</h2>
            <ul className="mt-4 space-y-3">
              {primaryLinks.map((link) => <li key={link.href}><Link href={link.href} className="text-sm text-muted-foreground transition-colors hover:text-foreground">{link.label}</Link></li>)}
            </ul>
          </nav>

          <nav aria-label="Product categories">
            <h2 className="text-sm font-semibold uppercase tracking-wider">Categories</h2>
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-1">
              {PRODUCT_CATEGORIES.map((category) => <li key={category}><Link href={`/products?category=${encodeURIComponent(category)}`} className="text-sm text-muted-foreground transition-colors hover:text-foreground">{category}</Link></li>)}
            </ul>
          </nav>

          <section aria-labelledby="footer-contact">
            <h2 id="footer-contact" className="text-sm font-semibold uppercase tracking-wider">Contact</h2>
            {whatsappNumber || email ? <ul className="mt-4 space-y-3">
              {whatsappNumber ? <li><a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"><MessageCircle className="size-4" aria-hidden="true" />WhatsApp us</a></li> : null}
              {email ? <li><a href={`mailto:${email}`} className="inline-flex items-center gap-2 break-all text-sm text-muted-foreground transition-colors hover:text-foreground"><Mail className="size-4 shrink-0" aria-hidden="true" />{email}</a></li> : null}
            </ul> : <p className="mt-4 text-sm text-muted-foreground">Contact details unavailable.</p>}
            {socials.length ? (
  <ul className="mt-5 space-y-3">
    {socials.map(({ label, href }) => (
      <li key={label}>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ExternalLink className="size-4" aria-hidden="true" />
          {label}
        </a>
      </li>
    ))}
  </ul>
) : null}
          </section>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-border pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {brandName}. All rights reserved.</p>
          <p>Made for the love of the game.</p>
        </div>
      </div>
    </footer>
  );
}
