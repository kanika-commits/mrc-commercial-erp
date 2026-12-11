export type GoodsReceiptStatus =
  | "fully_received"
  | "partially_received"
  | "receipt_in_progress"
  | "not_received";

function quantity(value: unknown) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function classifyGoodsReceiptStatus(items: Array<Record<string, unknown>>, draftCount = 0): GoodsReceiptStatus {
  if (!items.length) return draftCount > 0 ? "receipt_in_progress" : "not_received";
  if (items.every((item) => quantity(item.remaining_quantity) <= 0 || quantity(item.finalized_received_quantity ?? item.received_to_date) >= quantity(item.quantity))) {
    return "fully_received";
  }
  if (items.some((item) => ["finalized_received_quantity", "received_to_date", "finalized_accepted_quantity", "accepted_to_date", "finalized_rejected_quantity", "rejected_to_date", "finalized_hold_quantity", "hold_to_date"].some((key) => quantity(item[key]) > 0))) {
    return "partially_received";
  }
  return draftCount > 0 ? "receipt_in_progress" : "not_received";
}
