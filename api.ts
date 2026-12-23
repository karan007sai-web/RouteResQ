// Per-document ID prevents duplicate tabs from advancing the same drive.
const driveId = crypto.randomUUID();

export function apiFetch(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set("X-RouteResQ-Session", driveId);
  return fetch("/api/" + path, { ...options, headers, cache: "no-store" });
}
