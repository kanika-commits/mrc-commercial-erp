export function isPurchaseOrderRevision(row: any) {
  return Number(row?.revision_no || 0) > 0 || Boolean(row?.previous_revision_id);
}

export function purchaseOrderRevisionIndicator(row: any, hasOpenRevision: boolean) {
  if (row?.superseded_by_revision_id) return "Superseded";
  if (hasOpenRevision && isPurchaseOrderRevision(row)) return "Revision in Progress";
  if (["approved", "issued"].includes(String(row?.status || "")) && !row?.superseded_by_revision_id) return "Current";
  return "";
}
