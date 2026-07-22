/**
 * src/lib/apiFetch.ts
 *
 * Shared authenticated fetch utility.
 *
 * Wraps the native fetch() API and automatically includes
 * credentials:"include" on every call so the browser sends the
 * HttpOnly session cookie without callers having to remember to
 * specify it.
 *
 * This is intentionally a thin convention enforcer — no retry logic,
 * no error transformation, no caching. Callers receive the raw
 * Response and handle errors exactly as they would with fetch().
 *
 * Usage:
 *   import { apiFetch } from "@/lib/apiFetch";
 *
 *   const res  = await apiFetch("/api/courses");
 *   const data = await res.json();
 *
 *   // With additional options (method, body, signal, etc.):
 *   const res = await apiFetch("/api/courses", {
 *     method: "POST",
 *     headers: { "Content-Type": "application/json" },
 *     body:    JSON.stringify(payload),
 *   });
 *
 * Note: credentials:"include" in the merged options below is redundant
 * with the forced value but harmless — the forced spread overwrites it.
 * Callers cannot accidentally disable cookie sending by passing their
 * own credentials option.
 */

export function apiFetch(
  url:      string,
  options?: RequestInit,
): Promise<Response> {
  return fetch(url, {
    ...options,
    credentials: "include",
  });
}