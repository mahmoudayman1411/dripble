import "server-only";

import type { Collection, Document } from "mongodb";
import { getMongoClient } from "@/lib/mongodb";
import { DEFAULT_SPECIAL_SHIPPING_GOVERNORATES, EGYPT_GOVERNORATES, STANDARD_SHIPPING_FEE, SPECIAL_SHIPPING_FEE, type GovernorateCode } from "@/lib/shipping";
import type { AdminStoreSettings, PublicStoreSettings, StoreSettings, StoreSettingsDocument } from "@/types/store-settings";

const STORE_SETTINGS_ID = "store" as const;
const GOVERNORATE_CODES = new Set<string>(EGYPT_GOVERNORATES.map(({ code }) => code));

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  brand: { name: "Dripble Store", logoUrl: null },
  contact: {
    whatsappNumber: "201275461223",
    email: "",
    social: { instagram: "", facebook: "", tiktok: "" },
  },
  shipping: {
    standardFee: STANDARD_SHIPPING_FEE,
    specialFee: SPECIAL_SHIPPING_FEE,
    specialGovernorates: [...DEFAULT_SPECIAL_SHIPPING_GOVERNORATES],
  },
  checkoutEnabled: true,
};

const globalSettings = globalThis as typeof globalThis & {
  _storeSettingsCollectionPromise?: Promise<Collection<StoreSettingsDocument>>;
};

function collection(): Promise<Collection<StoreSettingsDocument>> {
  if (!globalSettings._storeSettingsCollectionPromise) {
    const databaseName = process.env.MONGODB_DB;
    if (!databaseName) throw new Error("Settings database is not configured.");
    globalSettings._storeSettingsCollectionPromise = getMongoClient().then((client) =>
      client.db(databaseName).collection<StoreSettingsDocument & Document>("store_settings"),
    );
  }
  return globalSettings._storeSettingsCollectionPromise;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOr(value: unknown, fallback: string) {
  return typeof value === "string" ? value : fallback;
}

function safeUrlOr(value: unknown, fallback: string | null, protocols: string[]) {
  if (value === null && fallback === null) return null;
  if (typeof value !== "string" || !value.trim()) return fallback;
  try {
    const url = new URL(value.trim());
    if (!protocols.includes(url.protocol) || !url.hostname || url.username || url.password) return fallback;
    return url.toString();
  } catch {
    return fallback;
  }
}

function safeNumberOr(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function normalizeSettings(document: Partial<StoreSettingsDocument> | null): StoreSettings {
  const brandValue = document?.brand;
  const contactValue = document?.contact;
  const shippingValue = document?.shipping;
  const brand: Record<string, unknown> = isRecord(brandValue) ? brandValue : {};
  const contact: Record<string, unknown> = isRecord(contactValue) ? contactValue : {};
  const shipping: Record<string, unknown> = isRecord(shippingValue) ? shippingValue : {};
  const socialValue = contact.social;
  const social: Record<string, unknown> = isRecord(socialValue) ? socialValue : {};
  const storedGovernorates = shipping.specialGovernorates;
  const governorates: GovernorateCode[] = Array.isArray(storedGovernorates)
    ? [...new Set(storedGovernorates.filter((code): code is GovernorateCode => typeof code === "string" && GOVERNORATE_CODES.has(code)))]
    : DEFAULT_STORE_SETTINGS.shipping.specialGovernorates;
  const storedNumber = textOr(contact.whatsappNumber, DEFAULT_STORE_SETTINGS.contact.whatsappNumber);

  return {
    brand: {
      name: textOr(brand.name, DEFAULT_STORE_SETTINGS.brand.name),
      logoUrl: safeUrlOr(brand.logoUrl, DEFAULT_STORE_SETTINGS.brand.logoUrl, ["http:", "https:"]),
    },
    contact: {
      whatsappNumber: /^201[0125]\d{8}$/.test(storedNumber) ? storedNumber : DEFAULT_STORE_SETTINGS.contact.whatsappNumber,
      email: textOr(contact.email, DEFAULT_STORE_SETTINGS.contact.email),
      social: {
        instagram: safeUrlOr(social.instagram, DEFAULT_STORE_SETTINGS.contact.social.instagram, ["https:"]) ?? "",
        facebook: safeUrlOr(social.facebook, DEFAULT_STORE_SETTINGS.contact.social.facebook, ["https:"]) ?? "",
        tiktok: safeUrlOr(social.tiktok ?? social.twitter, DEFAULT_STORE_SETTINGS.contact.social.tiktok, ["https:"]) ?? "",
      },
    },
    shipping: {
      standardFee: safeNumberOr(shipping.standardFee, DEFAULT_STORE_SETTINGS.shipping.standardFee),
      specialFee: safeNumberOr(shipping.specialFee, DEFAULT_STORE_SETTINGS.shipping.specialFee),
      specialGovernorates: governorates,
    },
    checkoutEnabled: typeof document?.checkoutEnabled === "boolean" ? document.checkoutEnabled : DEFAULT_STORE_SETTINGS.checkoutEnabled,
  };
}

/** Atomically inserts defaults only when the singleton document is absent. */
export async function getStoreSettingsDocument() {
  const settings = await collection();
  await settings.updateOne(
    { _id: STORE_SETTINGS_ID },
    { $setOnInsert: { ...DEFAULT_STORE_SETTINGS, _id: STORE_SETTINGS_ID, updatedAt: new Date() } },
    { upsert: true },
  );
  return settings.findOne({ _id: STORE_SETTINGS_ID });
}

export async function getStoreSettings(): Promise<StoreSettings> {
  const document = await getStoreSettingsDocument();
  return normalizeSettings(document);
}

export async function getPublicStoreSettings(): Promise<PublicStoreSettings> {
  const { brand, contact, shipping, checkoutEnabled } = await getStoreSettings();
  return { brand, contact, shipping, checkoutEnabled };
}

export async function getAdminStoreSettings(): Promise<AdminStoreSettings> {
  const document = await getStoreSettingsDocument();
  const settings = normalizeSettings(document);
  const updatedAt = document?.updatedAt instanceof Date && !Number.isNaN(document.updatedAt.getTime())
    ? document.updatedAt.toISOString()
    : new Date(0).toISOString();
  return { ...settings, updatedAt };
}

export type SettingsPatchValidation =
  | { valid: true; fields: Record<string, unknown> }
  | { valid: false; error: string };

function hasOnlyKeys(value: Record<string, unknown>, supported: string[]) {
  return Object.keys(value).every((key) => supported.includes(key));
}

function validHttpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validateWhatsApp(value: unknown) {
  if (typeof value !== "string") return null;
  const compact = value.trim().replace(/[\s().-]/g, "");
  let digits = compact.replace(/^\+/, "").replace(/^00/, "");
  if (/^01[0125]\d{8}$/.test(digits)) digits = `2${digits}`;
  return /^201[0125]\d{8}$/.test(digits) ? digits : null;
}

export function validateStoreSettingsPatch(input: unknown): SettingsPatchValidation {
  if (!isRecord(input)) return { valid: false, error: "Settings data must be an object." };
  const supported = ["brand", "contact", "shipping", "checkoutEnabled"];
  if (!hasOnlyKeys(input, supported)) return { valid: false, error: "Settings contain unsupported fields." };
  if (Object.keys(input).length === 0) return { valid: false, error: "Provide at least one setting to update." };

  const fields: Record<string, unknown> = {};
  if (Object.hasOwn(input, "checkoutEnabled")) {
    if (typeof input.checkoutEnabled !== "boolean") return { valid: false, error: "checkoutEnabled must be a boolean." };
    fields.checkoutEnabled = input.checkoutEnabled;
  }

  if (Object.hasOwn(input, "brand")) {
    if (!isRecord(input.brand) || Object.keys(input.brand).length === 0 || !hasOnlyKeys(input.brand, ["name", "logoUrl"])) {
      return { valid: false, error: "Brand settings contain invalid fields." };
    }
    if (Object.hasOwn(input.brand, "name")) {
      if (typeof input.brand.name !== "string" || !input.brand.name.trim() || input.brand.name.trim().length > 120) return { valid: false, error: "Brand name must be between 1 and 120 characters." };
      fields["brand.name"] = input.brand.name.trim();
    }
    if (Object.hasOwn(input.brand, "logoUrl")) {
      const value = input.brand.logoUrl;
      if (value !== null && (typeof value !== "string" || value.trim().length > 2048 || !safeUrlOr(value, null, ["http:", "https:"]))) {
        return { valid: false, error: "logoUrl must be null or a valid HTTP/HTTPS URL." };
      }
      fields["brand.logoUrl"] = typeof value === "string" && value.trim() ? new URL(value.trim()).toString() : null;
    }
  }

  if (Object.hasOwn(input, "contact")) {
    if (!isRecord(input.contact) || Object.keys(input.contact).length === 0 || !hasOnlyKeys(input.contact, ["whatsappNumber", "email", "social"])) {
      return { valid: false, error: "Contact settings contain invalid fields." };
    }
    if (Object.hasOwn(input.contact, "whatsappNumber")) {
      const number = validateWhatsApp(input.contact.whatsappNumber);
      if (!number) return { valid: false, error: "Enter a valid Egyptian WhatsApp number." };
      fields["contact.whatsappNumber"] = number;
    }
    if (Object.hasOwn(input.contact, "email")) {
      const email = input.contact.email;
      if (typeof email !== "string" || email.length > 254 || (email.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
        return { valid: false, error: "Email must be empty or a valid email address." };
      }
      fields["contact.email"] = email.trim().toLowerCase();
    }
    if (Object.hasOwn(input.contact, "social")) {
      if (!isRecord(input.contact.social) || Object.keys(input.contact.social).length === 0 || !hasOnlyKeys(input.contact.social, ["instagram", "facebook", "tiktok", "twitter"])) {
        return { valid: false, error: "Social links contain invalid fields." };
      }
      for (const platform of ["instagram", "facebook", "tiktok", "twitter"] as const) {
        if (!Object.hasOwn(input.contact.social, platform)) continue;
        const value = input.contact.social[platform];
        if (typeof value !== "string" || value.length > 2048 || (value.trim() !== "" && !validHttpsUrl(value.trim()))) {
          return { valid: false, error: `${platform} must be empty or a valid HTTPS URL.` };
        }
        const storedPlatform = platform === "twitter" ? "tiktok" : platform;
        fields[`contact.social.${storedPlatform}`] = value.trim() ? new URL(value.trim()).toString() : "";
      }
    }
  }

  if (Object.hasOwn(input, "shipping")) {
    if (!isRecord(input.shipping) || Object.keys(input.shipping).length === 0 || !hasOnlyKeys(input.shipping, ["standardFee", "specialFee", "specialGovernorates"])) {
      return { valid: false, error: "Shipping settings contain invalid fields." };
    }
    for (const feeKey of ["standardFee", "specialFee"] as const) {
      if (!Object.hasOwn(input.shipping, feeKey)) continue;
      const fee = input.shipping[feeKey];
      if (typeof fee !== "number" || !Number.isFinite(fee) || fee < 0 || fee > 100000) {
        return { valid: false, error: `${feeKey} must be a number from 0 to 100000 EGP.` };
      }
      fields[`shipping.${feeKey}`] = Math.round(fee * 100) / 100;
    }
    if (Object.hasOwn(input.shipping, "specialGovernorates")) {
      const governorates = input.shipping.specialGovernorates;
      if (!Array.isArray(governorates) || governorates.some((code) => typeof code !== "string" || !GOVERNORATE_CODES.has(code)) || new Set(governorates).size !== governorates.length) {
        return { valid: false, error: "specialGovernorates must contain unique valid governorate codes." };
      }
      fields["shipping.specialGovernorates"] = governorates;
    }
  }

  return { valid: true, fields };
}

export async function updateStoreSettings(fields: Record<string, unknown>): Promise<AdminStoreSettings> {
  // Ensure the singleton exists first so defaults cannot collide with nested $set paths.
  await getStoreSettingsDocument();
  const settings = await collection();
  await settings.updateOne(
    { _id: STORE_SETTINGS_ID },
    { $set: { ...fields, updatedAt: new Date() } },
  );
  return getAdminStoreSettings();
}
