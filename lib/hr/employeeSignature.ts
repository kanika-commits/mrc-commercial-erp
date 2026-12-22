import { createPrivateStorageAdapter } from "@/lib/storage/privateStorage";

type AdminClient = any;

export type EmployeeSignatureBlock = {
  employeeId: string;
  userId: string | null;
  employeeName: string | null;
  employeeCode: string | null;
  designation: string | null;
  department: string | null;
  company: string | null;
  site: string | null;
  displayTitle: string | null;
  initials: string | null;
  signatureImageUrl: string | null;
  storageBucket: string | null;
  storageKey: string | null;
};

export async function getEmployeeSignatureBlock(
  admin: AdminClient,
  input: { employeeId?: string | null; userId?: string | null; organizationId?: string | null; signatureProfileId?: string | null; expiresIn?: number; includeSignedUrl?: boolean },
): Promise<EmployeeSignatureBlock | null> {
  let resolvedEmployeeId = input.employeeId || null;
  let linkedEmail: string | null = null;
  if (input.userId) {
    if (input.organizationId) {
      const { data: link, error: linkError } = await admin
        .from("hr_employee_user_links")
        .select("employee_id")
        .eq("organization_id", input.organizationId)
        .eq("user_id", input.userId)
        .maybeSingle();
      if (linkError && !["42P01", "PGRST205"].includes(linkError.code || "")) throw linkError;
      resolvedEmployeeId = link?.employee_id || resolvedEmployeeId;
    }
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("email")
      .eq("id", input.userId)
      .maybeSingle();
    if (profileError) throw profileError;
    linkedEmail = profile?.email || null;
  }
  let query = admin
    .from("hr_employees")
    .select("id, email, employee_code, employee_name, organization_id, company_id, site_id, department_id, designation_id")
    .neq("status", "deleted")
    .limit(1);

  if (resolvedEmployeeId) {
    query = query.eq("id", resolvedEmployeeId);
  } else if (linkedEmail) {
    query = query.eq("email", linkedEmail);
  } else {
    return null;
  }
  if (input.organizationId) query = query.eq("organization_id", input.organizationId);

  const { data: employee, error: employeeError } = await query.maybeSingle();
  if (employeeError) throw employeeError;
  if (!employee) return null;

  // Do not depend on optional PostgREST relationship names here. Older MRC
  // schemas have the same tenant-scoped foreign keys but not the relationship
  // names emitted by the newer schema cache. Resolve each lookup explicitly.
  const [companyResult, siteResult, departmentResult, designationResult] = await Promise.all([
    employee.company_id
      ? admin.from("companies").select("company_name").eq("id", employee.company_id).eq("organization_id", employee.organization_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    employee.site_id
      ? admin.from("sites").select("site_name").eq("id", employee.site_id).eq("organization_id", employee.organization_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    employee.department_id
      ? admin.from("hr_departments").select("department_name").eq("id", employee.department_id).eq("organization_id", employee.organization_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    employee.designation_id
      ? admin.from("hr_designations").select("designation_name").eq("id", employee.designation_id).eq("organization_id", employee.organization_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const lookupError = companyResult.error || siteResult.error || departmentResult.error || designationResult.error;
  if (lookupError) throw lookupError;

  let signatureQuery = admin
    .from("employee_signature_profiles")
    .select("id, storage_provider, storage_bucket, storage_key, initials, display_title, is_active")
    .eq("employee_id", employee.id)
    .eq("is_active", true);
  if (input.signatureProfileId) signatureQuery = signatureQuery.eq("id", input.signatureProfileId);
  const { data: signature, error: signatureError } = await signatureQuery.maybeSingle();

  if (signatureError) throw signatureError;

  let signatureImageUrl: string | null = null;
  if (input.includeSignedUrl !== false && signature?.storage_bucket && signature?.storage_key) {
    signatureImageUrl = await createPrivateStorageAdapter(admin).createSignedReadUrl({
      bucket: signature.storage_bucket,
      key: signature.storage_key,
      expiresIn: input.expiresIn || 60 * 10,
    });
  }

  return {
    employeeId: employee.id,
    userId: input.userId || null,
    employeeName: employee.employee_name || null,
    employeeCode: employee.employee_code || null,
    designation: designationResult.data?.designation_name || null,
    department: departmentResult.data?.department_name || null,
    company: companyResult.data?.company_name || null,
    site: siteResult.data?.site_name || null,
    displayTitle: signature?.display_title || null,
    initials: signature?.initials || null,
    signatureImageUrl,
    storageBucket: signature?.storage_bucket || null,
    storageKey: signature?.storage_key || null,
  };
}
