"use client";

/**
 * src/app/(dashboard)/audit-log/page.tsx
 *
 * Audit Log — unified admin activity feed.
 *
 * URL state strategy:
 *   - All filters (including date/time) are stored in the URL so the view
 *     survives refresh and can be shared.
 *   - Date/time values are stored in the URL as UTC ISO strings so a shared
 *     URL refers to the same absolute instant regardless of recipient timezone.
 *   - React state (filters.from / filters.to) stores datetime-local strings
 *     ("YYYY-MM-DDTHH:mm") for direct use by <input type="datetime-local">.
 *   - Conversions:
 *       localToISO  — datetime-local → UTC ISO (for URL storage and API)
 *       isoToLocal  — UTC ISO → datetime-local (for restoring from URL)
 *
 * Render loop prevention:
 *   A selfReplace ref flags when the URL change was caused by our own
 *   router.replace. The searchParams sync effect skips state updates for
 *   self-triggered URL changes, preventing the feedback loop:
 *     state change → router.replace → searchParams change → state change → ...
 *
 * Authorization: ADMIN only. Enforced by middleware + x-user-id header.
 */

import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import {
  useRouter,
  useSearchParams,
  usePathname,
} from "next/navigation";
import { ShieldCheck, Loader2, AlertCircle } from "lucide-react";

import AuditLogFilters, {
  type AuditFilters,
  EMPTY_FILTERS,
} from "@/components/audit-log/AuditLogFilters";
import AuditLogTable, {
  type AuditLogRow,
} from "@/components/audit-log/AuditLogTable";

// ── Datetime conversion helpers ───────────────────────────────────────────────

/**
 * Convert a datetime-local string ("2025-07-11T09:14") to a UTC ISO 8601
 * string. new Date() treats the input as local browser time, so the resulting
 * ISO string reflects the correct UTC instant.
 */
function localToISO(local: string): string {
  return new Date(local).toISOString();
}

/**
 * Convert a UTC ISO 8601 string to the "YYYY-MM-DDTHH:mm" format required
 * by <input type="datetime-local">.
 *
 * Uses local-time getters (getFullYear, getMonth, etc.) — NOT toISOString() —
 * so the input displays the time in the browser's local timezone, matching
 * what the user originally entered.
 */
function isoToLocal(iso: string): string {
  const d   = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    d.getFullYear()      + "-" +
    pad(d.getMonth() + 1) + "-" +
    pad(d.getDate())      + "T" +
    pad(d.getHours())     + ":" +
    pad(d.getMinutes())
  );
}

// ── URL serialisation helpers ─────────────────────────────────────────────────

/**
 * Build React state (AuditFilters) from URL search params.
 * Date values in the URL are UTC ISO strings; convert to datetime-local
 * so the input controls render correctly.
 */
function filtersFromParams(params: URLSearchParams): AuditFilters {
  const rawFrom = params.get("from") ?? "";
  const rawTo   = params.get("to")   ?? "";
  return {
    termId:      params.get("termId")      ?? "",
    sessionId:   params.get("sessionId")   ?? "",
    entityType:  params.get("entityType")  ?? "",
    action:      params.get("action")      ?? "",
    performedBy: params.get("performedBy") ?? "",
    // ISO values from the URL → datetime-local for the input.
    from: rawFrom ? isoToLocal(rawFrom) : "",
    to:   rawTo   ? isoToLocal(rawTo)   : "",
  };
}

/**
 * Build URL query params from the current React filter state.
 * Date values in state are datetime-local; convert to UTC ISO for the URL
 * so shared URLs are timezone-independent.
 */
function filtersToParams(
  filters: AuditFilters,
  page: number,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (filters.termId)      out.termId      = filters.termId;
  if (filters.sessionId)   out.sessionId   = filters.sessionId;
  if (filters.entityType)  out.entityType  = filters.entityType;
  if (filters.action)      out.action      = filters.action;
  if (filters.performedBy) out.performedBy = filters.performedBy;
  // datetime-local → UTC ISO for URL storage.
  if (filters.from) out.from = localToISO(filters.from);
  if (filters.to)   out.to   = localToISO(filters.to);
  if (page > 1)     out.page = String(page);
  return out;
}

function isFiltersActive(f: AuditFilters): boolean {
  return Object.values(f).some((v) => v !== "");
}

// ── Auth helper ───────────────────────────────────────────────────────────────

// Defined outside the component because it reads from browser globals on each
// call (no stale closure risk) and is not passed as a prop to child components.
function getAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
  const token = match ? match[2] : "";
  const role  = localStorage.getItem("role") || "ADMIN";
  return {
    "Content-Type": "application/json",
    Authorization:  `Bearer ${token}`,
    "x-user-role":  role,
  };
}

// ── Constants ─────────────────────────────────────────────────────────────────

const PAGE_SIZE = 50;

// ── Page ─────────────────────────────────────────────────────────────────────

export default function AuditLogPage() {
  const router       = useRouter();
  const pathname     = usePathname();
  const searchParams = useSearchParams();

  // Initialise from URL on first render.
  const [filters, setFilters] = useState<AuditFilters>(() =>
    filtersFromParams(searchParams),
  );
  const [page, setPage] = useState<number>(() => {
    const p = parseInt(searchParams.get("page") ?? "1", 10);
    return isNaN(p) || p < 1 ? 1 : p;
  });

  const [rows,       setRows]       = useState<AuditLogRow[]>([]);
  const [total,      setTotal]      = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState<string | null>(null);

  // Tracks expanded row IDs so expansion survives same-page re-renders.
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  // Prevents the searchParams sync effect from re-applying state that we
  // ourselves just wrote to the URL via router.replace.
  const selfReplaceRef = useRef(false);
  const debounceRef    = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Fetch ────────────────────────────────────────────────────────────────────

  const fetchAuditLog = useCallback(
    async (currentFilters: AuditFilters, currentPage: number) => {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      if (currentFilters.termId)      params.set("termId",      currentFilters.termId);
      if (currentFilters.sessionId)   params.set("sessionId",   currentFilters.sessionId);
      if (currentFilters.entityType)  params.set("entityType",  currentFilters.entityType);
      if (currentFilters.action)      params.set("action",      currentFilters.action);
      if (currentFilters.performedBy) params.set("performedBy", currentFilters.performedBy);
      // State holds datetime-local; API expects UTC ISO.
      if (currentFilters.from) params.set("from", localToISO(currentFilters.from));
      if (currentFilters.to)   params.set("to",   localToISO(currentFilters.to));
      params.set("page",     String(currentPage));
      params.set("pageSize", String(PAGE_SIZE));

      try {
        const res  = await fetch(`/api/audit-log?${params.toString()}`, {
          headers: getAuthHeaders(),
        });
        const json = await res.json() as Record<string, unknown>;

        if (!json.success) {
          const msg = typeof json.message === "string"
            ? json.message
            : "Failed to load audit log.";
          setError(msg);
          setRows([]);
          return;
        }

        // Defensive: verify shape before accessing nested fields.
        const data = json.data as Record<string, unknown> | undefined;
        if (
          !data ||
          !Array.isArray(data.items) ||
          typeof data.total      !== "number" ||
          typeof data.totalPages !== "number"
        ) {
          setError("Unexpected response format from the server.");
          setRows([]);
          return;
        }

        setRows(data.items as AuditLogRow[]);
        setTotal(data.total);
        setTotalPages(data.totalPages);
      } catch {
        setError("Network error. Please try again.");
        setRows([]);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // ── Sync state when URL changes due to external navigation ───────────────────
  // (browser back/forward, shared URL opened in browser)
  // Skipped when the URL change was caused by our own router.replace.
  useEffect(() => {
    if (selfReplaceRef.current) {
      selfReplaceRef.current = false;
      return;
    }
    setFilters(filtersFromParams(searchParams));
    const p = parseInt(searchParams.get("page") ?? "1", 10);
    setPage(isNaN(p) || p < 1 ? 1 : p);
    // Clear expanded state when navigating to a different URL externally.
    setExpandedIds(new Set());
  }, [searchParams]);

  // ── Debounced URL update + fetch ─────────────────────────────────────────────
  // Both router.replace and the API call are gated by the same 300 ms debounce
  // so rapid filter typing produces at most one URL write and one API call.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      // Flag that the upcoming URL change is self-triggered so the sync
      // effect above does not re-apply state from the URL we just wrote.
      selfReplaceRef.current = true;
      const paramMap = filtersToParams(filters, page);
      const qs       = new URLSearchParams(paramMap).toString();
      router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
      void fetchAuditLog(filters, page);
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [filters, page, fetchAuditLog, router, pathname]);

  // ── Handlers ─────────────────────────────────────────────────────────────────

  function handleFilterChange(next: AuditFilters) {
    setFilters(next);
    setPage(1);
    setExpandedIds(new Set()); // new filter → different rows → clear expansion
  }

  function handleReset() {
    setFilters(EMPTY_FILTERS);
    setPage(1);
    setExpandedIds(new Set());
  }

  function handlePageChange(next: number) {
    setPage(next);
    setExpandedIds(new Set()); // new page → different rows → clear expansion
  }

  function handleToggleExpanded(logId: number) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(logId)) next.delete(logId);
      else next.add(logId);
      return next;
    });
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  const filtersActive = isFiltersActive(filters);

  return (
    <div className="min-h-screen bg-[#F8FAFF] p-6">
      <div className="max-w-7xl mx-auto space-y-5">

        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EEF5FF] flex items-center justify-center">
            <ShieldCheck size={18} className="text-[#3B96FF]" />
          </div>
          <div>
            <h1 className="text-[18px] font-bold text-gray-950">Audit Log</h1>
            <p className="text-[12px] text-gray-400 mt-0.5">
              Complete record of all administrative actions
            </p>
          </div>
        </div>

        <AuditLogFilters
          filters={filters}
          onChange={handleFilterChange}
          onReset={handleReset}
          isActive={filtersActive}
        />

        <div className="bg-white rounded-xl border border-gray-100
                        shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-5">
          {loading && (
            <div className="flex items-center justify-center h-32 text-gray-400">
              <Loader2 size={20} className="animate-spin mr-2" />
              <span className="text-[13px]">Loading audit events…</span>
            </div>
          )}

          {!loading && error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100">
              <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
              <span className="text-[12px] text-red-600">{error}</span>
            </div>
          )}

          {!loading && !error && (
            <AuditLogTable
              rows={rows}
              total={total}
              page={page}
              pageSize={PAGE_SIZE}
              totalPages={totalPages}
              filtersActive={filtersActive}
              expandedIds={expandedIds}
              onToggleExpanded={handleToggleExpanded}
              onPageChange={handlePageChange}
            />
          )}
        </div>
      </div>
    </div>
  );
}