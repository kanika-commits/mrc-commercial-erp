export type CompanyDeletionResponse = {
  success?: boolean;
  error?: string;
  linked_counts?: Record<string, number>;
};

export class CompanyDeletionError extends Error {
  readonly status: number;
  readonly linkedCounts: Record<string, number>;

  constructor(message: string, status: number, linkedCounts: Record<string, number> = {}) {
    super(message);
    this.name = "CompanyDeletionError";
    this.status = status;
    this.linkedCounts = linkedCounts;
  }
}

function linkedRecordMessage(counts: Record<string, number> | undefined) {
  if (!counts) return "";
  const entries = Object.entries(counts).filter(([, count]) => count > 0);
  return entries.length
    ? ` Linked records: ${entries.map(([name, count]) => `${name.replaceAll("_", " ")} (${count})`).join(", ")}.`
    : "";
}

export async function deleteCompanyRequest(
  companyId: string,
  token: string,
  confirmationText: string,
  fetcher: typeof fetch = fetch,
  organizationId?: string,
) {
  const response = await fetcher(`/api/companies/${encodeURIComponent(companyId)}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      deletion_reason: confirmationText,
      confirmation_text: confirmationText,
      ...(organizationId ? { organization_id: organizationId } : {}),
    }),
  });
  const result = (await response.json().catch(() => ({}))) as CompanyDeletionResponse;
  if (!response.ok) {
    throw new CompanyDeletionError(
      `${result.error || `Failed to delete company (HTTP ${response.status}).`}${linkedRecordMessage(result.linked_counts)}`,
      response.status,
      result.linked_counts,
    );
  }
  return result;
}
