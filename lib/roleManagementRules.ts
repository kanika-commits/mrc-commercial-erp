export function normalizeRoleName(value: unknown): string {
  return String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function isProtectedPlatformOwner(role: { role_code?: string | null; role_name?: string | null; is_system_role?: boolean | null }): boolean {
  return role.is_system_role === true ||
    String(role.role_code || "").trim().toLowerCase() === "platform_owner" ||
    normalizeRoleName(role.role_name) === "platform owner";
}

export function isDuplicateRoleName(candidate: unknown, existing: Array<{ role_name?: string | null }>): boolean {
  const normalized = normalizeRoleName(candidate);
  return Boolean(normalized) && existing.some((role) => normalizeRoleName(role.role_name) === normalized);
}
