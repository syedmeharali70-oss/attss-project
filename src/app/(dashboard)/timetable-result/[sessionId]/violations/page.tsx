"use client";

/**
 * src/app/(dashboard)/timetable-result/[sessionId]/violations/page.tsx
 *
 * Constraint Violation Diagnostics page.
 *
 * Provides a violation-centric view of a completed scheduling session:
 *   1. Lightweight session header (term, status, counts)
 *   2. Breakdown table by violation type (clickable — sets violationType filter)
 *   3. Severity filter control + count display
 *   4. Full violation detail table (filtered client-side)
 *
 * Data source: GET /api/constraint-violations?sessionId=X
 * One fetch loads everything; no subsequent API calls on filter changes.
 *
 * URL persistence: severity filter is reflected in ?severity=hard|soft so that
 * refreshing the page or sharing the link preserves the filter state.
 * The violationType filter (set by clicking the summary table) is in-memory only.
 */

import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import {
  useParams,
  useRouter,
  useSearchParams,
  usePathname,
} from "next/navigation";
import {
  ArrowLeft,
  AlertCircle,
  TableProperties,
  ShieldAlert,
} from "lucide-react";

import ViolationSummaryTable, {
  type ByTypeRow,
} from "@/components/timetable-result/ViolationSummaryTable";
import ViolationDetailTable, {
  type ViolationRow,
} from "@/components/timetable-result/ViolationDetailTable";

// ── Types ─────────────────────────────────────────────────────────────────────

interface SessionHeader {
  sessionId:      number;
  status:         string;
  hardViolations: number;
  softViolations: number;
  term: { termId: number; label: string };
}

interface ViolationSummary {
  total:  number;
  hard:   number;
  soft:   number;
  byType: ByTypeRow[];
}

interface ApiResponse {
  success: boolean;
  data: {
    session:    SessionHeader;
    summary:    ViolationSummary;
    violations: ViolationRow[];
    count:      number;
  };
  message?: string;
}

// ── Filter helpers ─────────────────────────────────────────────────────────────

function applyFilters(
  violations:    ViolationRow[],
  severity:      string,
  violationType: string,
): ViolationRow[] {
  return violations.filter((v) => {
    if (severity      && v.severity      !== severity)      return false;
    if (violationType && v.violationType !== violationType) return false;
    return true;
  });
}

// ── Status badge colours ───────────────────────────────────────────────────────
const STATUS_BADGE: Record<string, string> = {
  pending:   "bg-gray-50 text-gray-500 border-gray-200",
  running:   "bg-blue-50 text-blue-600 border-blue-200",
  failed:    "bg-red-50 text-red-500 border-red-100",
  completed: "bg-emerald-50 text-emerald-600 border-emerald-100",
  published: "bg-purple-50 text-purple-600 border-purple-100",
};

// ── Page component ─────────────────────────────────────────────────────────────

export default function ViolationDiagnosticsPage() {
  const params       = useParams<{ sessionId: string }>();
  const router       = useRouter();
  const pathname     = usePathname();
  const searchParams = useSearchParams();

  const sessionId = parseInt(params.sessionId, 10);

  // ── Data state ───────────────────────────────────────────────────────────────
  const [sessionHeader, setSessionHeader] = useState<SessionHeader | null>(null);
  const [summary,       setSummary]       = useState<ViolationSummary | null>(null);
  const [allViolations, setAllViolations] = useState<ViolationRow[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [fetchError,    setFetchError]    = useState<string | null>(null);

  // ── Filter state ──────────────────────────────────────────────────────────────
  // severity: persisted in URL (?severity=hard|soft)
  // violationType: in-memory only (set by clicking summary table rows)
  const [severity,      setSeverity]      = useState<string>(
    () => searchParams.get("severity") ?? "",
  );
  const [violationType, setViolationType] = useState<string>("");

  // Synchronise severity filter when URL params change (Back/Forward navigation)
  useEffect(() => {
    setSeverity(searchParams.get("severity") ?? "");
  }, [searchParams]);

  // ── Auth headers ──────────────────────────────────────────────────────────────
  const getAuthHeaders = useCallback((): Record<string, string> => {
    if (typeof window === "undefined") return {};
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";
    return {
      "Content-Type": "application/json",
      Authorization:  `Bearer ${token}`,
      "x-user-role":  role,
    };
  }, []);

  // ── Fetch ─────────────────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (isNaN(sessionId) || sessionId <= 0) {
      setFetchError("Invalid session ID.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setFetchError(null);

    try {
      const res  = await fetch(
        `/api/constraint-violations?sessionId=${sessionId}`,
        { headers: getAuthHeaders() },
      );
      const data: ApiResponse = await res.json();

      if (!res.ok || !data.success) {
        setFetchError(data.message ?? "Failed to load violation data.");
        return;
      }

      setSessionHeader(data.data.session);
      setSummary(data.data.summary);
      setAllViolations(data.data.violations);
    } catch {
      setFetchError("Network error while loading violation data.");
    } finally {
      setLoading(false);
    }
  }, [sessionId, getAuthHeaders]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Filter: severity changes persist to URL ───────────────────────────────────
  const handleSeverityChange = useCallback((next: string) => {
    setSeverity(next);
    setViolationType(""); // clear type filter when severity changes
    const qs = next ? `?severity=${next}` : "";
    router.replace(`${pathname}${qs}`, { scroll: false });
  }, [router, pathname]);

  // ── Filter: violationType set by clicking summary table rows ─────────────────
  const handleTypeSelect = useCallback((type: string) => {
    setViolationType(type);
    // Do not change severity when selecting a type
  }, []);

  // ── Computed values ───────────────────────────────────────────────────────────
  const filteredViolations = useMemo(
    () => applyFilters(allViolations, severity, violationType),
    [allViolations, severity, violationType],
  );

  // Filter byType summary rows to match the current severity filter (so the
  // breakdown only shows types relevant to the active severity filter)
  const filteredByType = useMemo(
    () => summary?.byType.filter((r) => !severity || r.severity === severity) ?? [],
    [summary, severity],
  );

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 text-gray-700">

      {/* Navigation row */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => router.push("/timetable-result")}
          className="flex items-center gap-1.5 text-[12px] font-bold text-gray-400 hover:text-[#3B96FF] transition-colors"
        >
          <ArrowLeft size={14} />
          All Results
        </button>
        {!loading && sessionHeader && (
          <button
            onClick={() => router.push(`/timetable-result/${sessionId}`)}
            className="flex items-center gap-1.5 text-[12px] font-bold text-[#3B96FF] hover:text-[#1A6FD4] transition-colors"
          >
            View Timetable
            <TableProperties size={14} />
          </button>
        )}
      </div>

      {/* Error banner */}
      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-100 h-20 animate-pulse" />
          <div className="bg-white rounded-2xl border border-gray-100 h-40 animate-pulse" />
          <div className="bg-white rounded-2xl border border-gray-100 h-96 animate-pulse" />
        </div>
      )}

      {/* Main content */}
      {!loading && !fetchError && sessionHeader && summary && (
        <>
          {/* Session header bar */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-5">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-[#FEF2F2] rounded-xl text-red-500">
                  <ShieldAlert size={18} />
                </div>
                <div>
                  <h2 className="text-[15px] font-bold text-gray-950">
                    Constraint Violation Diagnostics
                  </h2>
                  <p className="text-[12px] text-gray-400 font-medium mt-0.5">
                    {sessionHeader.term.label} · Session #{sessionHeader.sessionId}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                {/* Status badge */}
                <span className={`inline-flex items-center text-[11px] font-bold px-2.5 py-1 rounded-full border ${STATUS_BADGE[sessionHeader.status] ?? STATUS_BADGE.pending}`}>
                  {sessionHeader.status}
                </span>

                {/* Hard count */}
                <div className={`text-center px-3 py-1.5 rounded-xl border ${sessionHeader.hardViolations === 0 ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"}`}>
                  <p className={`text-[16px] font-bold ${sessionHeader.hardViolations === 0 ? "text-emerald-700" : "text-red-600"}`}>
                    {sessionHeader.hardViolations}
                  </p>
                  <p className="text-[10px] text-gray-400 font-medium">hard</p>
                </div>

                {/* Soft count */}
                <div className="text-center px-3 py-1.5 rounded-xl border bg-amber-50 border-amber-100">
                  <p className="text-[16px] font-bold text-amber-700">{sessionHeader.softViolations}</p>
                  <p className="text-[10px] text-gray-400 font-medium">soft</p>
                </div>
              </div>
            </div>
          </div>

          {/* Zero violations — message varies by session status */}
          {summary.total === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
              <div className="text-center py-16 px-6">
                {sessionHeader.status === "completed" || sessionHeader.status === "published" ? (
                  <>
                    <p className="text-[13px] font-bold text-emerald-600 mb-1">No violations</p>
                    <p className="text-[12px] text-gray-400">
                      This session produced a constraint-free timetable.
                    </p>
                  </>
                ) : sessionHeader.status === "running" ? (
                  <>
                    <p className="text-[13px] font-bold text-blue-600 mb-1">Generation in progress</p>
                    <p className="text-[12px] text-gray-400">
                      No violations recorded yet. The scheduler is still running.
                    </p>
                  </>
                ) : sessionHeader.status === "failed" ? (
                  <>
                    <p className="text-[13px] font-bold text-red-500 mb-1">No violations recorded</p>
                    <p className="text-[12px] text-gray-400">
                      The last run failed before completing. No timetable was generated.
                    </p>
                  </>
                ) : (
                  /* pending or unknown status */
                  <>
                    <p className="text-[13px] font-bold text-gray-500 mb-1">No violations recorded</p>
                    <p className="text-[12px] text-gray-400">
                      This session has not been run yet.
                    </p>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Breakdown table */}
              <ViolationSummaryTable
                byType={filteredByType}
                selectedType={violationType}
                onSelectType={handleTypeSelect}
              />

              {/* Filter controls */}
              <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] px-5 py-4">
                <div className="flex items-center gap-4 flex-wrap">
                  {/* Severity filter */}
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                      Severity
                    </label>
                    <div className="flex rounded-xl overflow-hidden border border-gray-200">
                      {(["", "hard", "soft"] as const).map((val) => (
                        <button
                          key={val || "all"}
                          onClick={() => handleSeverityChange(val)}
                          className={`px-3 py-1.5 text-[11px] font-bold transition-colors ${
                            severity === val
                              ? val === "hard"
                                ? "bg-red-500 text-white"
                                : val === "soft"
                                  ? "bg-amber-400 text-white"
                                  : "bg-[#3B96FF] text-white"
                              : "bg-white text-gray-500 hover:bg-gray-50"
                          }`}
                        >
                          {val === "" ? "All" : val.charAt(0).toUpperCase() + val.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Active type filter chip */}
                  {violationType && (
                    <button
                      onClick={() => setViolationType("")}
                      className="flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-[#E6F2FF] text-[#3B96FF] hover:bg-[#D0E8FF] transition-colors"
                    >
                      {violationType}
                      <span className="text-[10px]">×</span>
                    </button>
                  )}

                  {/* Result count */}
                  <span className="ml-auto text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
                    {filteredViolations.length} of {summary.total}
                  </span>
                </div>
              </div>

              {/* Detail table */}
              <ViolationDetailTable
                violations={filteredViolations}
                sessionId={sessionId}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}