import { NextResponse } from "next/server";
import { ATTENDANCE_STATUSES, attendanceRowKey, datesForMonth, normalizeIsoDate } from "@/lib/hr/attendance";
import {
  adminClient,
  ensurePeriod,
  jsonError,
  loadAttendanceRows,
  loadEligibleEmployees,
  loadEmployeeAttendanceLookups,
  loadEmployeeAttendancePolicyForScope,
  parseMonthlyParams,
  requireAttendanceRegisterView,
  validateCompanySiteScope,
} from "../_shared";

export async function GET(request: Request) {
  try {
    const auth = await requireAttendanceRegisterView(request);
    if ("response" in auth) return auth.response;

    const params = parseMonthlyParams(request.url);
    if ("error" in params) return jsonError(String(params.error), 400);

    const admin = adminClient();
    const monthDates = datesForMonth(params.month);
    const lookup = params.companyId ? null : await loadEmployeeAttendanceLookups(admin, auth);
    const companyIds = params.companyId ? [params.companyId] : Array.from(new Set((lookup?.pairs || []).filter((pair: any) => pair.site_id === params.siteId).map((pair: any) => pair.company_id)));
    if (!companyIds.length) return jsonError("No permitted companies are available for the selected site.", 403);
    const scopes = await Promise.all(companyIds.map((companyId) => validateCompanySiteScope(admin, auth, companyId, params.siteId)));
    const rejectedScope = scopes.find((scope) => "response" in scope);
    if (rejectedScope && "response" in rejectedScope) return rejectedScope.response;
    const organizationId = (scopes[0] as any).organizationId;
    const companyResults = await Promise.all(companyIds.map(async (companyId) => {
      const [attendanceRows, period, dayLocks, policy] = await Promise.all([
        loadAttendanceRows(admin, { organizationId, companyId, siteId: params.siteId, startDate: monthDates[0], endDate: monthDates[monthDates.length - 1] }),
        ensurePeriod(admin, auth, { organizationId, companyId, siteId: params.siteId, month: params.month }),
        admin.from("employee_attendance_day_locks").select("*").eq("organization_id", organizationId).eq("company_id", companyId).eq("site_id", params.siteId).gte("attendance_date", monthDates[0]).lte("attendance_date", monthDates[monthDates.length - 1]).eq("is_locked", true),
        loadEmployeeAttendancePolicyForScope(admin, { organizationId, siteId: params.siteId }),
      ]);
      if (dayLocks.error) throw dayLocks.error;
      const employees = await loadEligibleEmployees(admin, { organizationId, companyId, siteId: params.siteId, startDate: monthDates[0], endDate: monthDates[monthDates.length - 1] }, {
        historicalEmployeeIds: attendanceRows.map((row: any) => row.employee_id),
      });
      return { employees, attendanceRows, period, dayLocks: dayLocks.data || [], policy };
    }));
    const employees = Array.from(new Map(
      companyResults
        .flatMap((item) => item.employees)
        .map((employee: any) => [employee.id, employee]),
    ).values());
    const attendanceRows = companyResults.flatMap((item) => item.attendanceRows);
    const employeeById = new Map(employees.map((employee: any) => [employee.id, employee]));
    const missingEmployeeIds = Array.from(new Set(attendanceRows.map((row: any) => row.employee_id).filter((id: any) => id && !employeeById.has(id))));
    if (missingEmployeeIds.length > 0) {
      const historicalEmployees = await admin
        .from("hr_employees")
        .select("id, employee_code, employee_name, department_id, designation_id, date_of_joining, date_of_exit, status, company_id, site_id")
        .eq("organization_id", organizationId)
        .in("id", missingEmployeeIds)
        .in("company_id", companyIds)
        .eq("site_id", params.siteId);
      if (historicalEmployees.error) throw historicalEmployees.error;
      for (const employee of historicalEmployees.data || []) {
        if (!employeeById.has(employee.id)) {
          employeeById.set(employee.id, employee);
          employees.push(employee);
        }
      }
    }
    const periods = companyResults.map((item) => item.period).filter(Boolean);
    const dayLocks = companyResults.flatMap((item) => item.dayLocks);
    const period = periods[0] || null;
    const policy = companyResults.find((item) => item.policy)?.policy || null;
    const attendanceMap = new Map<string, any>();
    for (const row of attendanceRows) {
      const key = attendanceRowKey(row.employee_id, normalizeIsoDate(row.attendance_date) || row.attendance_date);
      const existing = attendanceMap.get(key);
      if (!existing || [row.updated_at, row.created_at, row.id].filter(Boolean).join("|") > [existing.updated_at, existing.created_at, existing.id].filter(Boolean).join("|")) {
        attendanceMap.set(key, row);
      }
    }
    const rows = employees.map((employee: any) => {
      const dayStatuses = monthDates.map((date) => attendanceMap.get(attendanceRowKey(employee.id, date))?.status || null);
      const employeeSummary = ATTENDANCE_STATUSES.reduce((acc: any, status) => {
        acc[status] = dayStatuses.filter((dayStatus) => dayStatus === status).length;
        return acc;
      }, {});
      employeeSummary.total_recorded = dayStatuses.filter(Boolean).length;
      employeeSummary.missing = Math.max(0, monthDates.length - employeeSummary.total_recorded);
      return {
        employee,
        days: monthDates.map((date) => attendanceMap.get(attendanceRowKey(employee.id, date)) || null),
        summary: employeeSummary,
      };
    });

    const summary = ATTENDANCE_STATUSES.reduce((acc: any, status) => {
      acc[status] = attendanceRows.filter((row: any) => row.status === status).length;
      return acc;
    }, {});
    summary.total_recorded = attendanceRows.length;
    summary.missing = Math.max(0, employees.length * monthDates.length - attendanceRows.length);

    return NextResponse.json({
      month: params.month,
      dates: monthDates,
      employees,
      rows,
      attendance: attendanceRows,
      day_locks: dayLocks,
      period,
      periods,
      policy,
      summary,
    });
  } catch (error: any) {
    return jsonError(error.message || "Failed to load monthly attendance.", 500);
  }
}
