export type TenantContextSource = "hostname" | "selection" | "job";

export type TenantScope = "organization" | "platform";

export type TenantContext = {
  organizationId: string | null;
  organizationSlug: string | null;
  userId: string;
  roleCodes: string[];
  permissions: Array<{ module_code: string; action_code: string; allowed: boolean }>;
  membershipStatus: string | null;
  membershipType: string | null;
  isPlatformOwner: boolean;
  scope: TenantScope;
  contextSource: TenantContextSource;
  enabledModules: string[];
  siteAccess: string[];
  companyAccess: string[];
};

export type TenantOrganizationEvidence = {
  id: string;
  status: string;
  slug?: string | null;
};

export type TenantMembershipEvidence = {
  userId: string;
  organizationId: string;
  status: string;
  type?: string | null;
};

export type TenantAssignmentEvidence = {
  organizationId: string;
  companyId?: string | null;
  siteId?: string | null;
};

export type TenantCompanyEvidence = {
  id: string;
  organizationId: string;
  status: string;
};

export type TenantSiteEvidence = {
  id: string;
  organizationId: string;
  companyId?: string | null;
  status: string;
};

export type TenantContextEvidence = {
  userId: string;
  roleCodes: string[];
  permissions: TenantContext["permissions"];
  organizations: TenantOrganizationEvidence[];
  memberships: TenantMembershipEvidence[];
  assignments: TenantAssignmentEvidence[];
  companies: TenantCompanyEvidence[];
  sites: TenantSiteEvidence[];
  enabledModules?: string[];
};

export type ResolveTenantContextOptions = {
  organizationId?: string | null;
  companyId?: string | null;
  siteId?: string | null;
  contextSource: TenantContextSource;
  allowPlatformOwnerCrossTenant?: boolean;
};

export class TenantContextError extends Error {
  readonly code:
    | "MISSING_ORGANIZATION"
    | "AMBIGUOUS_ORGANIZATION"
    | "INACTIVE_ORGANIZATION"
    | "MEMBERSHIP_MISMATCH"
    | "INACTIVE_MEMBERSHIP"
    | "COMPANY_MISMATCH"
    | "SITE_MISMATCH"
    | "PLATFORM_SCOPE_REQUIRED";

  constructor(code: TenantContextError["code"], message: string) {
    super(message);
    this.name = "TenantContextError";
    this.code = code;
  }
}

function normalized(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function active(status: unknown) {
  return normalized(status) === "active";
}

export function resolveTenantContextFromEvidence(
  evidence: TenantContextEvidence,
  options: ResolveTenantContextOptions,
): TenantContext {
  const isPlatformOwner = evidence.roleCodes.includes("platform_owner");
  const requestedOrganizationId = String(options.organizationId || "").trim();

  if (!options.contextSource) {
    throw new TenantContextError("MISSING_ORGANIZATION", "A trusted tenant context source is required.");
  }

  let organizationId = requestedOrganizationId || null;
  if (!organizationId) {
    if (isPlatformOwner && options.allowPlatformOwnerCrossTenant) {
      return {
        organizationId: null,
        organizationSlug: null,
        userId: evidence.userId,
        roleCodes: unique(evidence.roleCodes),
        permissions: evidence.permissions,
        membershipStatus: null,
        membershipType: null,
        isPlatformOwner: true,
        scope: "platform",
        contextSource: options.contextSource,
        enabledModules: unique(evidence.enabledModules || []),
        siteAccess: [],
        companyAccess: [],
      };
    }
    if (evidence.organizations.length === 0) {
      throw new TenantContextError("MISSING_ORGANIZATION", "An explicit active organization is required.");
    }
    throw new TenantContextError("AMBIGUOUS_ORGANIZATION", "An explicit organization selection is required.");
  }

  const organization = evidence.organizations.find((item) => item.id === organizationId);
  if (!organization || !active(organization.status)) {
    throw new TenantContextError("INACTIVE_ORGANIZATION", "The requested organization is missing or inactive.");
  }

  const membership = evidence.memberships.find(
    (item) => item.userId === evidence.userId && item.organizationId === organizationId,
  );
  if (!isPlatformOwner) {
    if (!membership) {
      throw new TenantContextError("MEMBERSHIP_MISMATCH", "The user is not a member of the requested organization.");
    }
    if (!active(membership.status)) {
      throw new TenantContextError("INACTIVE_MEMBERSHIP", "The organization membership is inactive.");
    }
  }

  const companyId = String(options.companyId || "").trim() || null;
  const siteId = String(options.siteId || "").trim() || null;
  const company = companyId ? evidence.companies.find((item) => item.id === companyId) : null;
  const site = siteId ? evidence.sites.find((item) => item.id === siteId) : null;

  if (companyId && (!company || !active(company.status) || company.organizationId !== organizationId)) {
    throw new TenantContextError("COMPANY_MISMATCH", "The company is outside the requested organization or inactive.");
  }
  if (siteId && (!site || !active(site.status) || site.organizationId !== organizationId || (companyId && site.companyId && site.companyId !== companyId))) {
    throw new TenantContextError("SITE_MISMATCH", "The site is outside the requested organization/company or inactive.");
  }
  if (!isPlatformOwner && (companyId || siteId)) {
    const assigned = evidence.assignments.some(
      (item) => item.organizationId === organizationId && (!companyId || !item.companyId || item.companyId === companyId) && (!siteId || !item.siteId || item.siteId === siteId),
    );
    if (!assigned) {
      throw new TenantContextError("MEMBERSHIP_MISMATCH", "The requested company/site is outside the user's assignment.");
    }
  }

  return {
    organizationId,
    organizationSlug: organization.slug || null,
    userId: evidence.userId,
    roleCodes: unique(evidence.roleCodes),
    permissions: evidence.permissions,
    membershipStatus: membership?.status || null,
    membershipType: membership?.type || null,
    isPlatformOwner,
    scope: "organization",
    contextSource: options.contextSource,
    enabledModules: unique(evidence.enabledModules || []),
    siteAccess: unique(evidence.assignments.filter((item) => item.organizationId === organizationId).map((item) => item.siteId || "")),
    companyAccess: unique(evidence.assignments.filter((item) => item.organizationId === organizationId).map((item) => item.companyId || "")),
  };
}
