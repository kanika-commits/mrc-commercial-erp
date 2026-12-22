"use client";

import { useCallback, useEffect, useState } from "react";
import { getAllowedOrganizationIds } from "@/lib/clientOrganizationScope";
import { useAccessContext } from "@/components/AccessContext";
import type { HrDepartment, HrDesignation, HrEmployee, LookupOption } from "@/types/hr";
import { apiFetchWithToken, getAccessToken } from "./hrClient";

type HrLookupOptions = {
  includeEmployees?: boolean;
};

type LookupState = {
  companies: LookupOption[];
  sites: LookupOption[];
  departments: HrDepartment[];
  designations: HrDesignation[];
  employees: HrEmployee[];
};

const LOOKUP_CACHE_TTL_MS = 60 * 1000;
const lookupCache = new Map<string, { expiresAt: number; value: LookupState }>();

async function loadLookup<T>(label: string, request: Promise<T>): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const startedAt = Date.now();
  try {
    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("Request timed out after 10 seconds.")), 10_000);
    });
    const result: any = await Promise.race([request, timeout]);
    const rows = Object.values(result || {}).find((value: any) => Array.isArray(value));
    console.info("[hr_ui_lookup_result]", JSON.stringify({ label, outcome: "success", duration_ms: Date.now() - startedAt, result_count: Array.isArray(rows) ? rows.length : null }));
    return result;
  } catch (error: any) {
    const message = error?.message || "Request failed.";
    console.info("[hr_ui_lookup_result]", JSON.stringify({ label, outcome: "error", duration_ms: Date.now() - startedAt, error_type: error?.name || "Error" }));
    throw new Error(`${label} lookup failed: ${message}`);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export function useHrLookups(options: HrLookupOptions = {}) {
  const includeEmployees = options.includeEmployees ?? true;
  const { access, loading: accessLoading } = useAccessContext();
  const [companies, setCompanies] = useState<LookupOption[]>([]);
  const [sites, setSites] = useState<LookupOption[]>([]);
  const [departments, setDepartments] = useState<HrDepartment[]>([]);
  const [designations, setDesignations] = useState<HrDesignation[]>([]);
  const [employees, setEmployees] = useState<HrEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (accessLoading || !access) return;
    setLoading(true);
    setError("");
    try {
      const cacheKey = [
        access.user?.id || "anonymous",
        includeEmployees ? "with-employees" : "without-employees",
        access.organizations.join(","),
        access.companies.join(","),
        access.sites.join(","),
      ].join("|");
      const cached = lookupCache.get(cacheKey);

      if (cached && cached.expiresAt > Date.now()) {
        setCompanies(cached.value.companies);
        setSites(cached.value.sites);
        setDepartments(cached.value.departments);
        setDesignations(cached.value.designations);
        setEmployees(cached.value.employees);
        setLoading(false);
        return;
      }

      const token = await getAccessToken();
      const allowedOrganizationIds = getAllowedOrganizationIds(access) || [];
      const selectedOrganizationId = access.tenantContext?.scope === "organization"
        ? access.tenantContext.organizationId
        : allowedOrganizationIds.length === 1
          ? allowedOrganizationIds[0]
          : null;
      const organizationQuery = selectedOrganizationId
        ? `?organization_id=${encodeURIComponent(selectedOrganizationId)}`
        : "";
      const [companyResult, siteResult, departmentResult, designationResult, employeeResult] =
        await Promise.all([
          loadLookup("Companies", apiFetchWithToken(`/api/companies${organizationQuery ? `${organizationQuery}&purpose=employee_lookup` : "?purpose=employee_lookup"}`, token)),
          loadLookup("Sites", apiFetchWithToken(`/api/sites${organizationQuery ? `${organizationQuery}&purpose=employee_lookup` : "?purpose=employee_lookup"}`, token)),
          loadLookup("Departments", apiFetchWithToken(`/api/hr/departments?purpose=employee_lookup${organizationQuery ? `&organization_id=${encodeURIComponent(selectedOrganizationId!)}` : ""}`, token)),
          loadLookup("Designations", apiFetchWithToken(`/api/hr/designations?purpose=employee_lookup${organizationQuery ? `&organization_id=${encodeURIComponent(selectedOrganizationId!)}` : ""}`, token)),
          includeEmployees
            ? loadLookup("Employees", apiFetchWithToken(`/api/hr/employees?lookup=1&status=active${organizationQuery ? `&organization_id=${encodeURIComponent(selectedOrganizationId!)}` : ""}`, token))
            : Promise.resolve({ employees: [] }),
        ]);

      const companyRows = companyResult.companies || [];
      const siteRows = access.sites.length > 0
        ? (siteResult.sites || []).filter((site: any) => access.sites.includes(site.id))
        : (siteResult.sites || []);

      const nextCompanies = companyRows.map((company: any) => ({
          id: company.id,
          label: `${company.company_name}${company.company_code ? ` (${company.company_code})` : ""}`,
        }));
      const nextSites = siteRows.map((site: any) => ({
          id: site.id,
          label: `${site.site_name}${site.site_code ? ` (${site.site_code})` : ""}`,
          meta: site.company_id,
        }));
      const nextDepartments = departmentResult.departments || [];
      const nextDesignations = designationResult.designations || [];
      const nextEmployees = employeeResult.employees || [];

      const nextValue = {
        companies: nextCompanies,
        sites: nextSites,
        departments: nextDepartments,
        designations: nextDesignations,
        employees: nextEmployees,
      };

      lookupCache.set(cacheKey, {
        expiresAt: Date.now() + LOOKUP_CACHE_TTL_MS,
        value: nextValue,
      });

      setCompanies(nextCompanies);
      setSites(nextSites);
      setDepartments(nextDepartments);
      setDesignations(nextDesignations);
      setEmployees(nextEmployees);
    } catch (err: any) {
      setError(err.message || "Failed to load HR lookup data.");
    } finally {
      setLoading(false);
    }
  }, [access, accessLoading, includeEmployees]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    companies,
    sites,
    departments,
    designations,
    employees,
    loading,
    error,
    reload: load,
  };
}
