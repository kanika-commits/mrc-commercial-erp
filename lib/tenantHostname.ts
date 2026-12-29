export type TenantDomainEvidence = {
  hostname: string | null;
  organizationId: string;
  status: string;
  slug?: string | null;
};

export type TenantOrganizationHostEvidence = {
  id: string;
  name?: string | null;
  status: string;
};

export type ResolvedTenantHost = {
  hostname: string;
  organizationId: string;
  organizationSlug: string | null;
  organizationName: string | null;
};

export class TenantHostError extends Error {
  readonly code: "MALFORMED_HOST" | "UNKNOWN_HOST" | "INACTIVE_HOST" | "AMBIGUOUS_HOST" | "INACTIVE_ORGANIZATION";

  constructor(code: TenantHostError["code"], message: string) {
    super(message);
    this.name = "TenantHostError";
    this.code = code;
  }
}

export function normalizeTrustedHost(value: unknown) {
  const raw = String(value || "").trim();
  if (!raw || /[\s,/@\\]/.test(raw) || raw.includes("://")) {
    throw new TenantHostError("MALFORMED_HOST", "The request host is malformed.");
  }

  let parsed: URL;
  try {
    parsed = new URL(`http://${raw}`);
  } catch {
    throw new TenantHostError("MALFORMED_HOST", "The request host is malformed.");
  }
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash || !parsed.hostname) {
    throw new TenantHostError("MALFORMED_HOST", "The request host is malformed.");
  }
  return parsed.hostname.toLowerCase().replace(/\.$/, "");
}

export function resolveTenantHost(
  rawHost: unknown,
  domains: TenantDomainEvidence[],
  organizations: TenantOrganizationHostEvidence[],
): ResolvedTenantHost {
  const hostname = normalizeTrustedHost(rawHost);
  const matching = domains.filter((domain) => domain.hostname && normalizeTrustedHost(domain.hostname) === hostname);
  const activeMappings = matching.filter((domain) => String(domain.status).toLowerCase() === "active");
  if (activeMappings.length > 1) throw new TenantHostError("AMBIGUOUS_HOST", "The request host has multiple active tenant mappings.");
  if (activeMappings.length === 0) {
    if (matching.length > 0) throw new TenantHostError("INACTIVE_HOST", "The request host is not active.");
    throw new TenantHostError("UNKNOWN_HOST", "The request host is not configured.");
  }

  const mapping = activeMappings[0];
  const organization = organizations.find((item) => item.id === mapping.organizationId);
  if (!organization || String(organization.status).toLowerCase() !== "active") {
    throw new TenantHostError("INACTIVE_ORGANIZATION", "The host maps to an inactive or missing organization.");
  }
  return {
    hostname,
    organizationId: mapping.organizationId,
    organizationSlug: mapping.slug || null,
    organizationName: organization.name || null,
  };
}

export function trustedRequestHost(request: Request) {
  // The direct Host header is the only tenant evidence accepted here. Proxy
  // headers are deliberately ignored so an otherwise valid direct request is
  // not rejected and cannot be redirected across tenants by caller input.
  const requestHost = normalizeTrustedHost(request.headers.get("host"));
  const previewTenantHost = process.env.SITEQUBE_PREVIEW_TENANT_HOSTNAME
    ? normalizeTrustedHost(process.env.SITEQUBE_PREVIEW_TENANT_HOSTNAME)
    : null;
  const previewBranch = process.env.SITEQUBE_PREVIEW_BRANCH || "codex/siteqube-verified-release";
  const vercelHosts = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
    .filter(Boolean)
    .map((host) => normalizeTrustedHost(host));
  const isVercelPreviewHost = requestHost.endsWith(".vercel.app") && requestHost.includes("-");
  if (
    process.env.VERCEL_ENV === "preview" &&
    previewTenantHost &&
    process.env.VERCEL_GIT_COMMIT_REF === previewBranch &&
    (vercelHosts.includes(requestHost) || isVercelPreviewHost)
  ) {
    return previewTenantHost;
  }
  return requestHost;
}
