import type { GuestCartItem } from "@/interfaces/ICart";
import type { IProduct } from "@/interfaces/IProduct";

export function cartItemKey(productId: string, size?: string): string {
  return `${productId}:${size ?? ""}`;
}

/** Size labels are stored trimmed and compared case-insensitively by product validation. */
export function normalizeSizeLabel(size: string): string {
  return size.trim().toLocaleLowerCase();
}

export function effectiveProductPrice(product: Pick<IProduct, "price" | "priceAfterDiscount">): number {
  const price = Number(product.price);
  if (!Number.isFinite(price) || price < 0) return 0;

  const offerPrice = Number(product.priceAfterDiscount);
  return Number.isFinite(offerPrice) && offerPrice > 0 && offerPrice < price
    ? offerPrice
    : price;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function productStock(product: IProduct, size?: string, storedStock?: number): number {
  if (Array.isArray(product.sizes)) {
    if (product.sizes.length === 0 || !size) return 0;
    const normalizedSize = normalizeSizeLabel(size);
    const quantity = product.sizes.find((option) => normalizeSizeLabel(option.size) === normalizedSize)?.quantity;
    return Number.isSafeInteger(quantity) && (quantity ?? -1) >= 0 ? quantity! : 0;
  }

  const stock = storedStock ?? product.quantity;
  return Number.isFinite(stock) && stock >= 0 ? Math.floor(stock) : 0;
}

export function normalizeGuestCart(value: unknown): GuestCartItem[] {
  if (!Array.isArray(value)) return [];

  const grouped = new Map<string, GuestCartItem>();
  for (const candidate of value) {
    if (!candidate || typeof candidate !== "object") continue;
    const item = candidate as Partial<GuestCartItem>;
    const product = item.product;
    if (!product || typeof product._id !== "string" || !product._id) continue;
    if (!Number.isSafeInteger(item.count) || (item.count ?? 0) <= 0) continue;

    const size = typeof item.size === "string" && item.size ? item.size : undefined;
    const stock = productStock(product, size, item.stock);
    const key = cartItemKey(product._id, size);
    const existing = grouped.get(key);
    const requested = (existing?.count ?? 0) + item.count!;
    const count = stock > 0 ? Math.min(requested, stock) : 1;

    grouped.set(key, {
      ...(existing ?? item as GuestCartItem),
      _id: product._id,
      product,
      size,
      stock,
      count,
    });
  }

  return Array.from(grouped.values());
}

export function effectiveCartLineTotal(item: GuestCartItem): number {
  if (productStock(item.product, item.size, item.stock) <= 0) return 0;
  return roundMoney(effectiveProductPrice(item.product) * item.count);
}
