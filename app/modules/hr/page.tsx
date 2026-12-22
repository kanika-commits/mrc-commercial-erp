"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useAccessContext } from "@/components/AccessContext";
import { can, hasEnabledModule } from "@/lib/accessControl";
import { CUSTOMER_HR_NAVIGATION } from "@/lib/navigationRegistry";
import {
  isLabourRouteAllowedForAttendanceSystem,
  labourWorkflowForNavigation,
  shouldShowLabourWorkspace,
  subscribeLabourWorkspaceSummary,
  subscribeSelectedLabourContext,
  type LabourWorkspaceSummary,
  type SelectedLabourContext,
} from "@/lib/labour/attendanceSystemContext";

const primaryModules = CUSTOMER_HR_NAVIGATION;

const directHrModuleCodes = new Set(["hr_employees", "reimbursements", "hr_attendance", "hr_attendance_register", "hr_attendance_approval"]);
const musterModuleCodes = new Set(["labour_workspace", "labour_workers", "labour_attendance", "labour_site_in", "labour_engineer_daily", "labour_daily_submission"]);

export default function HrLauncherPage() {
  const { access, loading } = useAccessContext();
  const [labourContext, setLabourContext] = useState<SelectedLabourContext | null>(null);
  const [labourWorkspace, setLabourWorkspace] = useState<LabourWorkspaceSummary>({ pairs: [], attendance_systems: [] });
  const permissions = access?.permissions || [];
  const tenantScoped = access?.tenantContext?.scope === "organization";
  const labourWorkflow = labourWorkflowForNavigation(labourContext, labourWorkspace);
  const global = !tenantScoped && Boolean(access?.isGlobalAccess || access?.roleCodes?.includes("platform_owner") || permissions.some((permission) => permission.allowed === true && permission.module_code === "*" && permission.action_code === "*"));
  const showLabourWorkspace = shouldShowLabourWorkspace(labourWorkspace, global);

  useEffect(() => subscribeSelectedLabourContext(setLabourContext), []);
  useEffect(() => subscribeLabourWorkspaceSummary(setLabourWorkspace), []);

  const visiblePrimaryModules = primaryModules.filter((card) => {
    if (card.moduleCode === "labour_workspace") {
      return showLabourWorkspace && (global ||
        (hasEnabledModule(access, "labour_workers") && can(permissions, "labour_workers", "view")) ||
        (hasEnabledModule(access, "labour_attendance") && can(permissions, "labour_attendance", "view")) ||
        (hasEnabledModule(access, "labour_daily_submission") && can(permissions, "labour_daily_submission", "view")) ||
        (hasEnabledModule(access, "labour_muster_configuration") && can(permissions, "labour_muster_configuration", "view")));
    }
    const entitled = global || hasEnabledModule(access, card.moduleCode) || can(permissions, card.moduleCode, "view") || can(permissions, card.moduleCode, "add") || can(permissions, card.moduleCode, "edit");
    if (!entitled) return false;
    if (card.moduleCode === "labour_daily_submission" && !global && !can(permissions, "labour_daily_submission", "view")) return false;
    if (card.moduleCode !== "labour_daily_submission" && !global && !can(permissions, card.moduleCode, "view")) return false;
    // Keep the authorized Attendance entry visible even before a site has a
    // workflow selection; the page provides the configuration/read-only state.
    if (card.moduleCode !== "labour_attendance" && !isLabourRouteAllowedForAttendanceSystem(card.moduleCode, labourWorkflow)) return false;
    if (card.moduleCode !== "labour_attendance" && !isLabourRouteAllowedForAttendanceSystem(card.href, labourWorkflow)) return false;
    return true;
  });
  const directHrModules = visiblePrimaryModules.filter((card) => directHrModuleCodes.has(card.moduleCode));
  const musterModules = visiblePrimaryModules.filter((card) => musterModuleCodes.has(card.moduleCode));

  if (loading && !access) return <p className="text-sm text-gray-500">Loading module...</p>;

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border bg-white p-5 shadow-sm">
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
          Module
        </p>
        <h1 className="text-2xl font-bold text-slate-950">Human Resources</h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage employee registration, attendance, reimbursement and labour workflows.
        </p>
      </div>

      {visiblePrimaryModules.length === 0 ? (
        <div className="rounded-2xl border bg-white p-6 text-sm text-slate-500 shadow-sm">
          No accessible pages found in this module.
        </div>
      ) : (
        <div className="space-y-5">
          {directHrModules.length > 0 && (
            <ModuleSection title="Human Resources" cards={directHrModules} />
          )}
          {musterModules.length > 0 && (
            <ModuleSection title="Muster" cards={musterModules} />
          )}
        </div>
      )}
    </section>
  );
}

function ModuleSection({
  title,
  cards,
}: {
  title: string;
  cards: Array<(typeof primaryModules)[number]>;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
        {title}
      </h2>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <ModuleCard key={`${card.moduleCode}-${card.href}`} card={card} />
        ))}
      </div>
    </section>
  );
}

function ModuleCard({ card }: { card: (typeof primaryModules)[number] }) {
  const Icon = card.icon;

  return (
    <Link key={card.href} href={card.href}>
      <div className={`group rounded-xl border bg-gradient-to-br p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${card.className}`}>
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-white/80 p-2 shadow-sm">
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-bold leading-5 text-slate-950">
                {card.title}
              </h2>
              <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 opacity-40 transition group-hover:translate-x-1 group-hover:opacity-100" />
            </div>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">
              {card.description}
            </p>
          </div>
        </div>
      </div>
    </Link>
  );
}
