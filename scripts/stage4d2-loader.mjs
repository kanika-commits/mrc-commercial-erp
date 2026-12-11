const mocks = new Map([
  ["next/server", `export class NextResponse extends Response { static json(value, init = {}) { return new NextResponse(JSON.stringify(value), { ...init, headers: { "content-type": "application/json", ...(init.headers || {}) } }); } }`],
  ["@supabase/supabase-js", `export function createClient() { return globalThis.__stage4d2.db; }`],
  ["@/lib/serverPermissions", `export async function requirePermission() { return globalThis.__stage4d2.auth; } export async function requireAnyPermission() { return globalThis.__stage4d2.auth; }`],
  ["@/lib/serverTenantContext", `export async function resolveTenantContextForRequest(_admin, request, user) { const host = request.headers.get("host"); const tenant = globalThis.__stage4d2.hosts[host]; if (!tenant || tenant.userId !== user.id) return null; return { organizationId: tenant.organizationId, isPlatformOwner: false }; }`],
  ["@/lib/serverProcurementAccess", `export function adminClient() { return globalThis.__stage4d2.db; }`],
  ["@/app/api/approvals/_shared", `export function canAny() { return false; } export async function loadApprovalScope() { return { assignments: { companyIds: [], siteIds: [] } }; }`],
  ["@/lib/workOrderApprovedPdf.server", `export async function renderApprovedWorkOrderPdfById() { return new Uint8Array([37, 80, 68, 70]); }`],
  ["@/lib/workOrderPdfRenderer.server", `export async function loadWorkOrderLetterheadAssets() { return {}; } export async function renderWorkOrderPdf() { globalThis.__stage4d2.pdfOrganizationId = arguments[0]?.organization_id; return new Uint8Array([37, 80, 68, 70]); }`],
  ["@/lib/workOrderPdfPackage.server", `export async function addWorkOrderDraftWatermark(bytes) { return bytes; } export async function addWorkOrderPackagePageNumbers(bytes) { return bytes; }`],
  ["@/lib/platformOrganizationStorage", `export async function resolveWorkOrderStorage(_admin, organizationId) { globalThis.__stage4d2.storageOrganizationId = organizationId; return { mode: "legacy", config: null }; } export function assertOrganizationDocumentScope() {}`],
]);

export async function resolve(specifier, context, nextResolve) {
  if (mocks.has(specifier)) return { url: `data:text/javascript,${encodeURIComponent(mocks.get(specifier))}`, shortCircuit: true };
  return nextResolve(specifier, context);
}
