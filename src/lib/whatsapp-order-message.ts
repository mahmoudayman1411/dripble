type WhatsAppOrderItem = { name: string; size: string; quantity: number };

export function createWhatsAppOrderMessage(orderNumber: string, items: WhatsAppOrderItem[], total: number) {
  return [
    `Dripble Store order ${orderNumber}`,
    "",
    "Items:",
    ...items.map((item) => `- ${item.name} | Size ${item.size} | Qty ${item.quantity}`),
    "",
    `Order total: ${total.toFixed(2)} EGP`,
  ].join("\n");
}
