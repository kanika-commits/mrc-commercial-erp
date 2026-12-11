export function assertRestrictedMultiTenantScriptDisabled(scriptName, argv = process.argv.slice(2)) {
  throw new Error(
    `${scriptName} is disabled in the multi-tenant clone. ` +
    "Use a reviewed tenant-scoped maintenance tool with operator authorization; " +
    "a caller-supplied organization ID is not sufficient authorization.",
  );
}
