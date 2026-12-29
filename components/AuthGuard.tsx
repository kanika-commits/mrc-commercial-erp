"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import AppShell from "@/components/AppShell";
import { AccessProvider } from "@/components/AccessContext";
import { can, hasEnabledModule, hasGlobalAccess, isActiveGlobalPlatformOwner, type CurrentUserAccess } from "@/lib/accessControl";
import { ACCOUNT_INACTIVE_CODE, INACTIVE_ACCOUNT_MESSAGE } from "@/lib/accountStatus";
import { clearSessionActivityId, heartbeatSessionActivity, startSessionActivity } from "@/lib/sessionActivityClient";
import { chatClientEnabled } from "@/lib/chatAvailability";

type ModuleNavigation = {
  groups: any[];
  modules: ModuleRoute[];
};

type ModuleRoute = {
  module_code: string;
  route: string;
};

const EMPTY_NAVIGATION: ModuleNavigation = {
  groups: [],
  modules: [],
};

const AUTH_SESSION_TIMEOUT_MS = 12_000;

async function getSessionWithTimeout() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      supabase.auth.getSession(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Authentication session check timed out.")), AUTH_SESSION_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isUnrestrictedPath(pathname: string) {
  return pathname === "/modules";
}

function actionForPath(pathname: string) {
  if (pathname.endsWith("/new")) return "add";
  if (pathname.includes("/edit")) return "edit";
  return "view";
}

function hasAnyPermission(
  access: CurrentUserAccess,
  checks: Array<{ moduleCode: string; actionCode: string }>,
) {
  return checks.some((check) =>
    can(access.permissions, check.moduleCode, check.actionCode),
  );
}

function canViewModule(access: CurrentUserAccess, moduleCode: string) {
  return moduleCode === "chat"
    ? chatClientEnabled() && isActiveGlobalPlatformOwner(access)
    : (hasGlobalAccess(access) && access.tenantContext?.scope !== "organization") ||
      (hasEnabledModule(access, moduleCode) && can(access.permissions, moduleCode, "view"));
}

function canUseModule(access: CurrentUserAccess, moduleCode: string, actionCode: string) {
  return moduleCode === "chat"
    ? chatClientEnabled() && isActiveGlobalPlatformOwner(access)
    : (hasGlobalAccess(access) && access.tenantContext?.scope !== "organization") ||
      (hasEnabledModule(access, moduleCode) && can(access.permissions, moduleCode, actionCode));
}

function hasAccessibleModuleInGroup(
  access: CurrentUserAccess,
  navigation: ModuleNavigation,
  groupCode: string,
) {
  return (navigation.modules || []).some(
    (module: any) =>
      module.module_group === groupCode &&
      module.module_code &&
      canViewModule(access, module.module_code),
  );
}

const settingsViewModules = [
  "companies",
  "sites",
  "vendors",
  "hr_departments",
  "hr_designations",
  "labour_trades",
  "company_bank_accounts",
  "procurement_items",
  "procurement_gst_billing_delivery_master",
  "procurement_site_contact_master",
  "procurement_letterhead_master",
  "procurement_po_terms_master",
  "hr_employee_attendance_policy",
  "labour_attendance_policy",
  "labour_attendance_unlock",
  "purchase_requisition_approval_configuration",
];

function hasSettingsViewAccess(access: CurrentUserAccess) {
  return settingsViewModules.some((moduleCode) => canViewModule(access, moduleCode));
}

function settingsRouteAccess(pathname: string, access: CurrentUserAccess) {
  if (pathname === "/settings/items") return canViewModule(access, "procurement_items");
  if (pathname === "/settings/purchase-order-masters/site-contacts") return canViewModule(access, "procurement_site_contact_master") || canViewModule(access, "work_orders");
  if (pathname === "/settings/purchase-order-masters/letterheads") return canViewModule(access, "procurement_letterhead_master") || canViewModule(access, "work_orders");
  if (pathname === "/settings/purchase-order-masters") return canViewModule(access, "procurement_po_terms_master") || canViewModule(access, "procurement_gst_billing_delivery_master") || canViewModule(access, "work_orders");
  if (pathname === "/settings/policies/employee-attendance") return canViewModule(access, "hr_employee_attendance_policy");
  if (pathname === "/settings/policies/attendance-date-access") return canViewModule(access, "labour_attendance_unlock");
  if (pathname === "/purchase/requisitions/configuration") return canViewModule(access, "purchase_requisition_approval_configuration");
  if (pathname === "/settings") return hasSettingsViewAccess(access);
  return null;
}

function hasExplicitHrRouteAccess(
  pathname: string,
  access: CurrentUserAccess,
  navigation: ModuleNavigation,
) {
  if (pathname === "/modules/hr") {
    return hasAccessibleModuleInGroup(access, navigation, "hr");
  }

  if (pathname === "/hr/employees/import-documents") {
    return canViewModule(access, "hr_employee_document_import");
  }

  if (pathname === "/hr/employees/import") {
    return canViewModule(access, "hr_employee_import");
  }

  if (
    pathname === "/hr/attendance" ||
    pathname === "/hr/attendance/daily" ||
    pathname === "/hr/attendance/monthly" ||
    /^\/hr\/attendance\/periods\/[^/]+$/.test(pathname)
  ) {
    return pathname === "/hr/attendance/monthly"
      ? canViewModule(access, "hr_attendance_register")
      : canViewModule(access, "hr_attendance");
  }

  if (pathname === "/settings/policies/employee-attendance") {
    return canViewModule(access, "hr_employee_attendance_policy");
  }

  if (pathname === "/hr/attendance-approval") {
    return canViewModule(access, "hr_attendance_approval");
  }

  if (
    pathname === "/hr/employees" ||
    pathname === "/hr/employees/new" ||
    /^\/hr\/employees\/[^/]+(?:\/edit)?$/.test(pathname)
  ) {
    return canViewModule(access, "hr_employees");
  }

  if (pathname === "/hr/departments" || pathname === "/hr/designations") {
    return can(
      access.permissions,
      pathname === "/hr/departments" ? "hr_departments" : "hr_designations",
      "view",
    ) && canViewModule(access, pathname === "/hr/departments" ? "hr_departments" : "hr_designations");
  }

  if (
    pathname === "/hr/reimbursements" ||
    pathname === "/hr/reimbursements/new" ||
    /^\/hr\/reimbursements\/[^/]+(?:\/edit)?$/.test(pathname)
  ) {
    return canViewModule(access, "reimbursements");
  }

  return null;
}

function hasExplicitLabourRouteAccess(pathname: string, access: CurrentUserAccess) {
  if (pathname === "/labour") {
    return hasAnyPermission(access, [
      { moduleCode: "labour_workers", actionCode: "view" },
      { moduleCode: "labour_workers", actionCode: "import" },
      { moduleCode: "labour_contractors", actionCode: "view" },
      { moduleCode: "labour_import", actionCode: "view" },
      { moduleCode: "labour_trades", actionCode: "view" },
      { moduleCode: "labour_site_in", actionCode: "view" },
      { moduleCode: "labour_engineer_daily", actionCode: "view" },
      { moduleCode: "labour_attendance", actionCode: "view" },
      { moduleCode: "labour_attendance_import", actionCode: "view" },
      { moduleCode: "labour_manpower_work_orders", actionCode: "view" },
      { moduleCode: "labour_work_logs", actionCode: "view" },
      { moduleCode: "labour_daily_submission", actionCode: "view" },
      { moduleCode: "labour_muster_configuration", actionCode: "view" },
      { moduleCode: "labour_attendance_policy", actionCode: "view" },
      { moduleCode: "labour_wages", actionCode: "view" },
      { moduleCode: "labour_advances", actionCode: "view" },
    ]);
  }

  if (pathname === "/labour/workers/import") {
    return canUseModule(access, "labour_workers", "import");
  }

  if (pathname === "/labour/attendance/import") {
    return canViewModule(access, "labour_attendance_import");
  }

  if (
    pathname === "/labour/workers" ||
    pathname === "/labour/workers/new" ||
    /^\/labour\/workers\/[^/]+(?:\/edit)?$/.test(pathname)
  ) {
    return canViewModule(access, "labour_workers");
  }

  if (
    pathname === "/labour/contractors" ||
    /^\/labour\/contractors\/[^/]+(?:\/edit)?$/.test(pathname)
  ) {
    return canViewModule(access, "labour_contractors");
  }

  if (pathname === "/labour/trades") {
    return canViewModule(access, "labour_trades");
  }

  if (pathname === "/labour/site-in") {
    return canViewModule(access, "labour_site_in");
  }

  if (pathname === "/labour/engineer-daily") {
    return canViewModule(access, "labour_engineer_daily");
  }

  if (pathname === "/labour/teams") {
    return canViewModule(access, "labour_engineer_groups");
  }

  if (pathname === "/labour/attendance/daily" || pathname === "/labour/attendance/register" || pathname === "/labour/muster") {
    return canViewModule(access, "labour_attendance");
  }

  if (
    pathname === "/labour/manpower-work-orders" ||
    pathname === "/labour/manpower-work-orders/new" ||
    /^\/labour\/manpower-work-orders\/[^/]+(?:\/edit)?$/.test(pathname)
  ) {
    return canViewModule(access, "labour_manpower_work_orders");
  }

  if (pathname === "/labour/work-logs") {
    return canViewModule(access, "labour_work_logs");
  }

  if (pathname === "/labour/approvals") {
    return canViewModule(access, "labour_daily_submission");
  }

  if (pathname === "/labour/configuration") {
    return canViewModule(access, "labour_muster_configuration");
  }

  if (pathname === "/labour/dashboard") {
    return canViewModule(access, "labour_attendance");
  }

  if (pathname === "/labour/settings") {
    return canViewModule(access, "labour_attendance_policy");
  }

  if (pathname === "/labour/wages" || /^\/labour\/wages\/[^/]+$/.test(pathname)) {
    return canViewModule(access, "labour_wages");
  }

  if (pathname === "/labour/advances") {
    return canViewModule(access, "labour_advances");
  }

  return null;
}

function hasRouteAccess(
  pathname: string,
  access: CurrentUserAccess,
  navigation: ModuleNavigation,
) {
  if (isUnrestrictedPath(pathname)) return true;

  const globalAccess = hasGlobalAccess(access) && access.tenantContext?.scope !== "organization";

  if (globalAccess) return true;

  if (pathname === "/admin/activity") {
    return access.roleCodes.includes("super_admin") || can(access.permissions, "system_activity", "view");
  }

  if (pathname === "/") {
    return can(access.permissions, "dashboard", "view");
  }

  if (pathname === "/reports" || pathname.startsWith("/reports/") || pathname === "/modules/reports") {
    return canViewModule(access, "reports");
  }

  if (pathname === "/settings/password") return true;
  if (pathname === "/forms/work-orders" || pathname.startsWith("/forms/work-orders/")) return canViewModule(access, "work_order_forms");
  if (pathname === "/forms/pilot/ra-bills" || pathname.startsWith("/forms/pilot/ra-bills/")) return canViewModule(access, "ra_bill_forms");

  if (pathname === "/work-orders/item-masters") {
    return canViewModule(access, "procurement_items");
  }

  if (pathname === "/forms/work-orders" || pathname.startsWith("/forms/work-orders/")) return can(access.permissions, "work_order_forms", actionForPath(pathname));
  if (pathname === "/forms/pilot/ra-bills" || pathname.startsWith("/forms/pilot/ra-bills/")) return can(access.permissions, "ra_bill_forms", actionForPath(pathname));

  if (pathname.startsWith("/settings")) {
    return settingsRouteAccess(pathname, access) ?? hasSettingsViewAccess(access);
  }

  const explicitHrAccess = hasExplicitHrRouteAccess(pathname, access, navigation);
  if (explicitHrAccess !== null) return explicitHrAccess;

  const explicitLabourAccess = hasExplicitLabourRouteAccess(pathname, access);
  if (explicitLabourAccess !== null) return explicitLabourAccess;

  const matchedModule = (navigation.modules || [])
    .filter(
      (module) => pathname === module.route || pathname.startsWith(`${module.route}/`),
    )
    .sort((a, b) => b.route.length - a.route.length)[0];

  if (!matchedModule) return true;

  // Tenant-scoped Super Admin is a server-authorized organization approver
  // and must not be rejected by the client route guard merely because its
  // organization role permissions are derived server-side. The enabled
  // module entitlement remains mandatory, so this does not broaden tenant
  // scope or grant access to disabled modules.
  return globalAccess || (
    hasEnabledModule(access, matchedModule.module_code) &&
    (access.roleCodes.includes("super_admin") ||
      can(access.permissions, matchedModule.module_code, actionForPath(pathname)))
  );
}

export default function AuthGuard({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isLoginPage = pathname === "/login";
  const [authChecked, setAuthChecked] = useState(false);
  const [accessLoading, setAccessLoading] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<CurrentUserAccess | null>(null);
  const [moduleNavigation, setModuleNavigation] =
    useState<ModuleNavigation>(EMPTY_NAVIGATION);
  const [error, setError] = useState<string | null>(null);
  const userRef = useRef<User | null>(null);
  const accessRef = useRef<CurrentUserAccess | null>(null);
  const moduleNavigationRef = useRef<ModuleNavigation>(EMPTY_NAVIGATION);
  const accessRefreshRef = useRef<Promise<void> | null>(null);
  const accessLoadedAtRef = useRef(0);
  const backgroundAccessRefreshRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    userRef.current = user;
    accessRef.current = access;
    moduleNavigationRef.current = moduleNavigation;
  }, [access, moduleNavigation, user]);

  const clearAccessState = useCallback(() => {
    setUser(null);
    setAccess(null);
    setModuleNavigation(EMPTY_NAVIGATION);
    setError(null);
  }, []);

  const loadAccessAndNavigation = useCallback(async (accessToken?: string, options?: { background?: boolean }) => {
    const background = options?.background === true;
    if (accessRefreshRef.current) return accessRefreshRef.current;
    const refresh = (async () => {
    const startedAt = Date.now();
    if (process.env.NODE_ENV === "development") console.debug("[dev-auth] bootstrap:start", { hasSuppliedToken: Boolean(accessToken) });
    if (!background) setAccessLoading(true);
    if (!background) setError(null);

    try {
      let token = accessToken;

      if (!token) {
        const {
          data: { session },
        } = await getSessionWithTimeout();
        token = session?.access_token;
      }

      if (!token) {
        throw new Error("Missing auth session.");
      }

      const response = await fetch("/api/admin/bootstrap", {
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const bootstrap = await response.json().catch(() => null);
      if (process.env.NODE_ENV === "development") console.debug("[dev-auth] bootstrap:response", { ms: Date.now() - startedAt, status: response.status, hasAccess: Boolean(bootstrap?.access) });

      if (!response.ok) {
        const message = bootstrap?.error || "Failed to load app access.";

        if (bootstrap?.code === ACCOUNT_INACTIVE_CODE) {
          window.sessionStorage.setItem("auth_notice", INACTIVE_ACCOUNT_MESSAGE);
          await supabase.auth.signOut();
          clearAccessState();
          router.replace(`/login?account=${ACCOUNT_INACTIVE_CODE}`);
          throw new Error(message || INACTIVE_ACCOUNT_MESSAGE);
        }

        throw new Error(message);
      }

      const nextAccess = bootstrap.access as CurrentUserAccess;
      const nextNavigation = bootstrap.moduleNavigation || EMPTY_NAVIGATION;

      setAccess(nextAccess);
      setModuleNavigation(nextNavigation);
      setUser(bootstrap.user || nextAccess.user || null);
    } catch (loadError: any) {
      if (process.env.NODE_ENV === "development") console.warn("[dev-auth] bootstrap:failure", { ms: Date.now() - startedAt, message: loadError?.message || "unknown" });
      if (!background) setError(loadError.message || "Failed to load user access.");
      // Keep the last authorized snapshot during a transient refresh failure;
      // clear it only when there was no usable snapshot to begin with.
      if (!accessRef.current) {
        setAccess(null);
        setModuleNavigation(EMPTY_NAVIGATION);
      }
    } finally {
      if (!background) setAccessLoading(false);
      accessLoadedAtRef.current = Date.now();
      if (process.env.NODE_ENV === "development") console.debug("[dev-auth] bootstrap:finished", { ms: Date.now() - startedAt });
    }
    })();
    accessRefreshRef.current = refresh;
    try { await refresh; } finally { accessRefreshRef.current = null; }
  }, [clearAccessState, router]);

  useEffect(() => {
    let cancelled = false;

    async function checkAuth() {
      if (isLoginPage) {
        setAuthChecked(true);
        setAccessLoading(false);
        return;
      }

      setAuthChecked(false);
      setError(null);

      try {
        const {
          data: { session },
        } = await getSessionWithTimeout();
        const currentUser = session?.user || null;

        if (cancelled) return;

        if (!currentUser) {
          clearAccessState();
          router.replace("/login");
          return;
        }

        setUser(currentUser);
        setAuthChecked(true);
        await loadAccessAndNavigation(session?.access_token);
      } catch (authError: any) {
        if (cancelled) return;
        setError(authError?.message || "Unable to verify your session.");
        setAuthChecked(true);
        setAccessLoading(false);
      }
    }

    checkAuth();

    return () => {
      cancelled = true;
    };
  }, [clearAccessState, isLoginPage, loadAccessAndNavigation, router]);

  useEffect(() => {
    if (isLoginPage || !user) return;

    const refreshAccess = async () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - accessLoadedAtRef.current < 30_000) return;
      const { data: { session } } = await getSessionWithTimeout();
      if (!session?.user) return;
      try {
        if (backgroundAccessRefreshRef.current) return;
        const refresh = loadAccessAndNavigation(session.access_token, { background: true });
        backgroundAccessRefreshRef.current = refresh;
        await refresh;
      } catch {
        // The existing authorized snapshot remains visible; the next focus can retry.
      } finally {
        backgroundAccessRefreshRef.current = null;
      }
    };

    window.addEventListener("focus", refreshAccess);
    document.addEventListener("visibilitychange", refreshAccess);
    return () => {
      window.removeEventListener("focus", refreshAccess);
      document.removeEventListener("visibilitychange", refreshAccess);
    };
  }, [isLoginPage, loadAccessAndNavigation, user]);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        clearSessionActivityId();
        clearAccessState();
        setAuthChecked(false);
        const inactiveAccountNotice =
          window.sessionStorage.getItem("auth_notice") === INACTIVE_ACCOUNT_MESSAGE;
        router.replace(
          inactiveAccountNotice ? `/login?account=${ACCOUNT_INACTIVE_CODE}` : "/login",
        );
        return;
      }

      if (event === "SIGNED_IN") {
        if (!session?.access_token || isLoginPage) return;
        setUser(session.user);
        setAuthChecked(true);

        const bootstrapMissing =
          !accessRef.current ||
          (moduleNavigationRef.current.modules || []).length === 0 ||
          userRef.current?.id !== session.user.id;

        if (bootstrapMissing) {
          loadAccessAndNavigation(session.access_token);
        }
        return;
      }

      if (event === "TOKEN_REFRESHED") {
        if (!session?.user || isLoginPage) return;
        setUser(session.user);
      }
    });

    return () => subscription.unsubscribe();
  }, [clearAccessState, isLoginPage, loadAccessAndNavigation, router]);


  useEffect(() => {
    if (isLoginPage || !user || accessLoading) return;
    let cancelled = false;
    const idleThresholdMs = 5 * 60 * 1000;
    const heartbeatRateLimitMs = 60 * 1000;
    let lastActivityAt = Date.now();
    let lastHeartbeatAt = 0;
    let heartbeatInFlight = false;

    async function sendHeartbeat(force = false, resume = false) {
      if (cancelled || document.visibilityState !== "visible" || heartbeatInFlight) return;
      const now = Date.now();
      if (!force && now - lastActivityAt > idleThresholdMs) return;
      if (now - lastHeartbeatAt < heartbeatRateLimitMs) return;

      heartbeatInFlight = true;
      try {
        const ok = await heartbeatSessionActivity({ resume });
        lastHeartbeatAt = Date.now();
        if (!ok && !cancelled) await startSessionActivity();
      } catch {
        // Keep auth/session UX independent from presence tracking.
      } finally {
        heartbeatInFlight = false;
      }
    }

    async function startAndHeartbeat() {
      try {
        await startSessionActivity();
        if (!cancelled && document.visibilityState === "visible") {
          await heartbeatSessionActivity();
          lastHeartbeatAt = Date.now();
        }
      } catch {
        // Session presence must never block normal ERP access.
      }
    }

    startAndHeartbeat();
    const markActivity = () => {
      const now = Date.now();
      const resumed = now - lastActivityAt > idleThresholdMs;
      lastActivityAt = now;
      void sendHeartbeat(true, resumed);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") markActivity();
    };
    const interval = window.setInterval(() => void sendHeartbeat(), 2 * 60 * 1000);

    window.addEventListener("pointerdown", markActivity, { passive: true });
    window.addEventListener("keydown", markActivity, { passive: true });
    window.addEventListener("touchstart", markActivity, { passive: true });
    window.addEventListener("scroll", markActivity, { passive: true });
    window.addEventListener("focus", markActivity);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("pointerdown", markActivity);
      window.removeEventListener("keydown", markActivity);
      window.removeEventListener("touchstart", markActivity);
      window.removeEventListener("scroll", markActivity);
      window.removeEventListener("focus", markActivity);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [accessLoading, isLoginPage, user]);

  const accessDenied = useMemo(() => {
    if (isLoginPage) return false;
    if (!authChecked) return false;
    if (isUnrestrictedPath(pathname)) return false;
    if (error && !access) return false;
    if (accessLoading || !access) return false;
    return !hasRouteAccess(pathname, access, moduleNavigation);
  }, [access, accessLoading, authChecked, error, isLoginPage, moduleNavigation, pathname]);

  useEffect(() => {
    if (pathname === "/" && accessDenied && access) {
      router.replace("/modules");
    }
  }, [access, accessDenied, pathname, router]);

  const contextValue = useMemo(
    () => ({
      user,
      access,
      moduleNavigation,
      loading: accessLoading,
      error,
      refresh: loadAccessAndNavigation,
    }),
    [access, accessLoading, error, loadAccessAndNavigation, moduleNavigation, user],
  );

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (!authChecked) {
    return <div className="p-8 text-gray-500">Checking login...</div>;
  }

  if (accessDenied) {
    return (
      <AccessProvider value={contextValue}>
        <AppShell>
          <div className="p-8">
            <div className="rounded-lg border bg-white p-6 text-sm text-gray-600">
              <h1 className="mb-2 text-xl font-semibold text-gray-900">
                Access Denied
              </h1>
              <p>You do not have permission to view this page.</p>
            </div>
          </div>
        </AppShell>
      </AccessProvider>
    );
  }

  if (error && !access) {
    return (
      <AccessProvider value={contextValue}>
        <AppShell>
          <div className="p-8">
            <div className="rounded-lg border border-red-200 bg-white p-6 text-sm text-red-800">
              <h1 className="mb-2 text-xl font-semibold text-slate-900">Unable to load access</h1>
              <p>{error}</p>
              <button type="button" onClick={() => void loadAccessAndNavigation()} className="mt-4 rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">Retry</button>
            </div>
          </div>
        </AppShell>
      </AccessProvider>
    );
  }

  if (accessLoading && !access && !isUnrestrictedPath(pathname)) {
    return (
      <AccessProvider value={contextValue}>
        <AppShell>
          <div className="p-8 text-sm font-medium text-slate-500">
            Checking access...
          </div>
        </AppShell>
      </AccessProvider>
    );
  }

  return (
    <AccessProvider value={contextValue}>
      <AppShell>{children}</AppShell>
    </AccessProvider>
  );
}
