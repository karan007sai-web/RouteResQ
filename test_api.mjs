import assert from "node:assert/strict";
import { apiFetch } from "./api.ts";
const second = await import("./api.ts?other-tab");
const original = globalThis.fetch;
try {
  globalThis.fetch = async (url, options) => ({url, ...options});
  const first = await apiFetch("state");
  const header = "X-RouteResQ-Session";
  const id = first.headers.get(header);
  assert.ok(id);
  assert.equal(first.cache, "no-store");
  for (const path of ["configure", "streets", "grid", "reset", "tick"]) {
    const request = await apiFetch(path, {method:"POST", headers:{"Content-Type":"application/json"}});
    assert.equal(request.url, "/api/" + path);
    assert.equal(request.headers.get(header), id);
    assert.equal(request.headers.get("Content-Type"), "application/json");
  }
  assert.notEqual((await second.apiFetch("state")).headers.get(header), id);
  console.log("Per-tab requests passed");
} finally {
  globalThis.fetch = original;
}
