import { getGovernorate } from "@/lib/shipping";

export interface ValidatedOrderCustomer {
  fullName: string;
  phone: string;
  governorate: string;
  governorateLabel: string;
  address: string;
}

export type OrderCustomerValidation =
  | { valid: true; customer: ValidatedOrderCustomer; fieldErrors: Record<string, never> }
  | { valid: false; fieldErrors: Partial<Record<"fullName" | "phone" | "governorate" | "address", string>> };

export function normalizeEgyptianPhone(value: string): string | null {
  const easternArabic = "٠١٢٣٤٥٦٧٨٩";
  const persian = "۰۱۲۳۴۵۶۷۸۹";
  const westernDigits = value
    .replace(/[٠-٩]/g, (digit) => String(easternArabic.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String(persian.indexOf(digit)));
  const compact = westernDigits.replace(/[\s().-]/g, "");

  if (/^01[0125]\d{8}$/.test(compact)) return compact;
  const international = compact.match(/^(?:\+?20|0020)(1[0125]\d{8})$/);
  return international ? `0${international[1]}` : null;
}

export function isValidFullName(value: string): boolean {
  const parts = value.trim().split(/\s+/);
  const validPart = /^[\p{L}\p{M}]+(?:[.'’\-][\p{L}\p{M}]+)*$/u;
  return parts.length >= 2 && parts.every((part) => validPart.test(part));
}

export function validateOrderCustomer(input: unknown): OrderCustomerValidation {
  if (!input || typeof input !== "object") {
    return { valid: false, fieldErrors: { fullName: "Customer information is required." } };
  }

  const value = input as Record<string, unknown>;
  const fieldErrors: Partial<Record<"fullName" | "phone" | "governorate" | "address", string>> = {};
  if (Object.keys(value).some((key) => !["fullName", "phone", "governorate", "address"].includes(key))) {
    return { valid: false, fieldErrors: { fullName: "Customer information is invalid." } };
  }
  const fullName = typeof value.fullName === "string" ? value.fullName.trim().replace(/\s+/g, " ") : "";
  const normalizedPhone = typeof value.phone === "string" ? normalizeEgyptianPhone(value.phone) : null;
  const governorateCode = typeof value.governorate === "string" ? value.governorate : "";
  const governorate = getGovernorate(governorateCode);
  const address = typeof value.address === "string" ? value.address.trim() : "";

  if (!isValidFullName(fullName)) fieldErrors.fullName = "Enter at least two valid name parts.";
  if (typeof value.fullName === "string" && value.fullName.length > 100) fieldErrors.fullName = "Name must be 100 characters or fewer.";
  if (typeof value.phone === "string" && value.phone.length > 32) fieldErrors.phone = "Phone number is too long.";
  if (!normalizedPhone) fieldErrors.phone = "Enter a valid Egyptian mobile number.";
  if (!governorate) fieldErrors.governorate = "Select a valid governorate.";
  if (address.length < 8) fieldErrors.address = "Enter your full address (at least 8 characters).";
  if (address.length > 500) fieldErrors.address = "Address must be 500 characters or fewer.";

  if (Object.keys(fieldErrors).length > 0 || !governorate || !normalizedPhone) {
    return { valid: false, fieldErrors };
  }

  return {
    valid: true,
    customer: {
      fullName,
      phone: normalizedPhone,
      governorate: governorate.code,
      governorateLabel: governorate.label,
      address,
    },
    fieldErrors: {},
  };
}
