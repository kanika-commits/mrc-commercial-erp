import { normalizeTrustedHost } from "./tenantHostname";

export type ExistingOrganizationCandidate = {
  id: string;
  name?: string | null;
  code?: string | null;
  status?: string | null;
};

export type ExistingOrganizationDomain = {
  organization_id: string;
  hostname?: string | null;
  status?: string | null;
};

export type AdoptedOrganization = {
  id: string;
  name: string | null;
  code: string | null;
  hostname: string;
};

export class ExistingOrganizationAdoptionError extends Error {
  readonly code: "INVALID_ORGANIZATION_ID" | "INVALID_HOSTNAME" | "ORGANIZATION_NOT_FOUND" | "HOSTNAME_MISMATCH";

  constructor(code: ExistingOrganizationAdoptionError["code"], message: string) {
    super(message);
    this.name = "ExistingOrganizationAdoptionError";
    this.code = code;
  }
}

function requireOrganizationId(value: unknown) {
  const organizationId = String(value || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId)) {
    throw new ExistingOrganizationAdoptionError("INVALID_ORGANIZATION_ID", "A valid existing organization ID is required.");
  }
  return organizationId;
}

export function adoptExistingOrganization(input: {
  organizationId: unknown;
  hostname: unknown;
  organizations: ExistingOrganizationCandidate[];
  domains: ExistingOrganizationDomain[];
}): AdoptedOrganization {
  const organizationId = requireOrganizationId(input.organizationId);
  let hostname: string;
  try {
    hostname = normalizeTrustedHost(input.hostname);
  } catch {
    throw new ExistingOrganizationAdoptionError("INVALID_HOSTNAME", "A trusted hostname is required.");
  }

  const organization = input.organizations.find((row) => row.id === organizationId && row.status === "active");
  if (!organization) {
    throw new ExistingOrganizationAdoptionError("ORGANIZATION_NOT_FOUND", "The existing organization was not found or is inactive.");
  }

  const matchingDomain = input.domains.find((row) =>
    row.organization_id === organizationId &&
    row.status === "active" &&
    row.hostname &&
    normalizeTrustedHost(row.hostname) === hostname,
  );
  if (!matchingDomain) {
    throw new ExistingOrganizationAdoptionError("HOSTNAME_MISMATCH", "The hostname is not an active trusted domain for this organization.");
  }

  return {
    id: organization.id,
    name: organization.name || null,
    code: organization.code || null,
    hostname,
  };
}
