export type GoodsReceiptStatus =
  | "fully_received"
  | "partially_received"
  | "receipt_in_progress"
  | "not_received";

function number(value: unknown) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Classifies finalized receipt quantities; drafts never count as received. */
export function classifyGoodsReceiptStatus(
  items: Array<Record<string, unknown>>,
  draftCount = 0,
): GoodsReceiptStatus {
  if (!items.length) return draftCount > 0 ? "receipt_in_progress" : "not_received";

  const fullyReceived = items.every((item) => {
    const ordered = number(item.quantity);
    const remaining = number(item.remaining_quantity);
    const received = number(item.finalized_received_quantity ?? item.received_to_date);
    return remaining <= 0 || (ordered > 0 && received >= ordered);
  });
  if (fullyReceived) return "fully_received";

  const hasFinalizedQuantity = items.some((item) => {
    const received = number(item.finalized_received_quantity ?? item.received_to_date);
    const accepted = number(item.finalized_accepted_quantity ?? item.accepted_to_date);
    const rejected = number(item.finalized_rejected_quantity ?? item.rejected_to_date);
    const hold = number(item.finalized_hold_quantity ?? item.hold_to_date);
    return received > 0 || accepted > 0 || rejected > 0 || hold > 0;
  });
  if (hasFinalizedQuantity) return "partially_received";
  return draftCount > 0 ? "receipt_in_progress" : "not_received";
}
