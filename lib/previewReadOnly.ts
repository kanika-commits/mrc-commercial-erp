export const PREVIEW_READ_ONLY_FLAG = "SITEQUBE_PREVIEW_READ_ONLY";

export function previewReadOnlyEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env[PREVIEW_READ_ONLY_FLAG] === "true" && env.VERCEL_ENV === "preview";
}

export function previewReadOnlyBlocked(method: string) {
  return !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
}
