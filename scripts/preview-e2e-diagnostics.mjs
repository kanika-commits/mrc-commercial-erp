export function responseError(result) {
  const body = result.body;
  if (!body || typeof body !== "object" || ArrayBuffer.isView(body)) return `HTTP ${result.response.status}`;
  const error = body.error && typeof body.error === "object" ? body.error : body;
  const fields = ["code", "message", "details", "hint"]
    .filter((key) => error[key] !== undefined && error[key] !== null && error[key] !== "")
    .map((key) => `${key}=${typeof error[key] === "string" ? error[key] : JSON.stringify(error[key])}`);
  return `HTTP ${result.response.status}${fields.length ? `; ${fields.join("; ")}` : ""}`;
}
