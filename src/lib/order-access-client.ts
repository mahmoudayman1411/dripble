export const ORDER_ACCESS_STORAGE_KEY = "dripble-order-access";
export const ORDER_IDEMPOTENCY_STORAGE_KEY = "dripble-order-idempotency-key";
export const ORDER_RECOVERY_STORAGE_KEY = "dripble-order-recovery-key";

export type StoredOrderCredential = { orderNumber: string; accessToken: string };

/** Creates a browser-held, 256-bit capability used only to recover checkout retries. */
export function createOrderRecoveryKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function readOrderCredentials(): StoredOrderCredential[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ORDER_ACCESS_STORAGE_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((entry): entry is StoredOrderCredential =>
      Boolean(entry)
      && typeof entry === "object"
      && typeof entry.orderNumber === "string"
      && typeof entry.accessToken === "string",
    ).slice(-50);
  } catch {
    return [];
  }
}

export function saveOrderCredential(credential: StoredOrderCredential) {
  const current = readOrderCredentials().filter((entry) => entry.orderNumber !== credential.orderNumber);
  localStorage.setItem(ORDER_ACCESS_STORAGE_KEY, JSON.stringify([...current, credential].slice(-50)));
}

export function getOrderCredential(orderNumber: string) {
  return readOrderCredentials().find((entry) => entry.orderNumber === orderNumber) ?? null;
}
