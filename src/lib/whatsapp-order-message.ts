type WhatsAppOrderItem = { name: string; size: string; quantity: number; unitPrice: number };
type WhatsAppOrderCustomer = { fullName: string; phone: string; governorateLabel: string; address: string };

export function createWhatsAppOrderMessage(
  orderNumber: string,
  customer: WhatsAppOrderCustomer,
  items: WhatsAppOrderItem[],
  productsSubtotal: number,
  shippingFee: number,
  total: number,
) {
  return [
    `Dripble Store order ${orderNumber}`,
    `Name: ${customer.fullName}`,
    `Phone: ${customer.phone}`,
    `Governorate: ${customer.governorateLabel}`,
    `Address: ${customer.address}`,
    "",
    "Items:",
    ...items.map((item) => `- ${item.name} | Size ${item.size} | Qty ${item.quantity} | ${item.unitPrice.toFixed(2)} EGP each`),
    "",
    `Products subtotal: ${productsSubtotal.toFixed(2)} EGP`,
    `Shipping: ${shippingFee.toFixed(2)} EGP`,
    `Final total: ${total.toFixed(2)} EGP`,
  ].join("\n");
}
