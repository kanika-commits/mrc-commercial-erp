export type PurchaseOrderStandardTermClause = { heading: string; clause_body: string; sort_order: number };
export type ParsedPurchaseOrderStandardTerms =
  | { kind: "structured"; clauses: PurchaseOrderStandardTermClause[] }
  | { kind: "text"; text: string }
  | null;

export function parsePurchaseOrderStandardTerms(snapshot: unknown): ParsedPurchaseOrderStandardTerms {
  const text = typeof snapshot === "string" ? snapshot : snapshot == null ? "" : JSON.stringify(snapshot);
  if (!text.trim()) return null;
  try {
    const parsed = JSON.parse(text);
    const sourceClauses = Array.isArray(parsed) ? parsed : parsed && (Array.isArray(parsed.clauses) ? parsed.clauses : Array.isArray(parsed.sections) ? parsed.sections : Array.isArray(parsed.standard_terms_clauses) ? parsed.standard_terms_clauses : Array.isArray(parsed.terms) ? parsed.terms : null);
    if (sourceClauses) {
      const clauses = sourceClauses
        .filter((clause: any) => clause && (String(clause.heading ?? clause.title ?? clause.name ?? clause.clause_heading ?? "").trim() || String(clause.clause_body ?? clause.body_text ?? clause.bodyText ?? clause.body?.text ?? clause.body?.content ?? clause.body ?? clause.text ?? clause.content ?? clause.description ?? clause.terms ?? "").trim()))
        .map((clause: any, index: number) => ({
          heading: String(clause.heading ?? clause.title ?? clause.name ?? clause.clause_heading ?? "").trim(),
          clause_body: String(clause.clause_body ?? clause.body_text ?? clause.bodyText ?? clause.body?.text ?? clause.body?.content ?? clause.body ?? clause.text ?? clause.content ?? clause.description ?? clause.terms ?? ""),
          sort_order: Number.isFinite(Number(clause.sort_order)) ? Number(clause.sort_order) : Number.isFinite(Number(clause.position)) ? Number(clause.position) : index,
        }))
        .sort((a: PurchaseOrderStandardTermClause, b: PurchaseOrderStandardTermClause) => a.sort_order - b.sort_order);
      return { kind: "structured", clauses };
    }
  } catch {
    // Historical plain text and malformed values remain readable as text.
  }
  return { kind: "text", text };
}
