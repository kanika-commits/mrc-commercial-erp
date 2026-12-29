"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Activity,
  Building2,
  ChevronDown,
  FileText,
  Home,
  LifeBuoy,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCcw,
  Settings,
  ShoppingCart,
  UsersRound,
  X,
} from "lucide-react";
import UserHeader from "@/components/UserHeader";
import NotificationCenter from "@/components/NotificationCenter";
import { useAccessContext } from "@/components/AccessContext";
import {
  EMPTY_NOTIFICATION_COUNTS,
  NotificationCountsProvider,
  type NotificationCounts,
} from "@/components/NotificationCountsContext";
import { can, hasEnabledModule, hasGlobalAccess, isActiveGlobalPlatformOwner, isPlatformOwnerControlPlaneModule } from "@/lib/accessControl";
import { CUSTOMER_HR_NAVIGATION, PLATFORM_OWNER_DESTINATIONS } from "@/lib/navigationRegistry";
import { recordClientAuditEvent } from "@/lib/clientAudit";
import { chatClientEnabled } from "@/lib/chatAvailability";
import { DEFAULT_MODULE_NAVIGATION } from "@/lib/defaultModuleNavigation";
import {
  isLabourRouteAllowedForAttendanceSystem,
  labourWorkflowForNavigation,
  readSelectedLabourContext,
  selectedLabourContextIsValid,
  shouldShowLabourWorkspace,
  subscribeSelectedLabourContext,
  subscribeLabourWorkspaceSummary,
  type SelectedLabourContext,
  type LabourWorkspaceSummary,
  writeLabourWorkspaceSummary,
  writeSelectedLabourContext,
} from "@/lib/labour/attendanceSystemContext";
import { supabase } from "@/lib/supabase";
import { defaultTenantBranding, resolveTenantBranding, type TenantBranding } from "@/lib/tenantBranding";
import { TenantBrandingContext, type TenantBrandingStatus } from "@/components/TenantBrandingContext";
import FloatingChatLauncher from "@/components/chat/FloatingChatLauncher";

type SidebarLeaf = {
  type: "leaf";
  label: string;
  href: string;
  moduleCode: string;
};

type SidebarPlaceholder = {
  type: "placeholder";
  label: string;
};

type SidebarNode = SidebarLeaf | SidebarPlaceholder | SidebarNestedGroup;

type SidebarNestedGroup = {
  type: "group";
  label: string;
  id: string;
  href?: string;
  icon?: typeof Home;
  children: SidebarNode[];
};

type SidebarTopGroup = {
  id: string;
  label: string;
  href: string;
  icon: typeof Home;
  children?: SidebarNode[];
  activeChildren?: Array<SidebarNode | SidebarTopGroup>;
  superOnly?: boolean;
};

type SidebarSection = {
  id: string;
  label: string;
  items: SidebarTopGroup[];
};

const SIDEBAR_COLLAPSED_STORAGE_KEY = "constructiq-sidebar-collapsed";
const SIDEBAR_EXPANDED_GROUPS_STORAGE_KEY = "constructiq-sidebar-expanded-groups";

function readableTextColor(background: string | null | undefined) {
  const hex = String(background || "").trim().replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(hex)) return "#ffffff";
  const [red, green, blue] = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const luminance = [red, green, blue].map((channel) => channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
  return luminance > 0.55 ? "#0f172a" : "#ffffff";
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    access,
    moduleNavigation,
    loading: accessLoading,
    user,
  } = useAccessContext();
  const [notificationCounts, setNotificationCounts] = useState<NotificationCounts>(
    EMPTY_NOTIFICATION_COUNTS,
  );
  const [notificationCountsLoading, setNotificationCountsLoading] = useState(false);
  const [notificationCountsLoaded, setNotificationCountsLoaded] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [labourContext, setLabourContext] = useState<SelectedLabourContext | null>(null);
  const [labourWorkspace, setLabourWorkspace] = useState<LabourWorkspaceSummary>({ pairs: [], attendance_systems: [] });
  const [expandedTopGroup, setExpandedTopGroup] = useState<string | null>(null);
  const [expandedNestedGroups, setExpandedNestedGroups] = useState<Set<string>>(new Set());
  const [branding, setBranding] = useState<TenantBranding>(defaultTenantBranding);
  const [brandingStatus, setBrandingStatus] = useState<TenantBrandingStatus>("loading");
  const notificationsStartedRef = useRef(false);
  const notificationRequestRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/branding", { credentials: "same-origin" })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Branding unavailable")))
      .then(async (value) => {
        const resolved = resolveTenantBranding(value);
        if (resolved.logoUrl) {
          await new Promise<void>((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve();
            image.onerror = () => reject(new Error("Logo unavailable"));
            image.src = resolved.logoUrl!;
          });
        }
        if (!cancelled) {
          setBranding(resolved);
          setBrandingStatus("ready");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBrandingStatus("unavailable");
        }
      });
    return () => { cancelled = true; };
  }, []);

  const resolvedPrimaryColor = branding.primaryColor || defaultTenantBranding.primaryColor!;
  const resolvedSecondaryColor = branding.secondaryColor || defaultTenantBranding.secondaryColor!;
  const tenantThemeStyle = {
    "--tenant-primary": resolvedPrimaryColor,
    "--tenant-primary-foreground": readableTextColor(resolvedPrimaryColor),
    "--tenant-primary-soft": `${resolvedPrimaryColor}22`,
    "--tenant-primary-hover": resolvedPrimaryColor,
    "--tenant-secondary": resolvedSecondaryColor,
    "--tenant-focus": `${resolvedPrimaryColor}66`,
    "--tenant-border-accent": `${resolvedPrimaryColor}55`,
  } as React.CSSProperties;

  const brandingContextValue = { branding, status: brandingStatus };

  const permissions = access?.permissions || [];
  const tenantScoped = access?.tenantContext?.scope === "organization";
  // A selected organization is always tenant-scoped in the UI. Platform
  // Owner/control-plane access must not make unrelated modules or submenus
  // visible when the organization has not enabled them.
  const globalAccess = hasGlobalAccess(access) && !tenantScoped;
  const controlPlaneAccess = access?.canAccessControlPlane === true;
  const effectiveNavigation =
    (moduleNavigation.modules || []).length === 0
      ? DEFAULT_MODULE_NAVIGATION
      : moduleNavigation;
  const dashboardHref = globalAccess || can(permissions, "dashboard", "view") ? "/" : "/modules";
  const compactSidebar = sidebarCollapsed && !mobileSidebarOpen;
  const labourWorkflow = labourWorkflowForNavigation(labourContext, labourWorkspace);
  const showLabourWorkspace = shouldShowLabourWorkspace(labourWorkspace, false);
  const moduleRouteByCode = useMemo(() => {
    const routeByCode = new Map<string, string>();
    (effectiveNavigation.modules || []).forEach((module: any) => {
      if (module.module_code && module.route) {
        routeByCode.set(module.module_code, module.route);
      }
    });
    return routeByCode;
  }, [effectiveNavigation.modules]);

  const canViewModule = useCallback(
    (moduleCode: string) =>
      moduleCode === "chat"
        ? chatClientEnabled() && isActiveGlobalPlatformOwner(access)
        : globalAccess || (
        (moduleCode === "settings_password" || hasEnabledModule(access, moduleCode)) &&
        (moduleCode === "settings_password" || (controlPlaneAccess && isPlatformOwnerControlPlaneModule(moduleCode)) || can(permissions, moduleCode, "view"))
      ),
    [access, controlPlaneAccess, globalAccess, permissions],
  );

  const navLeaf = useCallback(
    (label: string, moduleCode: string, fallbackHref: string): SidebarLeaf | null => {
      if (!canViewModule(moduleCode)) return null;
      // Labour Attendance is the entry point that explains/configures the
      // selected site's attendance workflow. Do not hide it merely because a
      // site is unconfigured or currently uses the alternate Site-In flow;
      // authorization and the organization entitlement still gate access.
      if (moduleCode !== "labour_attendance" && !isLabourRouteAllowedForAttendanceSystem(moduleCode, labourWorkflow)) return null;
      if (moduleCode !== "labour_attendance" && !isLabourRouteAllowedForAttendanceSystem(fallbackHref, labourWorkflow)) return null;
      return {
        type: "leaf",
        label,
        moduleCode,
        href: fallbackHref || moduleRouteByCode.get(moduleCode) || "/modules",
      };
    },
    [canViewModule, labourWorkflow, moduleRouteByCode],
  );
  const navActionLeaf = useCallback(
    (label: string, moduleCode: string, actionCode: string, href: string): SidebarLeaf | null => {
      if (moduleCode === "chat") {
        if (!chatClientEnabled() || !isActiveGlobalPlatformOwner(access)) return null;
      } else {
        if (!globalAccess && moduleCode !== "settings_password" && !hasEnabledModule(access, moduleCode)) return null;
        if (!globalAccess && moduleCode !== "settings_password" && !can(permissions, moduleCode, actionCode)) return null;
      }
      if (!isLabourRouteAllowedForAttendanceSystem(moduleCode, labourWorkflow)) return null;
      return { type: "leaf", label, moduleCode, href };
    },
    [access, globalAccess, labourWorkflow, permissions],
  );

  const canViewAnyMusterModule = useCallback(
    () =>
      globalAccess ||
      (hasEnabledModule(access, "labour_workers") && can(permissions, "labour_workers", "view")) ||
      (hasEnabledModule(access, "labour_attendance") && can(permissions, "labour_attendance", "view")) ||
      (hasEnabledModule(access, "labour_daily_submission") && can(permissions, "labour_daily_submission", "view")) ||
      (hasEnabledModule(access, "labour_muster_configuration") && can(permissions, "labour_muster_configuration", "view")),
    [access, globalAccess, permissions],
  );

  const placeholder = useCallback(
    (label: string): SidebarPlaceholder | null => (globalAccess ? { type: "placeholder", label } : null),
    [globalAccess],
  );

  const sidebarSections = useMemo<SidebarSection[]>(() => {
    const compact = <T,>(items: Array<T | null>) => items.filter(Boolean) as T[];
    const nested = (
      id: string,
      label: string,
      children: Array<SidebarNode | null>,
      href?: string,
      icon?: typeof Home,
    ): SidebarNestedGroup | null => {
      const visibleChildren = compact(children);
      if (visibleChildren.length === 0) return null;
      return { type: "group", id, label, href, icon, children: visibleChildren };
    };
    const topNested = (
      id: string,
      label: string,
      children: Array<SidebarNode | null>,
      href: string,
      icon: typeof Home,
    ): SidebarTopGroup | null => {
      const group = nested(id, label, children, href, icon);
      if (!group) return null;
      return { id: group.id, label: group.label, href, icon, children: group.children };
    };
    const mainModuleGroups = compact<SidebarTopGroup>([
      topNested(
        "module-project-management",
        "Project Management",
        [
          navLeaf("RA Bills", "ra_bills", "/ra-bills"),
          navActionLeaf("RA Bills Form", "ra_bill_forms", "add", "/forms/pilot/ra-bills"),
          navLeaf("Debit Notes", "debit_notes", "/debit-notes"),
          navLeaf("Credit Notes", "credit_notes", "/credit-notes"),
          navLeaf("Approvals", "ra_approval", "/approvals"),
        ],
        "/modules/project-management",
        FileText,
      ),
      topNested(
        "module-store-management",
        "Store Management",
        [
          navLeaf("Material Indent", "purchase_requisitions", "/purchase/requisitions"),
          navLeaf("Indent Approval", "purchase_requisition_approval", "/purchase/requisitions/approvals"),
          navLeaf("Purchase Order Tracking", "procurement_goods_receipts", "/store/goods-receipts"),
          navLeaf("Inventory", "procurement_inventory", "/store/inventory"),
        ],
        "/modules/store-management",
        Package,
      ),
      topNested(
        "module-hr",
        "Human Resources",
        [
          ...CUSTOMER_HR_NAVIGATION
            .filter((card) => ["hr_employees", "reimbursements", "hr_attendance", "hr_attendance_register", "hr_attendance_approval"].includes(card.moduleCode))
            .map((card) => navLeaf(card.title, card.moduleCode, card.href)),
          nested("hr-muster", "Muster", [
            canViewAnyMusterModule() && showLabourWorkspace ? { type: "leaf", label: "Attendance Workspace", moduleCode: "labour_workspace", href: "/labour" } : null,
            ...CUSTOMER_HR_NAVIGATION
              .filter((card) => ["labour_workers", "labour_attendance", "labour_site_in", "labour_engineer_daily", "labour_daily_submission"].includes(card.moduleCode))
              .map((card) => navLeaf(card.title, card.moduleCode, card.href)),
          ]),
        ],
        "/modules/hr",
        UsersRound,
      ),
      topNested(
        "module-purchase",
        "Purchase",
        [
          navLeaf("Purchase Queue", "procurement_purchase_queue", "/purchase/queue"),
          navLeaf("Purchase Orders", "procurement_purchase_orders", "/purchase/purchase-orders"),
          navActionLeaf("Purchase Order Approval", "procurement_purchase_orders", "approve", "/purchase/purchase-order-approvals"),
          navLeaf("Work Orders", "work_orders", "/work-orders"),
          navActionLeaf("Work Order Forms", "work_order_forms", "add", "/forms/work-orders"),
          navLeaf("Work Order Approval", "wo_approval", "/approvals/work-orders"),
        ],
        "/modules/purchase",
        ShoppingCart,
      ),
      topNested(
        "module-accounts",
        "Accounts / Finance",
        [
          navLeaf("Invoices", "invoices", "/invoices"),
          navLeaf("ITC Review", "itc_claims", "/invoices/itc"),
          navLeaf("Payments", "payments", "/payments"),
        ],
        "/modules/accounts",
        Building2,
      ),
    ]);

    const administrationChildren = compact<SidebarNode>(
      access?.roleCodes?.includes("platform_owner")
        ? PLATFORM_OWNER_DESTINATIONS.map((destination) => ({
            type: "leaf" as const,
            label: destination.label,
            moduleCode: destination.moduleCode,
            href: destination.route,
          }))
        : [
            navLeaf("Organizations", "organizations", "/organizations"),
            navLeaf("Users", "users", "/admin/users"),
            navLeaf("Roles", "roles", "/admin/roles"),
            navLeaf("Permissions", "permissions", "/admin/permissions"),
          ],
    );

    const settingsChildren = compact<SidebarNode>([
      nested("settings-masters", "Masters", [
        navLeaf("Companies", "companies", "/companies"),
        navLeaf("Vendors", "vendors", "/vendors"),
        navLeaf("Sites", "sites", "/sites"),
        navLeaf("Departments", "hr_departments", "/hr/departments"),
        navLeaf("Designations", "hr_designations", "/hr/designations"),
        navLeaf("Labour Categories", "labour_trades", "/labour/trades"),
        navLeaf("Item / Material Master", "procurement_items", "/settings/items"),
        navLeaf("Work Order Item Master", "procurement_items", "/work-orders/item-masters"),
        navLeaf("Bank Accounts", "company_bank_accounts", "/company-bank-accounts"),
        navLeaf("GST Registration Master", "procurement_gst_billing_delivery_master", "/settings/purchase-order-masters/gst-registrations"),
        navLeaf("Billing / Delivery Addresses", "procurement_gst_billing_delivery_master", "/settings/purchase-order-masters?master=billing-delivery"),
        navLeaf("PO Terms & Conditions", "procurement_po_terms_master", "/settings/purchase-order-masters"),
        navLeaf("PO Templates", "procurement_purchase_orders", "/settings/purchase-order-masters/po-templates"),
        navLeaf("Site Contact Master", "procurement_site_contact_master", "/settings/purchase-order-masters/site-contacts"),
        navLeaf("Letterhead Master", "procurement_letterhead_master", "/settings/purchase-order-masters/letterheads"),
      ]),
      nested("settings-policies", "Policies", [
        navLeaf("Employee Attendance Policy", "hr_employee_attendance_policy", "/settings/policies/employee-attendance"),
        navLeaf("Labour Attendance Policy", "labour_muster_configuration", "/labour/configuration"),
        navLeaf("Indent Approval Policy", "purchase_requisition_approval_configuration", "/purchase/requisitions/configuration"),
      ]),
      navLeaf("Change Password", "settings_password", "/settings/password"),
    ]);

    const systemItems = compact<SidebarTopGroup>([
      { id: "module-reports", label: "Reports", href: "/reports", icon: BarChart3 },
      settingsChildren.length > 0 ? { id: "module-settings", label: "Settings", href: "/modules/settings", icon: Settings, activeChildren: settingsChildren } : null,
      topNested(
        "module-administration",
        "Administration",
        administrationChildren,
        "/modules/administration",
        Settings,
      ),
    ]);

    const mainItems: SidebarTopGroup[] = compact([
      globalAccess || canViewModule("dashboard")
        ? { id: "dashboard", label: "Dashboard", href: dashboardHref, icon: Home }
        : null,
      ...mainModuleGroups,
    ]);

    return compact<SidebarSection>([
      mainItems.length > 0 ? { id: "main", label: "MAIN", items: mainItems } : null,
      systemItems.length > 0 ? { id: "system", label: "SYSTEM", items: systemItems } : null,
    ]);
  }, [canViewAnyMusterModule, canViewModule, dashboardHref, globalAccess, navLeaf, placeholder, showLabourWorkspace]);

  const sidebarTree = useMemo(
    () => sidebarSections.flatMap((section) => section.items),
    [sidebarSections],
  );

  const activeTopGroup = useMemo(() => {
    const findActiveLeaf = (
      children: Array<SidebarNode | SidebarTopGroup> | undefined,
    ): { top: string | null; nested: string[] } | null => {
      if (!children) return null;

      for (const child of children) {
        if (!("type" in child)) {
          if (isActiveHref(pathname, child.href)) {
            return { top: null, nested: [] };
          }
          const nestedActive = findActiveLeaf(child.children) || findActiveLeaf(child.activeChildren);
          if (nestedActive) {
            return { top: null, nested: [child.id, ...nestedActive.nested] };
          }
          continue;
        }
        if (child.type === "leaf" && pathname.startsWith(child.href)) {
          return { top: null, nested: [] };
        }
        if (child.type === "group") {
          if (child.href && isActiveHref(pathname, child.href)) {
            return { top: null, nested: [child.id] };
          }
          const nestedActive = findActiveLeaf(child.children);
          if (nestedActive) {
            return { top: null, nested: [child.id, ...nestedActive.nested] };
          }
        }
      }

      return null;
    };

    for (const group of sidebarTree) {
      const groupHrefActive = group.href === "/" ? pathname === "/" : pathname.startsWith(group.href);

      if (groupHrefActive) {
        return { id: group.id, nested: [] };
      }

      const childActive = findActiveLeaf(group.children) || findActiveLeaf(group.activeChildren);
      if (childActive) {
        return { id: group.id, nested: childActive.nested };
      }
    }

    return null;
  }, [pathname, sidebarTree]);

  useEffect(() => {
    if (!activeTopGroup) return;
    setExpandedTopGroup(String(activeTopGroup.id));
    if (activeTopGroup.nested.length > 0) {
      setExpandedNestedGroups((previous) => {
        const next = new Set(previous);
        activeTopGroup.nested.forEach((id) => next.add(id));
        persistExpandedGroups(next);
        return next;
      });
    }
  }, [activeTopGroup]);

  useEffect(() => {
    try {
      setSidebarCollapsed(window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true");
    } catch {
      setSidebarCollapsed(false);
    }

    try {
      const savedExpandedGroups = JSON.parse(window.localStorage.getItem(SIDEBAR_EXPANDED_GROUPS_STORAGE_KEY) || "[]");
      if (Array.isArray(savedExpandedGroups)) {
        setExpandedNestedGroups((previous) => {
          const next = new Set(previous);
          savedExpandedGroups
            .filter((value) => typeof value === "string")
            .forEach((value) => next.add(value));
          return next;
        });
      }
    } catch {
      // Keep any active-route expansion already applied.
    }
  }, []);

  useEffect(() => subscribeSelectedLabourContext(setLabourContext), []);
  useEffect(() => subscribeLabourWorkspaceSummary(setLabourWorkspace), []);

  useEffect(() => {
    if (!user || accessLoading) return;
    const canLoadWorkspace = canViewAnyMusterModule();
    if (!canLoadWorkspace) {
      writeLabourWorkspaceSummary({ pairs: [], attendance_systems: [] });
      writeSelectedLabourContext(null);
      return;
    }
    let cancelled = false;
    async function loadLabourWorkspace() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        const response = await fetch("/api/labour/lookups?purpose=labour_workspace", {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const payload = await response.json().catch(() => ({}));
        if (cancelled || !response.ok) return;
        const pairs = Array.isArray(payload.company_site_pairs) ? payload.company_site_pairs : [];
        const summary: LabourWorkspaceSummary = {
          pairs: pairs.map((pair: any) => ({
            organization_id: String(pair.organization_id || ""),
            company_id: String(pair.company_id || ""),
            site_id: String(pair.site_id || ""),
            attendance_system: pair.attendance_system || "unconfigured",
            company_name: pair.company_name || null,
            site_name: pair.site_name || null,
            site_code: pair.site_code || null,
          })).filter((pair: any) => pair.organization_id && pair.company_id && pair.site_id),
          attendance_systems: Array.from(new Set(pairs.map((pair: any) => pair.attendance_system).filter((value: any): value is LabourWorkspaceSummary["attendance_systems"][number] => value === "standard" || value === "site_in_engineer" || value === "unconfigured"))),
        };
        writeLabourWorkspaceSummary(summary);
        const current = readSelectedLabourContext();
        const currentPair = selectedLabourContextIsValid(current, summary)
          ? summary.pairs.find((pair) => pair.organization_id === current?.organization_id && pair.company_id === current?.company_id && pair.site_id === current?.site_id)
          : null;
        if (currentPair) {
          writeSelectedLabourContext({
            organization_id: currentPair.organization_id,
            company_id: currentPair.company_id,
            site_id: currentPair.site_id,
            attendance_system: currentPair.attendance_system,
          });
        } else {
          writeSelectedLabourContext(null);
        }
      } catch {
        // Navigation keeps the last valid in-session state when the refresh fails.
      }
    }
    loadLabourWorkspace();
    return () => {
      cancelled = true;
    };
  }, [accessLoading, canViewAnyMusterModule, user]);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage failures; the visual toggle should still work for this session.
      }
      return next;
    });
  }, []);

  const loadNotificationCounts = useCallback(async () => {
    if (notificationRequestRef.current) return notificationRequestRef.current;
    const request = (async () => {
    try {
      setNotificationCountsLoading(true);
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        return;
      }

      const response = await fetch("/api/notifications/counts", {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const counts = await response.json();

      if (!response.ok) {
        throw new Error(counts.error || "Failed to load notification counts.");
      }

      setNotificationCounts({
        pendingWorkOrders: counts.pendingWorkOrders || 0,
        pendingRaBills: counts.pendingRaBills || 0,
        pendingDebitNotes: counts.pendingDebitNotes || 0,
        pendingItcReview: counts.pendingItcReview || 0,
        pendingInvoiceApprovals: counts.pendingInvoiceApprovals || 0,
        totalVendors: counts.totalVendors || 0,
        panAadhaarPending: counts.panAadhaarPending || 0,
        blockedVendors: counts.blockedVendors || 0,
        inactiveVendors: counts.inactiveVendors || 0,
        employeeAttendanceSentBack: counts.employeeAttendanceSentBack || 0,
        labourAttendanceSentBack: counts.labourAttendanceSentBack || 0,
      });
      setNotificationCountsLoaded(true);
    } catch (error) {
      console.error("Notification count load failed:", error);
    } finally {
      setNotificationCountsLoading(false);
    }
    })();
    notificationRequestRef.current = request;
    try {
      await request;
    } finally {
      notificationRequestRef.current = null;
    }
  }, []);


  useEffect(() => {
    if (!user || accessLoading) return;
    const timer = window.setTimeout(() => {
      loadNotificationCounts();
    }, 0);
    const interval = window.setInterval(() => {
      loadNotificationCounts();
    }, 60000);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [accessLoading, loadNotificationCounts, user]);

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    const pageKeyByPath: Record<string, string> = {
      "/": "dashboard",
      "/purchase/requisitions": "purchase_requisitions_register",
      "/purchase/requisitions/approvals": "purchase_requisition_approval",
      "/purchase/material-approvals": "procurement_material_approvals_register",
      "/settings/items": "item_master",
      "/work-orders": "work_orders_register",
      "/ra-bills": "ra_bills_register",
      "/invoices": "invoices_register",
      "/payments": "payments_register",
      "/debit-notes": "debit_notes_register",
      "/vendors": "vendors_register",
      "/hr/employees": "employees_register",
      "/labour": "labour_workspace",
      "/labour/workers": "labour_workers_register",
      "/labour/workers/new": "labour_registration",
      "/labour/workers/import": "labour_import",
      "/labour/attendance/daily": "labour_attendance",
      "/hr/attendance/daily": "employee_attendance",
      "/hr/attendance/monthly": "hr_attendance_register",
      "/organizations": "organizations",
      "/companies": "companies",
      "/sites": "sites",
      "/admin/users": "users",
      "/admin/roles": "roles",
      "/reports": "reports",
      "/settings": "settings",
      "/forms/work-orders": "pilot_work_orders_register",
      "/forms/pilot/ra-bills": "pilot_ra_bills_register",
      "/forms/pilot/ra-bills/new": "pilot_ra_bill_create",
    };
    const pageKey = pageKeyByPath[pathname] ||
      (pathname.startsWith("/forms/pilot/ra-bills/") ? "pilot_ra_bill_detail" :
          pathname.startsWith("/work-orders/") || pathname.startsWith("/forms/work-orders/") ? "work_order_detail" :
            pathname.startsWith("/ra-bills/") ? "ra_bill_detail" :
              pathname.startsWith("/forms/pilot/ra-bills/") ? "pilot_ra_bill_detail" : null);
    if (pageKey) recordClientAuditEvent({ eventType: "view_page", entityType: "page", pageKey, source: "app_shell" });
  }, [pathname]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileSidebarOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileSidebarOpen]);

  const notificationCountsContextValue = useMemo(
    () => ({
      counts: notificationCounts,
      loading: notificationCountsLoading,
      loaded: notificationCountsLoaded,
      refresh: loadNotificationCounts,
    }),
    [loadNotificationCounts, notificationCounts, notificationCountsLoaded, notificationCountsLoading],
  );

  if (brandingStatus === "loading") {
    return (
      <TenantBrandingContext.Provider value={brandingContextValue}>
        <div className="flex min-h-screen bg-slate-100" aria-busy="true">
          <aside className="hidden w-[240px] shrink-0 bg-[#07111f] p-6 lg:block"><div className="h-[76px] rounded-xl bg-white/10" /><div className="mt-10 space-y-3">{Array.from({ length: 7 }).map((_, index) => <div key={index} className="h-11 animate-pulse rounded-lg bg-white/10" />)}</div></aside>
          <main className="min-w-0 flex-1"><div className="h-[73px] border-b border-slate-200 bg-white" /><div className="space-y-6 p-8"><div className="h-10 w-72 animate-pulse rounded bg-slate-200" /><div className="h-5 w-96 animate-pulse rounded bg-slate-200" /><div className="grid gap-5 md:grid-cols-3"><div className="h-40 animate-pulse rounded-xl bg-white" /><div className="h-40 animate-pulse rounded-xl bg-white" /><div className="h-40 animate-pulse rounded-xl bg-white" /></div></div></main>
        </div>
      </TenantBrandingContext.Provider>
    );
  }

  if (brandingStatus === "unavailable") {
    return (
      <TenantBrandingContext.Provider value={brandingContextValue}>
        <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
          <section className="max-w-lg rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
            <h1 className="text-xl font-semibold text-slate-950">Workspace unavailable</h1>
            <p className="mt-2 text-sm text-slate-600">This hostname is not configured for an active SiteQube workspace. Use a registered organization hostname and try again.</p>
          </section>
        </main>
      </TenantBrandingContext.Provider>
    );
  }

  const sidebarContent = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={`mb-7 flex items-center gap-2 ${compactSidebar ? "justify-center px-0" : "px-2"}`}>
        <Link
          href={dashboardHref}
          className={`min-w-0 ${compactSidebar ? "tenant-primary-bg grid h-11 w-11 place-items-center rounded-xl shadow-lg" : "block"}`}
          onClick={() => setMobileSidebarOpen(false)}
          title={compactSidebar ? branding.organizationName : undefined}
        >
          {compactSidebar ? (
            branding.logoUrl ? (
              <img src={branding.logoUrl} alt={`${branding.organizationName} logo`} className="h-7 w-7 object-contain" />
            ) : (
              <Building2 className="h-5 w-5 text-white/85" aria-hidden="true" />
            )
          ) : (
            <>
              <h1 className="truncate text-xl font-bold tracking-tight text-white">{branding.organizationName}</h1>
              <p className="mt-1 text-sm font-medium text-slate-400">Powered by SiteQube</p>
            </>
          )}
        </Link>
      </div>

      <nav className="min-h-0 flex-1 space-y-6 overflow-y-auto overflow-x-hidden pr-1">
        {accessLoading && sidebarTree.length === 0
          ? Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-11 animate-pulse rounded-lg bg-white/10"
              />
            ))
          : sidebarSections.map((section) => (
              <div key={section.id} className="space-y-1.5">
                {!compactSidebar && (
                  <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                    {section.label}
                  </p>
                )}
                {section.items.map((group) => (
                  <SidebarTopItem
                    key={group.id}
                    group={group}
                    pathname={pathname}
                    expandedTopGroup={expandedTopGroup}
                    expandedNestedGroups={expandedNestedGroups}
                    compact={compactSidebar}
                    onToggleTop={(groupId) =>
                      setExpandedTopGroup((current) => (current === groupId ? null : groupId))
                    }
                    onToggleNested={(groupId) =>
                      setExpandedNestedGroups((current) => {
                        const next = new Set(current);
                        if (next.has(groupId)) {
                          next.delete(groupId);
                        } else {
                          next.add(groupId);
                        }
                        persistExpandedGroups(next);
                        return next;
                      })
                    }
                    onNavigate={() => setMobileSidebarOpen(false)}
                  />
                ))}
              </div>
            ))}
      </nav>

      <div className={`mt-5 border-t border-white/10 pt-4 ${compactSidebar ? "space-y-3" : "space-y-4"}`}>
        <div
          className={`rounded-xl bg-white/[0.06] text-slate-300 shadow-inner shadow-white/[0.02] ${compactSidebar ? "grid h-11 place-items-center" : "px-3 py-3"}`}
          title={compactSidebar ? "Need Help? Contact Support" : undefined}
        >
          {compactSidebar ? (
            <LifeBuoy className="h-5 w-5" />
          ) : (
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#1d4ed8]/25 text-blue-200">
                <LifeBuoy className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">Need Help?</p>
                <p className="text-xs font-medium text-slate-400">Contact Support</p>
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          className={`hidden h-10 w-full shrink-0 items-center rounded-lg text-sm font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white lg:flex ${compactSidebar ? "justify-center px-0" : "justify-between px-3"}`}
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {!compactSidebar && <span>Collapse</span>}
          {sidebarCollapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
        </button>
      </div>
    </div>
  );

  return (
    <TenantBrandingContext.Provider value={brandingContextValue}>
    <NotificationCountsProvider value={notificationCountsContextValue}>
    <div className="min-h-screen overflow-x-hidden bg-[#f3f6f8]" style={tenantThemeStyle}>
      {mobileSidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <aside
        id="mobile-navigation"
        className={`fixed left-0 top-0 z-50 flex h-[100dvh] w-[min(82vw,280px)] flex-col overflow-y-auto bg-[#07111f] px-4 py-6 text-white shadow-2xl shadow-slate-950/30 transition-[width,transform] duration-200 ease-out lg:z-40 lg:h-screen lg:translate-x-0 lg:px-4 lg:py-8 ${
          sidebarCollapsed ? "lg:w-[72px]" : "lg:w-[240px]"
        } ${
          mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="mb-3 flex items-center justify-end lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-white/70 transition hover:bg-white/10 hover:text-white"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {sidebarContent}
      </aside>

      <main className={`min-h-screen min-w-0 transition-[padding] duration-200 ${sidebarCollapsed ? "lg:pl-[72px]" : "lg:pl-[240px]"}`}>
        <header className="sticky top-0 z-30 flex h-16 items-center overflow-hidden border-b border-[#d7dde3] bg-[#fbf9fa] px-3 sm:px-5 lg:h-[72px] lg:px-10">
          <div className="flex h-full w-full min-w-0 items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-700 transition hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
              aria-controls="mobile-navigation"
              aria-expanded={mobileSidebarOpen}
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex min-w-0 items-center gap-2 sm:gap-4 lg:gap-5">
              <NotificationCenter workflowCounts={notificationCounts} />
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 transition hover:bg-slate-100"
                aria-label="Refresh"
              >
                <RefreshCcw className="h-5 w-5" />
              </button>
              <div className="hidden h-8 w-px bg-slate-300 md:block" />
              <div className="min-w-0">
                <UserHeader />
              </div>
            </div>
          </div>
        </header>

        <div className="min-w-0">{children}</div>
      </main>
      {canViewModule("chat") && <FloatingChatLauncher />}
    </div>
    </NotificationCountsProvider>
    </TenantBrandingContext.Provider>
  );
}

function isActiveHref(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function persistExpandedGroups(groups: Set<string>) {
  try {
    window.localStorage.setItem(SIDEBAR_EXPANDED_GROUPS_STORAGE_KEY, JSON.stringify(Array.from(groups)));
  } catch {
    // Expanded navigation state is a convenience; keep the live UI working if storage is unavailable.
  }
}

function SidebarTopItem({
  group,
  pathname,
  expandedTopGroup,
  expandedNestedGroups,
  compact,
  onToggleTop,
  onToggleNested,
  onNavigate,
}: {
  group: SidebarTopGroup;
  pathname: string;
  expandedTopGroup: string | null;
  expandedNestedGroups: Set<string>;
  compact: boolean;
  onToggleTop: (groupId: string) => void;
  onToggleNested: (groupId: string) => void;
  onNavigate: () => void;
}) {
  const Icon = group.icon;
  const hasChildren = (group.children || []).length > 0;
  const expanded = expandedTopGroup === group.id;
  const active =
    isActiveHref(pathname, group.href) ||
    hasActiveChild(group.children, pathname) ||
    hasActiveChild(group.activeChildren, pathname);

  return (
    <div>
      <div
        className={`flex min-h-11 items-center rounded-lg text-[13px] font-bold transition-colors duration-200 ${compact ? "justify-center" : ""} ${
          active ? "tenant-primary-bg shadow-sm" : "text-slate-300 hover:bg-white/[0.08] hover:text-white"
        }`}
        title={compact ? group.label : undefined}
      >
        {hasChildren ? (
          <>
            <Link
              href={group.href}
              onClick={onNavigate}
              className={`flex min-h-11 min-w-0 items-center gap-2.5 px-2.5 ${compact ? "justify-center px-0" : "flex-1 rounded-l-lg"}`}
            >
              <Icon className={`h-5 w-5 shrink-0 ${active ? "text-white" : "text-slate-400"}`} />
              {!compact && <span className="min-w-0 flex-1 whitespace-normal leading-4">{group.label}</span>}
            </Link>
            {!compact && (
              <button
                type="button"
                onClick={() => onToggleTop(String(group.id))}
                className="flex min-h-11 w-9 shrink-0 items-center justify-center rounded-r-lg"
                aria-label={`${expanded ? "Collapse" : "Expand"} ${group.label}`}
                aria-expanded={expanded}
              >
                <ChevronDown className={`h-4 w-4 shrink-0 transition ${expanded ? "rotate-180" : ""}`} />
              </button>
            )}
          </>
        ) : (
          <Link
            href={group.href}
            onClick={onNavigate}
            className={`flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 ${compact ? "justify-center px-0" : ""}`}
          >
            <Icon className={`h-5 w-5 shrink-0 ${active ? "text-white" : "text-slate-400"}`} />
            {!compact && <span className="min-w-0 whitespace-normal leading-4">{group.label}</span>}
          </Link>
        )}
      </div>

      {hasChildren && !compact && (
        <div
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
            expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
          }`}
        >
          <div className="ml-4 mt-1 min-h-0 overflow-hidden border-l border-white/10 pl-3">
            <div className="space-y-1 py-1">
          {group.children?.map((child) => (
            <SidebarChildItem
              key={`${child.type}-${child.label}`}
              child={child}
              pathname={pathname}
              expandedNestedGroups={expandedNestedGroups}
              compact={compact}
              onToggleNested={onToggleNested}
              onNavigate={onNavigate}
            />
          ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SidebarChildItem({
  child,
  pathname,
  expandedNestedGroups,
  compact,
  onToggleNested,
  onNavigate,
}: {
  child: SidebarLeaf | SidebarNestedGroup | SidebarPlaceholder;
  pathname: string;
  expandedNestedGroups: Set<string>;
  compact: boolean;
  onToggleNested: (groupId: string) => void;
  onNavigate: () => void;
}) {
  if (child.type === "placeholder") {
    return (
      <div className="rounded-lg px-2 py-2 text-xs font-semibold leading-4 text-slate-500">
        {child.label}
      </div>
    );
  }

  if (child.type === "leaf") {
    const active = isActiveHref(pathname, child.href);
    return (
      <Link
        href={child.href}
        onClick={onNavigate}
        className={`block rounded-lg px-2 py-2 text-xs font-semibold leading-4 transition-colors duration-200 ${
          active ? "tenant-primary-soft text-white" : "text-slate-400 hover:bg-white/[0.08] hover:text-white"
        }`}
      >
        {child.label}
      </Link>
    );
  }

  const expanded = expandedNestedGroups.has(child.id);
  const active = (child.href ? isActiveHref(pathname, child.href) : false) || hasActiveChild(child.children, pathname);
  const Icon = child.icon;

  return (
    <div>
      <div
        className={`flex min-h-9 items-center rounded-lg text-xs font-bold leading-4 transition-colors duration-200 ${
          active ? "tenant-primary-soft text-white" : "text-slate-400 hover:bg-white/[0.08] hover:text-white"
        }`}
      >
        {child.href ? (
          <Link
            href={child.href}
            onClick={onNavigate}
            className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-l-lg px-2"
          >
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            <span className="min-w-0 flex-1">{child.label}</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => onToggleNested(child.id)}
            className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-l-lg px-2 text-left"
            aria-expanded={expanded}
          >
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            <span className="min-w-0 flex-1">{child.label}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onToggleNested(child.id)}
          className="flex min-h-9 w-8 shrink-0 items-center justify-center rounded-r-lg"
          aria-label={`${expanded ? "Collapse" : "Expand"} ${child.label}`}
          aria-expanded={expanded}
        >
          <ChevronDown className={`h-3.5 w-3.5 transition ${expanded ? "rotate-180" : ""}`} />
        </button>
      </div>
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="ml-3 mt-1 min-h-0 overflow-hidden border-l border-white/10 pl-2">
          <div className="space-y-1 py-1">
            {child.children.map((nestedChild) => (
              <SidebarChildItem
                key={`${nestedChild.type}-${nestedChild.label}`}
                child={nestedChild}
                pathname={pathname}
                expandedNestedGroups={expandedNestedGroups}
                compact={compact}
                onToggleNested={onToggleNested}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function hasActiveChild(
  children: Array<SidebarNode | SidebarTopGroup> | undefined,
  pathname: string,
): boolean {
  return (children || []).some((child) => {
    if (!("type" in child)) {
      return isActiveHref(pathname, child.href) || hasActiveChild(child.children, pathname) || hasActiveChild(child.activeChildren, pathname);
    }
    if (child.type === "leaf") return isActiveHref(pathname, child.href);
    if (child.type === "group") return (child.href ? isActiveHref(pathname, child.href) : false) || hasActiveChild(child.children, pathname);
    return false;
  });
}
