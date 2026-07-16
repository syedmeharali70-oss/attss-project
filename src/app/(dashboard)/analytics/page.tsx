"use client";

/**
 * src/app/(dashboard)/analytics/page.tsx
 *
 * Scheduler Analytics Dashboard — Phase 24B (with pagination, Phase 24B.1).
 *
 * Displays:
 *   - Four KPI cards (total sessions, published, avg fitness, avg duration)
 *   - Status distribution pill-row
 *   - Filter bar (preset + custom date range + term selector)
 *   - Sessions table with server-side sorting and pagination
 *   - CSV export (full dataset via dedicated endpoint) + Print Report
 *
 * URL state: filter, page, sortBy, sortDir all persisted in URL params.
 * selfReplaceRef prevents the searchParams sync effect from re-applying
 * state that we just wrote ourselves — avoids the state→URL→state loop.
 *
 * Authorization: ADMIN only. Enforced by middleware.
 */

import React, {
  useState, useEffect, useCallback, useRef, useMemo,
} from "react";
import {
  useRouter, useSearchParams, usePathname,
} from "next/navigation";
import {
  BarChart2, CheckCircle2, Clock, BrainCircuit, AlertCircle, Loader2,
} from "lucide-react";

import KpiCard                from "@/components/analytics/KpiCard";
import StatusDistribution, {
  type StatusCounts,
}                             from "@/components/analytics/StatusDistribution";
import AnalyticsFilters, {
  type AnalyticsFilterState,
  EMPTY_ANALYTICS_FILTERS,
}                             from "@/components/analytics/AnalyticsFilters";
import SessionsTable, {
  type AnalyticsSession,
  type SortKey,
  type SortDir,
}                             from "@/components/analytics/SessionsTable";
import SessionDetailDrawer    from "@/components/analytics/SessionDetailDrawer";
import ViolationBreakdownChart, {
  type ViolationTypeRow,
}                             from "@/components/analytics/ViolationBreakdownChart";
import { isoToLocal, localToISO } from "@/lib/analyticsDateHelpers";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Kpis {
  totalSessions:      number;
  publishedCount:     number;
  avgFitnessScore:    number | null;
  avgHardViolations:  number | null;
  avgSoftViolations:  number | null;
  avgDurationSeconds: number | null;
  perfectSchedules:   number;
  statusCounts:       StatusCounts;
}

interface AnalyticsData {
  kpis:               Kpis;
  sessions:           AnalyticsSession[];
  topViolationTypes:  ViolationTypeRow[];
}

interface Pagination {
  page:       number;
  pageSize:   number;
  totalCount: number;
  totalPages: number;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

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

// ── URL helpers ───────────────────────────────────────────────────────────────

function filtersFromParams(params: URLSearchParams): AnalyticsFilterState {
  const rawFrom = params.get("from") ?? "";
  const rawTo   = params.get("to")   ?? "";
  return {
    termId: params.get("termId") ?? "",
    preset: params.get("preset") ?? "",
    from:   rawFrom ? isoToLocal(rawFrom) : "",
    to:     rawTo   ? isoToLocal(rawTo)   : "",
  };
}

function buildQueryParams(
  f: AnalyticsFilterState,
  page: number,
  sortBy: SortKey,
  sortDir: SortDir,
): URLSearchParams {
  const p = new URLSearchParams();
  if (f.termId) p.set("termId", f.termId);
  if (f.preset) p.set("preset", f.preset);
  if (f.from)   p.set("from",   localToISO(f.from));
  if (f.to)     p.set("to",     localToISO(f.to));
  if (page > 1)             p.set("page",    String(page));
  if (sortBy !== "createdAt") p.set("sortBy",  sortBy);
  if (sortDir !== "desc")     p.set("sortDir", sortDir);
  return p;
}

function isActive(f: AnalyticsFilterState): boolean {
  return Object.values(f).some((v) => v !== "");
}

// ── KPI formatters ────────────────────────────────────────────────────────────

function fmtScore(v: number | null): string | null {
  return v !== null ? v.toFixed(2) : null;
}

function fmtDuration(seconds: number | null): string | null {
  if (seconds === null) return null;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

const PAGE_SIZE = 25;

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const router       = useRouter();
  const pathname     = usePathname();
  const searchParams = useSearchParams();

  // Filter state
  const [filters, setFilters] = useState<AnalyticsFilterState>(() =>
    filtersFromParams(searchParams),
  );
  // Pagination state
  const [page,       setPage]       = useState<number>(() => {
    const p = parseInt(searchParams.get("page") ?? "1", 10);
    return isNaN(p) || p < 1 ? 1 : p;
  });
  // Sort state (server-side)
  const [sortBy,  setSortBy]  = useState<SortKey>(
    (searchParams.get("sortBy")  as SortKey | null) ?? "createdAt",
  );
  const [sortDir, setSortDir] = useState<SortDir>(
    (searchParams.get("sortDir") as SortDir | null) ?? "desc",
  );
  // Server-returned pagination metadata
  const [pagination, setPagination] = useState<Pagination>({
    page: 1, pageSize: PAGE_SIZE, totalCount: 0, totalPages: 1,
  });

  // Drawer state
  const [selectedSession, setSelectedSession] = useState<AnalyticsSession | null>(null);

  // Data state
  const [data,    setData]    = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  const selfReplaceRef = useRef(false);
  const debounceRef    = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Holds the AbortController for the in-flight fetch so we can cancel it
  // when a new request starts before the previous one completes.
  const abortRef       = useRef<AbortController | null>(null);

  // ── Fetch ────────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async (
    f: AnalyticsFilterState,
    currentPage: number,
    currentSortBy: SortKey,
    currentSortDir: SortDir,
  ) => {
    // Cancel any previous in-flight request before starting a new one.
    // This prevents a slow earlier response from overwriting the state
    // set by a faster later response.
    if (abortRef.current) abortRef.current.abort();
    const controller   = new AbortController();
    abortRef.current   = controller;

    setLoading(true);
    setError(null);

    const params = buildQueryParams(f, currentPage, currentSortBy, currentSortDir);
    params.set("pageSize", String(PAGE_SIZE));

    try {
      const res  = await fetch(`/api/analytics/sessions?${params}`, {
        headers: getAuthHeaders(),
        signal:  controller.signal,
      });
      const json = await res.json() as Record<string, unknown>;

      if (!json.success) {
        setError(typeof json.message === "string" ? json.message : "Failed to load analytics.");
        return;
      }
      const d = json.data as Record<string, unknown>;
      if (!d || !d.kpis || !Array.isArray(d.sessions)) {
        setError("Unexpected response format from the server.");
        return;
      }

      // Update pagination metadata from the server response.
      const p = d.pagination as Pagination | undefined;
      if (p && typeof p.page === "number") setPagination(p);

      setData({
        kpis:              d.kpis as Kpis,
        sessions:          d.sessions as AnalyticsSession[],
        topViolationTypes: Array.isArray(d.topViolationTypes)
          ? d.topViolationTypes as ViolationTypeRow[]
          : [],
      });
    } catch (err: unknown) {
      // AbortError is expected when a newer request cancels this one —
      // do not update error state so the UI keeps showing the last good data.
      if (err instanceof Error && err.name === "AbortError") return;
      setError("Network error. Please try again.");
    } finally {
      // Only clear the loading flag if this controller is still the active one
      // (i.e. it was not superseded by a newer request that already set a
      // new abortRef.current).
      if (abortRef.current === controller) setLoading(false);
    }
  }, []);

  // ── Auto-close drawer when selected session leaves the filtered dataset ────────
  // Fires whenever the sessions list updates (filter change, page change).
  // If the currently open session is not in the new list, close the drawer.
  useEffect(() => {
    if (!selectedSession) return;
    if (data && !data.sessions.some((s) => s.sessionId === selectedSession.sessionId)) {
      setSelectedSession(null);
    }
  }, [data, selectedSession]);

  // ── Sync state on external URL change (back/forward navigation) ──────────────

  useEffect(() => {
    if (selfReplaceRef.current) { selfReplaceRef.current = false; return; }
    setFilters(filtersFromParams(searchParams));
    const p = parseInt(searchParams.get("page") ?? "1", 10);
    setPage(isNaN(p) || p < 1 ? 1 : p);
    setSortBy((searchParams.get("sortBy")  as SortKey | null) ?? "createdAt");
    setSortDir((searchParams.get("sortDir") as SortDir | null) ?? "desc");
  }, [searchParams]);

  // ── Debounced URL update + fetch ─────────────────────────────────────────────

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      selfReplaceRef.current = true;
      const qs = buildQueryParams(filters, page, sortBy, sortDir).toString();
      router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
      void fetchData(filters, page, sortBy, sortDir);
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [filters, page, sortBy, sortDir, fetchData, router, pathname]);

  // ── Handlers ─────────────────────────────────────────────────────────────────

  function handleFilterChange(next: AnalyticsFilterState) {
    setFilters(next);
    setPage(1);
  }

  function handleReset() {
    setFilters(EMPTY_ANALYTICS_FILTERS);
    setPage(1);
    setSortBy("createdAt");
    setSortDir("desc");
  }

  function handleSort(key: SortKey) {
    if (key === sortBy) setSortDir((d) => d === "asc" ? "desc" : "asc");
    else { setSortBy(key); setSortDir("desc"); }
    setPage(1); // reset to first page on sort change
  }

  // ── Derived values ────────────────────────────────────────────────────────────

  const filtersActive = isActive(filters);

  // Term options derived from sessions already in state — no extra fetch.
  const termOptions = useMemo(() => {
    if (!data) return [];
    const seen = new Map<number, string>();
    for (const s of data.sessions) {
      if (!seen.has(s.termId)) seen.set(s.termId, s.termLabel);
    }
    return Array.from(seen.entries())
      .map(([termId, label]) => ({ termId, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [data]);

  // Export URL points to the dedicated endpoint — no page/pageSize params so
  // the full matching dataset is exported regardless of the current page.
  const exportUrl = (() => {
    const p = new URLSearchParams();
    if (filters.termId) p.set("termId", filters.termId);
    if (filters.preset) p.set("preset", filters.preset);
    if (filters.from)   p.set("from",   localToISO(filters.from));
    if (filters.to)     p.set("to",     localToISO(filters.to));
    if (sortBy !== "createdAt") p.set("sortBy",  sortBy);
    if (sortDir !== "desc")     p.set("sortDir", sortDir);
    const qs = p.toString();
    return `/api/analytics/sessions/export${qs ? `?${qs}` : ""}`;
  })();

  const kpis = data?.kpis;

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <>
      <style>{`
        @media print {
          .print\\:hidden { display: none !important; }
          body { background: white; }
          .analytics-kpi-grid { page-break-inside: avoid; }
          .analytics-table-section { page-break-inside: auto; }
          tr { page-break-inside: avoid; }
        }
      `}</style>

      <div className="min-h-screen bg-[#F8FAFF] p-6">
        <div className="max-w-7xl mx-auto space-y-5">

          {/* Page header */}
          <div className="flex items-center gap-3 print:hidden">
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FF] flex items-center justify-center">
              <BarChart2 size={18} className="text-[#3B96FF]" />
            </div>
            <div>
              <h1 className="text-[18px] font-bold text-gray-950">Scheduler Analytics</h1>
              <p className="text-[12px] text-gray-400 mt-0.5">
                Performance and quality metrics across all scheduling sessions
              </p>
            </div>
          </div>

          {/* Print header */}
          <div className="hidden print:block mb-4">
            <h1 className="text-[20px] font-bold text-gray-950">AUTTSS — Scheduler Analytics Report</h1>
            <p className="text-[12px] text-gray-400">Generated {new Date().toLocaleString()}</p>
          </div>

          {/* Filters */}
          <div className="print:hidden">
            <AnalyticsFilters
              filters={filters}
              termOptions={termOptions}
              onChange={handleFilterChange}
              onReset={handleReset}
              isActive={filtersActive}
            />
          </div>

          {/* Loading */}
          {loading && (
            <div className="flex items-center justify-center h-40 text-gray-400">
              <Loader2 size={20} className="animate-spin mr-2" />
              <span className="text-[13px]">Loading analytics…</span>
            </div>
          )}

          {/* Error */}
          {!loading && error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100">
              <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
              <span className="text-[12px] text-red-600">{error}</span>
            </div>
          )}

          {/* Dashboard content */}
          {!loading && !error && kpis && (
            <>
              {/* KPI cards */}
              <div className="analytics-kpi-grid grid grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard
                  label="Total Sessions"
                  value={kpis.totalSessions}
                  subLabel={`${kpis.statusCounts.failed} failed`}
                  icon={BrainCircuit}
                  iconBg="bg-[#EEF5FF]"
                  iconColor="text-[#3B96FF]"
                />
                <KpiCard
                  label="Published Timetables"
                  value={kpis.publishedCount}
                  subLabel={`${kpis.perfectSchedules} perfect schedules`}
                  icon={CheckCircle2}
                  iconBg="bg-emerald-50"
                  iconColor="text-emerald-600"
                />
                <KpiCard
                  label="Avg Fitness Score"
                  value={fmtScore(kpis.avgFitnessScore)}
                  subLabel={
                    kpis.avgHardViolations !== null
                      ? `avg ${kpis.avgHardViolations.toFixed(1)} hard violations`
                      : undefined
                  }
                  icon={BarChart2}
                  iconBg="bg-amber-50"
                  iconColor="text-amber-500"
                />
                <KpiCard
                  label="Avg Run Duration"
                  value={fmtDuration(kpis.avgDurationSeconds)}
                  icon={Clock}
                  iconBg="bg-purple-50"
                  iconColor="text-purple-500"
                />
              </div>

              {/* Status distribution */}
              <div className="bg-white rounded-xl border border-gray-100
                              shadow-[0_2px_8px_rgba(0,0,0,0.02)] px-4 py-3">
                <StatusDistribution counts={kpis.statusCounts} />
              </div>

              {/* Sessions table with server-side pagination and sort */}
              <div className="bg-white rounded-xl border border-gray-100
                              shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-5">
                <SessionsTable
                  sessions={data.sessions}
                  page={pagination.page}
                  pageSize={pagination.pageSize}
                  totalCount={pagination.totalCount}
                  totalPages={pagination.totalPages}
                  sortBy={sortBy}
                  sortDir={sortDir}
                  onSort={handleSort}
                  onPageChange={setPage}
                  exportUrl={exportUrl}
                  onRowClick={setSelectedSession}
                />
              </div>

              {/* Violation breakdown chart — data already in state from 24A */}
              <div className="bg-white rounded-xl border border-gray-100
                              shadow-[0_2px_8px_rgba(0,0,0,0.02)] p-5">
                <div className="flex items-center gap-2 mb-4">
                  <h2 className="text-[13px] font-bold text-gray-800">
                    Top Violated Constraint Types
                  </h2>
                  {data.topViolationTypes.length > 0 && (
                    <span className="text-[11px] text-gray-400">
                      (published sessions in window)
                    </span>
                  )}
                </div>
                <ViolationBreakdownChart
                  rows={data.topViolationTypes}
                  hasPublished={kpis.publishedCount > 0}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Session detail drawer — opens when a table row is clicked */}
      <SessionDetailDrawer
        session={selectedSession}
        onClose={() => setSelectedSession(null)}
      />
    </>
  );
}