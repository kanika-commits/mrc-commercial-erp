type ServiceClient = any;

type PermissionContext = {
  user: { id: string };
  roleCodes: string[];
};

export function isPlatformOwnerContext(context: PermissionContext) {
  return context.roleCodes.includes("platform_owner");
}

export async function loadActorOrganizationScope(
  admin: ServiceClient,
  context: PermissionContext
): Promise<string[] | null> {
  if (isPlatformOwnerContext(context)) {
    return null;
  }

  const { data, error } = await admin
    .from("user_access_assignments")
    .select("organization_id")
    .eq("user_id", context.user.id);

  if (error) throw error;

  return Array.from(
    new Set(
      (data || [])
        .map((row: any) => row.organization_id)
        .filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
    )
  );
}

export async function loadVisibleUserIds(
  admin: ServiceClient,
  actorOrganizationIds: string[] | null
): Promise<string[] | null> {
  if (actorOrganizationIds === null) return null;
  if (actorOrganizationIds.length === 0) return [];

  const [{ data: assignmentRows, error: assignmentError }, { data: membershipRows, error: membershipError }] = await Promise.all([
    admin
    .from("user_access_assignments")
    .select("user_id")
      .in("organization_id", actorOrganizationIds),
    admin
      .from("organization_memberships")
      .select("user_id")
      .in("organization_id", actorOrganizationIds)
      .eq("membership_status", "active"),
  ]);

  if (assignmentError) throw assignmentError;
  if (membershipError) throw membershipError;

  return Array.from(
    new Set(
      [...(assignmentRows || []), ...(membershipRows || [])]
        .map((row: any) => row.user_id)
        .filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
    )
  );
}

export async function canAccessTargetUser(
  admin: ServiceClient,
  actorOrganizationIds: string[] | null,
  targetUserId: string
) {
  if (actorOrganizationIds === null) return true;
  if (actorOrganizationIds.length === 0) return false;

  const [{ data: assignmentRows, error: assignmentError }, { data: membershipRows, error: membershipError }] = await Promise.all([
    admin
      .from("user_access_assignments")
      .select("user_id")
      .eq("user_id", targetUserId)
      .in("organization_id", actorOrganizationIds)
      .limit(1),
    admin
      .from("organization_memberships")
      .select("user_id")
      .eq("user_id", targetUserId)
      .in("organization_id", actorOrganizationIds)
      .eq("membership_status", "active")
      .limit(1),
  ]);

  if (assignmentError) throw assignmentError;
  if (membershipError) throw membershipError;

  return (assignmentRows || []).length > 0 || (membershipRows || []).length > 0;
}

export async function validateSubmittedUserScope(
  admin: ServiceClient,
  actorOrganizationIds: string[] | null,
  input: {
    organizationIds: string[];
    companyIds: string[];
    siteIds: string[];
  }
) {
  const organizationIds = input.organizationIds.filter(Boolean);
  const companyIds = input.companyIds.filter(Boolean);
  const siteIds = input.siteIds.filter(Boolean);
  const actorOrgSet = actorOrganizationIds === null ? null : new Set(actorOrganizationIds);

  if (actorOrgSet && organizationIds.some((organizationId) => !actorOrgSet.has(organizationId))) {
    return {
      allowed: false,
      error: "You cannot assign users outside your organization.",
    } as const;
  }

  if (companyIds.length > 0) {
    const { data: companies, error } = await admin
      .from("companies")
      .select("id, organization_id")
      .in("id", companyIds);

    if (error) throw error;

    const companyOrgById = new Map<string, string>(
      (companies || [])
        .filter(
          (company: any) =>
            typeof company.id === "string" &&
            typeof company.organization_id === "string"
        )
        .map((company: any) => [company.id, company.organization_id])
    );

    const invalidCompany = companyIds.some((companyId) => {
      const organizationId = companyOrgById.get(companyId);
      return !organizationId || (actorOrgSet ? !actorOrgSet.has(organizationId) : !organizationIds.includes(organizationId));
    });

    if (invalidCompany) {
      return {
        allowed: false,
        error: "You cannot assign company access outside your organization.",
      } as const;
    }
  }

  if (siteIds.length > 0) {
    const { data: sites, error } = await admin
      .from("sites")
      .select("id, organization_id, company_id")
      .in("id", siteIds);

    if (error) throw error;

    const siteById = new Map<string, { organization_id: string; company_id?: string | null }>(
      (sites || [])
        .filter(
          (site: any) =>
            typeof site.id === "string" &&
            typeof site.organization_id === "string"
        )
        .map((site: any) => [site.id, { organization_id: site.organization_id, company_id: site.company_id || null }])
    );

    const invalidSite = siteIds.some((siteId) => {
      const site = siteById.get(siteId);
      const organizationId = site?.organization_id;
      if (!site || !organizationId) return true;

      return (actorOrgSet ? !actorOrgSet.has(organizationId) : !organizationIds.includes(organizationId)) ||
        Boolean(site.company_id && !companyIds.includes(site.company_id));
    });

    if (invalidSite) {
      return {
        allowed: false,
        error: "You cannot assign site access outside your organization.",
      } as const;
    }
  }

  return { allowed: true } as const;
}
