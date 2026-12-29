"use client";

import Link from "next/link";
import { useAccessContext } from "@/components/AccessContext";
import { can, hasEnabledModule, hasGlobalAccess, isActiveGlobalPlatformOwner, isPlatformOwnerControlPlaneModule } from "@/lib/accessControl";
import { chatClientEnabled } from "@/lib/chatAvailability";

export default function RequirePermission({
  moduleCode,
  actionCode = "view",
  children,
  fallback,
}: {
  moduleCode: string;
  actionCode?: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { access, loading } = useAccessContext();
  const permissions = access?.permissions || [];
  const tenantScoped = access?.tenantContext?.scope === "organization";
  const globalAccess = hasGlobalAccess(access) && !tenantScoped;
  const platformOwnerControlPlaneAccess =
    access?.roleCodes?.includes("platform_owner") === true &&
    isPlatformOwnerControlPlaneModule(moduleCode);
  const allowed = moduleCode === "chat"
    ? chatClientEnabled() && isActiveGlobalPlatformOwner(access)
    : (globalAccess && isPlatformOwnerControlPlaneModule(moduleCode)) ||
    platformOwnerControlPlaneAccess ||
    (hasEnabledModule(access, moduleCode) && can(permissions, moduleCode, actionCode));

  // Background permission refresh must not blank already-authorized content.
  // AuthGuard clears access immediately on logout, tenant switch, expiry, or
  // revoked access, so retaining this snapshot does not bypass authorization.
  if (loading && !access) {
    return <div className="p-8 text-gray-500">Checking access...</div>;
  }

  if (!allowed) {
    if (fallback !== undefined) return <>{fallback}</>;
    return (
      <>
        {fallback || (
          <div className="p-8">
            <div className="rounded-lg border bg-white p-6 text-sm text-gray-600">
              <h1 className="mb-2 text-xl font-semibold text-gray-900">
                Access Denied
              </h1>
              <p>You do not have permission to view this page.</p>
              <Link
                href="/modules"
                className="mt-4 inline-block rounded border px-4 py-2"
              >
                Back to Modules
              </Link>
            </div>
          </div>
        )}
      </>
    );
  }

  return <>{children}</>;
}
