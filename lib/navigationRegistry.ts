import {
  Activity,
  CalendarCheck,
  CheckCircle2,
  FileText,
  HardDrive,
  LayoutDashboard,
  Landmark,
  ReceiptText,
  Settings,
  ShieldCheck,
  UserRoundCog,
  Users,
  UsersRound,
} from "lucide-react";

export const PLATFORM_OWNER_DESTINATIONS = [
  { key: "tenant-platform", label: "Tenant Platform", moduleCode: "tenant_platform", route: "/platform", description: "Manage organizations, tenant access, modules and platform operations.", icon: LayoutDashboard, className: "from-violet-50 to-white border-violet-100 text-violet-700" },
  { key: "branding", label: "Tenant Branding", moduleCode: "tenant_branding", route: "/admin/branding", description: "Manage branding for an explicitly selected organization.", icon: Settings, className: "from-sky-50 to-white border-sky-100 text-sky-700" },
  { key: "onboarding", label: "Organizations", moduleCode: "organizations", route: "/organizations", description: "Manage organization-level setup.", icon: Landmark, className: "from-blue-50 to-white border-blue-100 text-blue-700" },
  { key: "users", label: "Users", moduleCode: "users", route: "/admin/users", description: "Manage ERP users and access.", icon: Users, className: "from-indigo-50 to-white border-indigo-100 text-indigo-700" },
  { key: "roles", label: "Roles", moduleCode: "roles", route: "/admin/roles", description: "Manage organization-scoped role templates.", icon: ShieldCheck, className: "from-purple-50 to-white border-purple-100 text-purple-700" },
  { key: "permissions", label: "Permissions", moduleCode: "permissions", route: "/admin/permissions", description: "Configure organization-scoped access permissions.", icon: Settings, className: "from-slate-50 to-white border-slate-200 text-slate-700" },
  { key: "activity", label: "System Activity", moduleCode: "system_activity", route: "/admin/activity", description: "Review platform activity, approvals and audit history.", icon: Activity, className: "from-slate-50 to-white border-slate-200 text-slate-700" },
  { key: "drive", label: "Organization Drive", moduleCode: "organization_drive", route: "/admin/organization-storage", description: "Manage explicit per-organization Drive connections and verification.", icon: HardDrive, className: "from-emerald-50 to-white border-emerald-100 text-emerald-700" },
] as const;

export const CUSTOMER_HR_NAVIGATION = [
  { title: "Employee Registration", description: "Manage employee profiles, assignments, departments, designations, documents and ERP access.", href: "/hr/employees", moduleCode: "hr_employees", icon: UsersRound, className: "from-amber-50 to-white border-amber-100 text-amber-700" },
  { title: "Employee Document Import", description: "Import employee document metadata and supporting files for the selected organization.", href: "/hr/employees/import-documents", moduleCode: "hr_employee_document_import", icon: FileText, className: "from-amber-50 to-white border-amber-100 text-amber-700" },
  { title: "HR Audit", description: "Review organization-scoped HR audit history and changes.", href: "/hr/employees", moduleCode: "hr_audit", icon: FileText, className: "from-slate-50 to-white border-slate-200 text-slate-700" },
  { title: "Reimbursements", description: "Create, review and track employee reimbursement claims.", href: "/hr/reimbursements", moduleCode: "reimbursements", icon: ReceiptText, className: "from-orange-50 to-white border-orange-100 text-orange-700" },
  { title: "Mark Attendance", description: "Enter daily staff attendance.", href: "/hr/attendance/daily", moduleCode: "hr_attendance", icon: CalendarCheck, className: "from-green-50 to-white border-green-100 text-green-700" },
  { title: "Attendance Register", description: "Review monthly day-wise attendance, totals and period status.", href: "/hr/attendance/monthly", moduleCode: "hr_attendance_register", icon: CalendarCheck, className: "from-green-50 to-white border-green-100 text-green-700" },
  { title: "Attendance Approval", description: "Review submitted employee attendance periods.", href: "/hr/attendance-approval", moduleCode: "hr_attendance_approval", icon: CheckCircle2, className: "from-green-50 to-white border-green-100 text-green-700" },
  { title: "Attendance Workspace", description: "Choose the active company and site, then open the configured labour workflow.", href: "/labour", moduleCode: "labour_workspace", icon: FileText, className: "from-amber-50 to-white border-amber-100 text-amber-700" },
  { title: "Labour Registration", description: "Register labourers for site muster and manage labour identity records.", href: "/labour/workers", moduleCode: "labour_workers", icon: UsersRound, className: "from-amber-50 to-white border-amber-100 text-amber-700" },
  { title: "Labour Attendance", description: "Enter standard labour attendance for configured sites.", href: "/labour/attendance/daily", moduleCode: "labour_attendance", icon: CalendarCheck, className: "from-green-50 to-white border-green-100 text-green-700" },
  { title: "Labour Approval", description: "Review labour approvals and monthly attendance submissions.", href: "/labour/approvals", moduleCode: "labour_daily_submission", icon: CheckCircle2, className: "from-green-50 to-white border-green-100 text-green-700" },
  { title: "Site-In", description: "Mark labourers arriving at site before daily work begins.", href: "/labour/site-in", moduleCode: "labour_site_in", icon: CalendarCheck, className: "from-amber-50 to-white border-amber-100 text-amber-700" },
  { title: "Engineer Daily Labour", description: "Mark assigned labour attendance, OT, bonus hours and daily work.", href: "/labour/engineer-daily", moduleCode: "labour_engineer_daily", icon: UserRoundCog, className: "from-amber-50 to-white border-amber-100 text-amber-700" },
] as const;
