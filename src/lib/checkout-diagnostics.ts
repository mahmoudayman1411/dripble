import { randomUUID } from "node:crypto";
import type { CartValidationIssue } from "@/lib/cart-validation";

export type CheckoutDiagnosticCode =
  | "INVALID_REQUEST"
  | "INVALID_PRODUCT_ID"
  | "PRODUCT_NOT_FOUND"
  | "PRODUCT_UNAVAILABLE"
  | "INVALID_SIZE"
  | "INSUFFICIENT_STOCK"
  | "PRICE_OR_OFFER_CHANGED"
  | "INVALID_PURCHASE_COST"
  | "INVENTORY_RESERVATION_FAILED"
  | "RATE_LIMITED"
  | "CLIENT_IDENTITY_CONFIGURATION_MISSING"
  | "CLIENT_IDENTITY_UNAVAILABLE"
  | "RATE_LIMIT_STORE_UNAVAILABLE"
  | "TRANSACTION_UNAVAILABLE"
  | "IDEMPOTENCY_CONFLICT"
  | "CHECKOUT_CONFIGURATION_UNAVAILABLE"
  | "CHECKOUT_DISABLED"
  | "ORDER_ACCESS_KEYRING_MISSING"
  | "ORDER_ACCESS_ACTIVE_KEY_ID_MISSING"
  | "ORDER_ACCESS_KEYRING_INVALID"
  | "ORDER_ACCESS_ACTIVE_KEY_INVALID"
  | "ORDER_ACCESS_HISTORICAL_KEY_MISSING"
  | "ORDER_ACCESS_CREDENTIAL_INVALID"
  | "UNKNOWN_CHECKOUT_ERROR";

const cartIssueCodes: Record<string, CheckoutDiagnosticCode> = {
  invalid_product_id: "INVALID_PRODUCT_ID",
  product_not_found: "PRODUCT_NOT_FOUND",
  product_inactive: "PRODUCT_UNAVAILABLE",
  size_inventory_missing: "INVALID_SIZE",
  size_not_found: "INVALID_SIZE",
  invalid_size: "INVALID_SIZE",
  invalid_size_inventory: "INVALID_SIZE",
  insufficient_size_stock: "INSUFFICIENT_STOCK",
  invalid_product_price: "PRICE_OR_OFFER_CHANGED",
  invalid_product_offer: "PRICE_OR_OFFER_CHANGED",
  purchase_cost_unconfigured: "INVALID_PURCHASE_COST",
  invalid_line_total: "PRICE_OR_OFFER_CHANGED",
  product_service_unconfigured: "CHECKOUT_CONFIGURATION_UNAVAILABLE",
};

export function checkoutIdentityFailureCode(): CheckoutDiagnosticCode {
  const configured = process.env.VERCEL === "1"
    ? "x-real-ip"
    : process.env.CHECKOUT_TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (!configured || !/^[a-z0-9-]+$/.test(configured)) return "CLIENT_IDENTITY_CONFIGURATION_MISSING";
  return "CLIENT_IDENTITY_UNAVAILABLE";
}

export function createCheckoutRequestId(): string {
  return randomUUID();
}

export function checkoutCartIssueCodes(issues: CartValidationIssue[]): CheckoutDiagnosticCode[] {
  return [...new Set(issues.map((item) => cartIssueCodes[item.reason] ?? "INVALID_REQUEST"))];
}

export function checkoutFailureResponse(
  requestId: string,
  code: CheckoutDiagnosticCode,
  status: number,
  error: string,
  options: { headers?: HeadersInit; fieldErrors?: Record<string, string>; reasonCodes?: CheckoutDiagnosticCode[] } = {},
): Response {
  // Deliberately log only opaque correlation metadata and fixed diagnostic codes.
  console.warn("Checkout request failed", { requestId, reasonCode: code, reasonCodes: options.reasonCodes ?? [code], status });
  const headers = new Headers(options.headers);
  headers.set("Cache-Control", "no-store");
  return Response.json({
    success: false,
    code,
    error,
    requestId,
    ...(options.fieldErrors ? { fieldErrors: options.fieldErrors } : {}),
  }, { status, headers });
}
