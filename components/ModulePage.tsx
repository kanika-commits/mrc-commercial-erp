"use client";

import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileText,
  Boxes,
  Landmark,
  ReceiptText,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useMemo } from "react";
import { useAccessContext } from "@/components/AccessContext";
import { can, hasEnabledModule as hasEnabledModuleFromAccess, hasGlobalAccess } from "@/lib/accessControl";
import { DEFAULT_MODULE_NAVIGATION } from "@/lib/defaultModuleNavigation";

type ModuleRow = {
  id: string;
  module_group: string;
  module_code: string;
  module_name: string;
  route: string;
  sort_order: number;
};

type ModulePageProps = {
  groupCode: string;
  title: string;
  description: string;
};

const pageMeta: Record<
  string,
  {
    icon: any;
    className: string;
    description: string;
  }
> = {
  organizations: {
    icon: Landmark,
    className: "from-blue-50 to-white border-blue-100 text-blue-700",
    description: "Manage organization-level setup.",
  },
  users: {
    icon: Users,
    className: "from-indigo-50 to-white border-indigo-100 text-indigo-700",
    description: "Manage ERP users and access.",
  },
  roles: {
    icon: ShieldCheck,
    className: "from-purple-50 to-white border-purple-100 text-purple-700",
    description: "Manage designation templates.",
  },
  permissions: {
    icon: Settings,
    className: "from-slate-50 to-white border-slate-200 text-slate-700",
    description: "Configure access permissions.",
  },
  tenant_branding: {
    icon: Settings,
    className: "from-sky-50 to-white border-sky-100 text-sky-700",
    description: "Customize organization branding.",
  },
  companies: {
    icon: Building2,
    className: "from-emerald-50 to-white border-emerald-100 text-emerald-700",
    description: "Manage company master data.",
  },
  sites: {
    icon: Landmark,
    className: "from-teal-50 to-white border-teal-100 text-teal-700",
    description: "Manage project sites.",
  },
  vendors: {
    icon: Users,
    className: "from-cyan-50 to-white border-cyan-100 text-cyan-700",
    description: "Manage contractors and suppliers.",
  },
  purchase_requisitions: {
    icon: FileText,
    className: "from-amber-50 to-white border-amber-100 text-amber-700",
    description: "Raise and track material requirements.",
  },
  purchase_requisition_approval: {
    icon: CheckCircle2,
    className: "from-green-50 to-white border-green-100 text-green-700",
    description: "Review submitted purchase requisitions.",
  },
  procurement_goods_receipts: {
    icon: FileCheck2,
    className: "from-emerald-50 to-white border-emerald-100 text-emerald-700",
    description: "Track approved Purchase Orders, material receipts, accepted quantities and pending balances.",
  },
  procurement_purchase_queue: {
    icon: FileText,
    className: "from-amber-50 to-white border-amber-100 text-amber-700",
    description: "Take up Billing Engineer-approved requirements for direct purchase.",
  },
  procurement_purchase_orders: {
    icon: FileText,
    className: "from-amber-50 to-white border-amber-100 text-amber-700",
    description: "Manage standard Purchase Order terms and conditions.",
  },
  procurement_gst_billing_delivery_master: {
    icon: ReceiptText,
    className: "from-cyan-50 to-white border-cyan-100 text-cyan-700",
    description: "Manage company GST/billing details and connected delivery locations.",
  },
  procurement_site_contact_master: {
    icon: Users,
    className: "from-teal-50 to-white border-teal-100 text-teal-700",
    description: "Manage site contact persons and delivery contacts.",
  },
  procurement_letterhead_master: {
    icon: FileText,
    className: "from-indigo-50 to-white border-indigo-100 text-indigo-700",
    description: "Manage company letterheads and versions.",
  },
  procurement_material_approvals: {
    icon: FileCheck2,
    className: "from-blue-50 to-white border-blue-100 text-blue-700",
    description: "Track preferred makes and client material approvals.",
  },
  work_orders: {
    icon: FileText,
    className: "from-amber-50 to-white border-amber-100 text-amber-700",
    description: "Create and manage work orders.",
  },
  work_order_forms: {
    icon: FileText,
    className: "from-sky-50 to-white border-sky-100 text-sky-700",
    description: "Create and manage Work Order Pilot forms.",
  },
  work_order_pdf_pilot: {
    icon: FileText,
    className: "from-sky-50 to-white border-sky-100 text-sky-700",
    description: "Create a Work Order using the structured form and preview its PDF.",
  },
  wo_approval: {
    icon: CheckCircle2,
    className: "from-green-50 to-white border-green-100 text-green-700",
    description: "Review and approve work orders.",
  },
  ra_bills: {
    icon: ReceiptText,
    className: "from-orange-50 to-white border-orange-100 text-orange-700",
    description: "Create and track RA bills.",
  },
  ra_approval: {
    icon: FileCheck2,
    className: "from-lime-50 to-white border-lime-100 text-lime-700",
    description: "Approve submitted RA bills.",
  },
  invoices: {
    icon: FileText,
    className: "from-rose-50 to-white border-rose-100 text-rose-700",
    description: "Upload and manage invoices.",
  },
  itc_claims: {
    icon: FileCheck2,
    className: "from-yellow-50 to-white border-yellow-100 text-yellow-700",
    description: "Review ITC claim status.",
  },
  payments: {
    icon: CreditCard,
    className: "from-blue-50 to-white border-blue-100 text-blue-700",
    description: "Record and track payments.",
  },
  debit_notes: {
    icon: ReceiptText,
    className: "from-red-50 to-white border-red-100 text-red-700",
    description: "Create and manage debit notes.",
  },
  reports: {
    icon: BarChart3,
    className: "from-violet-50 to-white border-violet-100 text-violet-700",
    description: "View reports and exports.",
  },
  hr_departments: {
    icon: Building2,
    className: "from-sky-50 to-white border-sky-100 text-sky-700",
    description: "Maintain department master records.",
  },
  hr_designations: {
    icon: Users,
    className: "from-indigo-50 to-white border-indigo-100 text-indigo-700",
    description: "Maintain designation master records.",
  },
  labour_workers: {
    icon: Users,
    className: "from-amber-50 to-white border-amber-100 text-amber-700",
    description: "Register labourers for site muster.",
  },
  labour_attendance: {
    icon: CheckCircle2,
    className: "from-green-50 to-white border-green-100 text-green-700",
    description: "Mark labour attendance.",
  },
  labour_trades: {
    icon: Users,
    className: "from-cyan-50 to-white border-cyan-100 text-cyan-700",
    description: "Maintain labour category masters.",
  },
  labour_attendance_policy: {
    icon: Settings,
    className: "from-slate-50 to-white border-slate-200 text-slate-700",
    description: "Configure Labour Attendance lock, overtime, entry and photo rules.",
  },
  labour_muster_configuration: {
    icon: Settings,
    className: "from-slate-50 to-white border-slate-200 text-slate-700",
    description: "Configure Labour Attendance workflow, lock rules and approval authorities.",
  },
  procurement_items: {
    icon: Boxes,
    className: "from-emerald-50 to-white border-emerald-100 text-emerald-700",
    description: "Maintain procurement item and material masters.",
  },
  settings_password: {
    icon: Settings,
    className: "from-slate-50 to-white border-slate-200 text-slate-700",
    description: "Change account password.",
  },
  purchase_requisition_approval_configuration: {
    icon: CheckCircle2,
    className: "from-green-50 to-white border-green-100 text-green-700",
    description: "Assign Indent approvers by company and site.",
  },
};

export default function ModulePage({
  groupCode,
  title,
  description,
}: ModulePageProps) {
  const { access, moduleNavigation, loading } = useAccessContext();
  const pages = useMemo(() => {
    const permissions = access?.permissions || [];
    const globalAccess = hasGlobalAccess(access) && access?.tenantContext?.scope !== "organization";
    const hasEnabledModule = (_access: typeof access, moduleCode: string) =>
      globalAccess || hasEnabledModuleFromAccess(_access, moduleCode) || can(permissions, moduleCode, "view");
    const effectiveNavigation =
      globalAccess && (moduleNavigation.groups || []).length === 0
        ? DEFAULT_MODULE_NAVIGATION
        : moduleNavigation;

    let moduleRows = ((effectiveNavigation.modules || []) as ModuleRow[])
      .filter((module: ModuleRow) => module.module_group === groupCode)
      .filter((module: ModuleRow) => !(groupCode === "purchase" && module.module_code === "purchase_requisition_approval_configuration"))
      .filter(
        (page: ModuleRow) =>
          globalAccess ||
          (hasEnabledModule(access, page.module_code) &&
            (page.module_code === "settings_password" ||
              can(permissions, page.module_code, "view"))),
      )
      .sort((first, second) => first.sort_order - second.sort_order);

    if (groupCode === "purchase" && (globalAccess || (hasEnabledModule(access, "procurement_purchase_orders") && can(permissions, "procurement_purchase_orders", "view"))) && !moduleRows.some((page) => page.route === "/purchase/purchase-orders")) {
      moduleRows.push({
        id: "purchase-purchase-orders",
        module_group: "purchase",
        module_code: "procurement_purchase_orders",
        module_name: "Purchase Orders",
        route: "/purchase/purchase-orders",
        sort_order: 40,
      });
      moduleRows.sort((first, second) => first.sort_order - second.sort_order);
    }
    if (groupCode === "purchase" && (globalAccess || (hasEnabledModule(access, "work_order_forms") && can(permissions, "work_order_forms", "view"))) && !moduleRows.some((page) => page.route === "/forms/work-orders")) {
      moduleRows.push({
        id: "purchase-work-order-forms",
        module_group: "purchase",
        module_code: "work_order_forms",
        module_name: "Work Order Forms",
        route: "/forms/work-orders",
        sort_order: 30.6,
      });
      moduleRows.sort((first, second) => first.sort_order - second.sort_order);
    }
    if (groupCode === "purchase" && (globalAccess || (hasEnabledModule(access, "procurement_purchase_orders") && can(permissions, "procurement_purchase_orders", "approve"))) && !moduleRows.some((page) => page.route === "/purchase/purchase-order-approvals")) {
      moduleRows.push({ id: "purchase-purchase-order-approvals", module_group: "purchase", module_code: "procurement_purchase_orders", module_name: "Purchase Order Approval", route: "/purchase/purchase-order-approvals", sort_order: 41 });
      moduleRows.sort((first, second) => first.sort_order - second.sort_order);
    }
    if (groupCode === "purchase" && (globalAccess || (hasEnabledModule(access, "wo_approval") && can(permissions, "wo_approval", "view"))) && !moduleRows.some((page) => page.route === "/approvals/work-orders")) {
      moduleRows.push({ id: "purchase-work-order-approval", module_group: "purchase", module_code: "wo_approval", module_name: "Work Order Approval", route: "/approvals/work-orders", sort_order: 42 });
      moduleRows.sort((first, second) => first.sort_order - second.sort_order);
    }
    if (groupCode === "store_management" && (globalAccess || (hasEnabledModule(access, "procurement_goods_receipts") && can(permissions, "procurement_goods_receipts", "view"))) && !moduleRows.some((page) => page.route === "/store/goods-receipts")) {
      moduleRows.push({ id: "store-goods-receipts", module_group: "store_management", module_code: "procurement_goods_receipts", module_name: "Purchase Order Tracking", route: "/store/goods-receipts", sort_order: 7 });
      moduleRows.sort((first, second) => first.sort_order - second.sort_order);
    }
    if (groupCode === "project_management" && (globalAccess || (hasEnabledModule(access, "ra_bills") && can(permissions, "ra_bills", "add")))) {
      const legacyRaBillForm = moduleRows.find((page) => page.module_name === "RA Bill Forms" || page.route === "/ra-bills/new");
      if (legacyRaBillForm) {
        legacyRaBillForm.module_name = "RA Bill Form";
        legacyRaBillForm.module_code = "ra_bill_forms";
        legacyRaBillForm.route = "/forms/pilot/ra-bills";
      }
    }
    if (groupCode === "project_management") {
      moduleRows = moduleRows.filter((page) => page.route !== "/forms/pilot/ra-bills" && page.module_name !== "RA Bills (Pilot)");
    }
    if (groupCode === "project_management" && (globalAccess || (hasEnabledModule(access, "ra_bill_forms") && can(permissions, "ra_bill_forms", "view"))) && !moduleRows.some((page) => page.route === "/forms/pilot/ra-bills")) {
      moduleRows.push({ id: "project-ra-bill-create", module_group: "project_management", module_code: "ra_bill_forms", module_name: "RA Bill Form", route: "/forms/pilot/ra-bills", sort_order: 3.5 });
      moduleRows.sort((first, second) => first.sort_order - second.sort_order);
    }
    if (groupCode === "project_management" && (globalAccess || (hasEnabledModule(access, "credit_notes") && can(permissions, "credit_notes", "view"))) && !moduleRows.some((page) => page.route === "/credit-notes")) {
      moduleRows.push({ id: "project-credit-notes", module_group: "project_management", module_code: "credit_notes", module_name: "Credit Notes", route: "/credit-notes", sort_order: 8.5 });
      moduleRows.sort((first, second) => first.sort_order - second.sort_order);
    }

    if (groupCode !== "settings") return moduleRows;

    let settingsRows = moduleRows;
    settingsRows = settingsRows.filter((page) => page.module_code !== "purchase_requisition_approval_configuration");
    settingsRows = settingsRows.filter((page) => ![
      "/settings/purchase-order-masters",
      "/settings/purchase-order-masters?master=billing-delivery",
      "/settings/purchase-order-masters/site-contacts",
      "/settings/purchase-order-masters/letterheads",
    ].includes(page.route));

    const settingsMasterCards = [
      globalAccess || (hasEnabledModule(access, "procurement_gst_billing_delivery_master") && can(permissions, "procurement_gst_billing_delivery_master", "view")) ? {
        id: "settings-gst-billing-delivery-master", module_group: "settings", module_code: "procurement_gst_billing_delivery_master", module_name: "Masters - GST / Billing & Delivery", route: "/settings/purchase-order-masters?master=billing-delivery", sort_order: 76,
      } : null,
      globalAccess || (hasEnabledModule(access, "procurement_site_contact_master") && can(permissions, "procurement_site_contact_master", "view")) ? {
        id: "settings-site-contact-master", module_group: "settings", module_code: "procurement_site_contact_master", module_name: "Masters - Site Contacts", route: "/settings/purchase-order-masters/site-contacts", sort_order: 77,
      } : null,
      globalAccess || (hasEnabledModule(access, "procurement_letterhead_master") && can(permissions, "procurement_letterhead_master", "view")) ? {
        id: "settings-letterhead-master", module_group: "settings", module_code: "procurement_letterhead_master", module_name: "Masters - Letterheads", route: "/settings/purchase-order-masters/letterheads", sort_order: 78,
      } : null,
      globalAccess || (hasEnabledModule(access, "procurement_items") && can(permissions, "procurement_items", "view")) ? {
        id: "settings-work-order-item-master", module_group: "settings", module_code: "procurement_items", module_name: "Masters - Work Order Item Master", route: "/work-orders/item-masters", sort_order: 79,
      } : null,
      globalAccess || (hasEnabledModule(access, "procurement_po_terms_master") && can(permissions, "procurement_po_terms_master", "view")) ? {
        id: "settings-po-terms-conditions", module_group: "settings", module_code: "procurement_po_terms_master", module_name: "Masters - PO & WO Terms & Conditions", route: "/settings/purchase-order-masters", sort_order: 79,
      } : null,
    ].filter(Boolean) as ModuleRow[];
    settingsRows = [
      ...settingsRows,
      ...settingsMasterCards,
    ];
    if ((globalAccess || (hasEnabledModule(access, "purchase_requisition_approval_configuration") && can(permissions, "purchase_requisition_approval_configuration", "view"))) && !settingsRows.some((page) => page.module_code === "purchase_requisition_approval_configuration")) {
      settingsRows.push({ id: "settings-indent-approval-policy", module_group: "settings", module_code: "purchase_requisition_approval_configuration", module_name: "Indent Approval Policy", route: "/purchase/requisitions/configuration", sort_order: 95 });
    }
    if (!globalAccess && !(hasEnabledModule(access, "hr_employee_attendance_policy") && can(permissions, "hr_employee_attendance_policy", "view"))) {
      return settingsRows.sort((first, second) => first.sort_order - second.sort_order);
    }

    const hasEmployeeAttendancePolicy = settingsRows.some(
      (page) => page.route === "/settings/policies/employee-attendance",
    );
    const hasPurchaseOrderMasters = settingsRows.some(
      (page) => page.route === "/settings/purchase-order-masters",
    );
    const additionalRows = [];
    if (!hasEmployeeAttendancePolicy) {
      additionalRows.push({
        id: "settings-employee-attendance-policy",
        module_group: "settings",
        module_code: "hr_employee_attendance_policy",
        module_name: "Employee Attendance Policy",
        route: "/settings/policies/employee-attendance",
        sort_order: 8,
      });
    }
    if ((globalAccess || (hasEnabledModule(access, "labour_attendance_unlock") && can(permissions, "labour_attendance_unlock", "approve"))) && !settingsRows.some((page) => page.route === "/settings/policies/attendance-date-access")) {
      additionalRows.push({
        id: "settings-attendance-date-access",
        module_group: "settings",
        module_code: "labour_attendance_unlock",
        module_name: "Attendance Date Access",
        route: "/settings/policies/attendance-date-access",
        sort_order: 9.5,
      });
    }
    if ((globalAccess || (hasEnabledModule(access, "procurement_po_terms_master") && can(permissions, "procurement_po_terms_master", "view"))) && !hasPurchaseOrderMasters) {
      additionalRows.push({
        id: "settings-po-terms-conditions",
        module_group: "settings",
        module_code: "procurement_po_terms_master",
        module_name: "Masters - PO & WO Terms & Conditions",
        route: "/settings/purchase-order-masters",
        sort_order: 79,
      });
    }
    return [...settingsRows, ...additionalRows].sort((first, second) => first.sort_order - second.sort_order);
  }, [access, groupCode, moduleNavigation]);

  // Keep the authorized snapshot visible while AuthGuard revalidates in the
  // background. Only show the blocking loader on the first access resolution.
  if (loading && !access) {
    return <p className="text-sm text-gray-500">Loading module...</p>;
  }

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border bg-white p-5 shadow-sm">
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
          Module
        </p>
        <h1 className="text-2xl font-bold text-slate-950">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      </div>

      {pages.length === 0 ? (
        <div className="rounded-2xl border bg-white p-6 text-sm text-slate-500 shadow-sm">
          No pages are available in this section yet.
        </div>
      ) : groupCode === "settings" ? (
        <SettingsSections pages={pages} />
      ) : (
        <CompactPageGrid pages={pages} />
      )}
    </section>
  );
}

function CompactPageGrid({ pages }: { pages: ModuleRow[] }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {pages.map((page) => (
        <ModulePageCard key={page.id} page={page} />
      ))}
    </div>
  );
}

function SettingsSections({ pages }: { pages: ModuleRow[] }) {
  const sections = [
    {
      title: "Masters",
      codes: ["companies", "vendors", "sites", "hr_departments", "hr_designations", "labour_trades", "procurement_items", "company_bank_accounts", "procurement_gst_billing_delivery_master", "procurement_site_contact_master", "procurement_letterhead_master", "procurement_po_terms_master"],
    },
    {
      title: "Policies",
      codes: ["hr_employee_attendance_policy", "labour_muster_configuration", "labour_attendance_unlock", "purchase_requisition_approval_configuration"],
    },
    {
      title: "Change Password",
      codes: ["settings_password"],
    },
  ];

  return (
    <div className="space-y-5">
      {sections.map((section) => {
        const sectionPages = pages.filter((page) => section.codes.includes(page.module_code));
        if (sectionPages.length === 0) return null;

        return (
          <section key={section.title} className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
              {section.title}
            </h2>
            <CompactPageGrid pages={sectionPages} />
          </section>
        );
      })}
    </div>
  );
}

function ModulePageCard({ page }: { page: ModuleRow }) {
  const metaKey =
    page.route === "/forms/work-orders"
      ? "work_order_forms"
      : page.route === "/hr/departments"
      ? "hr_departments"
      : page.route === "/hr/designations"
        ? "hr_designations"
        : page.module_code;
  const meta = pageMeta[metaKey] ?? {
    icon: FileText,
    className: "from-slate-50 to-white border-slate-200 text-slate-700",
    description: "Open module page.",
  };

  const Icon = meta.icon;

  return (
    <Link key={page.id} href={page.route}>
      <div
        className={`group rounded-xl border bg-gradient-to-br p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${meta.className}`}
      >
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-white/80 p-2 shadow-sm">
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-bold leading-5 text-slate-950">
                {page.module_name}
              </h2>
              <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 opacity-40 transition group-hover:translate-x-1 group-hover:opacity-100" />
            </div>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">
              {meta.description}
            </p>
          </div>
        </div>
      </div>
    </Link>
  );
}
