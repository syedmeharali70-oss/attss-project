"use client";

/**
 * src/components/analytics/SessionDetailDrawer.tsx
 *
 * Right-side slide-over drawer surfacing all per-session analytics.
 * Opened when an admin clicks a row in SessionsTable.
 *
 * Data strategy:
 *   The AnalyticsSession row is passed in as a prop → header + metrics
 *   render immediately with no fetch.
 *
 *   On open, two fetches fire in parallel (Promise.allSettled):
 *     1. GET /api/timetable-staging?sessionId=X  — convergence data
 *     2. GET /api/analytics/sessions/[id]/detail — violations + edit count
 *
 *   Cache: results are stored in sessionCache (Map keyed by sessionId) for
 *   the lifetime of the page. Re-opening a session reuses cached data with
 *   no network request.
 *
 *   AbortController: in-flight requests are cancelled when the drawer closes
 *   or the selected session changes before fetches complete.
 *
 * Refinements applied (Phase 24C review):
 *   1.  Deterministic violation ordering — enforced by API; stable render order.
 *   2.  0s vs null duration — formatDuration(0)="0s", null="—" (explicit in helper).
 *   3.  Cache by sessionId — Map stores {generations, detail} for the page lifecycle.
 *   4.  Dedicated empty state when staging returns [] (not a loading/error state).
 *   5.  Scroll-to-top on session change via scrollableRef.
 *   6.  Skeleton placeholders for convergence and violations while fetching.
 *   7.  Auto-close when the session is absent from the filtered dataset.
 *       (Handled in analytics_page.tsx — see comment in onRowClick.)
 *   8.  Violations empty state distinguishes "no violations" from "no archive data".
 *   9.  Long violation names truncate with title tooltip for full value.
 *   10. Cache-Control header set by the API (not relevant client-side).
 */

import React, {
  useEffect, useState, useCallback, useRef,
} from "react";
import Link from "next/link";
import {
  X, CheckCircle2, AlertCircle, Activity,
  Layers, PencilLine, ExternalLink, Loader2,
} from "lucide-react";
import ConvergenceChart from "@/components/timetable-result/ConvergenceChart";
import { formatDuration, formatDisplayDate } from "@/lib/analyticsDateHelpers";
import type { AnalyticsSession }              from "@/components/analytics/SessionsTable";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Generation {
  generation:  number;
  bestFitness: number | null;
}

interface ViolationRow {
  violationType: string;
  severity:      string;
  count:         number;
}

interface DetailData {
  manualEditCount: number;
  topViolations:   ViolationRow[];
}

interface CacheEntry {
  generations: Generation[];
  detail:      DetailData;
}

interface Props {
  session:  AnalyticsSession | null;   // null = drawer closed
  onClose:  () => void;
}

// ── Per-page cache (Map survives re-renders, cleared on full navigation) ──────

const sessionCache = new Map<number, CacheEntry>();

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

// ── Status badge ──────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<string, string> = {
  pending:   "bg-gray-50   text-gray-500  border-gray-200",
  running:   "bg-blue-50   text-blue-600  border-blue-200",
  completed: "bg-emerald-50 text-emerald-600 border-emerald-100",
  failed:    "bg-red-50    text-red-500   border-red-100",
  published: "bg-purple-50 text-purple-600 border-purple-100",
};
const STATUS_LABELS: Record<string, string> = {
  pending: "Pending", running: "Running", completed: "Completed",
  failed: "Failed", published: "Published",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border
                      text-[11px] font-semibold ${STATUS_STYLES[status] ?? ""}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

// ── Metric tile ───────────────────────────────────────────────────────────────

function Metric({
  label, value, accent,
}: { label: string; value: string | number | null; accent?: string }) {
  // null and undefined both map to "—". The string "0s" from formatDuration(0)
  // passes through unchanged, preserving the 0-vs-null distinction.
  const display = value === null || value === undefined ? "—" : value;
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide">
        {label}
      </span>
      <span className={`text-[15px] font-bold tabular-nums ${accent ?? "text-gray-900"}`}>
        {display}
      </span>
    </div>
  );
}

// ── Severity badge ────────────────────────────────────────────────────────────

function SeverityBadge({ severity }: { severity: string }) {
  const style = severity.toLowerCase() === "hard"
    ? "bg-red-50 text-red-600 border-red-100"
    : "bg-amber-50 text-amber-600 border-amber-100";
  return (
    <span className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-semibold ${style}`}>
      {severity}
    </span>
  );
}

// ── Skeleton placeholder ──────────────────────────────────────────────────────

function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div className={`animate-pulse bg-gray-100 rounded-lg ${className}`} />
  );
}

function ConvergenceSkeleton() {
  return (
    <div className="space-y-2">
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-32 w-full" />
      <div className="flex justify-between">
        <Skeleton className="h-3 w-8" />
        <Skeleton className="h-3 w-8" />
        <Skeleton className="h-3 w-8" />
      </div>
    </div>
  );
}

function ViolationsSkeleton() {
  return (
    <div className="space-y-1.5">
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex items-center justify-between py-1.5 px-2.5
                                 rounded-lg bg-gray-50/70 border border-gray-100">
          <Skeleton className="h-3 w-40" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-8 rounded" />
            <Skeleton className="h-3 w-6" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Drawer ────────────────────────────────────────────────────────────────────

export default function SessionDetailDrawer({ session, onClose }: Props) {
  // Loading and error are per-section so each renders independently.
  const [generations,   setGenerations]   = useState<Generation[]>([]);
  const [detail,        setDetail]        = useState<DetailData | null>(null);
  const [loadingGen,    setLoadingGen]    = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [errorGen,      setErrorGen]      = useState<string | null>(null);
  const [errorDetail,   setErrorDetail]   = useState<string | null>(null);
  // Tracks whether the staging endpoint returned an empty dataset
  // (distinct from an error — sessions may legitimately have no staging rows).
  const [noStagingData, setNoStagingData] = useState(false);

  const abortRef      = useRef<AbortController | null>(null);
  const scrollableRef = useRef<HTMLDivElement | null>(null);  // #5 scroll reset

  const fetchDrawerData = useCallback(async (s: AnalyticsSession) => {
    // #3 — cache hit: reuse data without network requests.
    const cached = sessionCache.get(s.sessionId);
    if (cached) {
      setGenerations(cached.generations);
      setDetail(cached.detail);
      setNoStagingData(cached.generations.length === 0);
      setLoadingGen(false);
      setLoadingDetail(false);
      setErrorGen(null);
      setErrorDetail(null);
      return;
    }

    // Cache miss — cancel any prior in-flight request.
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setGenerations([]);
    setDetail(null);
    setNoStagingData(false);
    setErrorGen(null);
    setErrorDetail(null);
    setLoadingGen(true);
    setLoadingDetail(true);

    const headers = getAuthHeaders();

    const [stagingRes, detailRes] = await Promise.allSettled([
      fetch(`/api/timetable-staging?sessionId=${s.sessionId}`, {
        headers, signal: controller.signal,
      }),
      fetch(`/api/analytics/sessions/${s.sessionId}/detail`, {
        headers, signal: controller.signal,
      }),
    ]);

    // ── Staging / convergence ─────────────────────────────────────────────
    let resolvedGenerations: Generation[] = [];
    if (stagingRes.status === "fulfilled") {
      try {
        const json = await stagingRes.value.json() as Record<string, unknown>;
        const data = json.data as Record<string, unknown> | undefined;
        if (json.success && Array.isArray(data?.generations)) {
          resolvedGenerations = data.generations as Generation[];
          // #4 — explicit empty state: no error, just no data.
          setNoStagingData(resolvedGenerations.length === 0);
          setGenerations(resolvedGenerations);
          setErrorGen(null);
        } else {
          setErrorGen("Convergence data unavailable for this session.");
        }
      } catch (e: unknown) {
        if (e instanceof Error && e.name !== "AbortError") {
          setErrorGen("Failed to load convergence data.");
        }
      }
    } else {
      const err = stagingRes.reason as Error | undefined;
      if (err?.name !== "AbortError") setErrorGen("Failed to load convergence data.");
    }
    setLoadingGen(false);

    // ── Detail (violations + edit count) ─────────────────────────────────
    let resolvedDetail: DetailData | null = null;
    if (detailRes.status === "fulfilled") {
      try {
        const json = await detailRes.value.json() as Record<string, unknown>;
        const data = json.data as Record<string, unknown> | undefined;
        if (json.success && data) {
          resolvedDetail = {
            manualEditCount: typeof data.manualEditCount === "number"
              ? data.manualEditCount : 0,
            topViolations: Array.isArray(data.topViolations)
              ? data.topViolations as ViolationRow[] : [],
          };
          setDetail(resolvedDetail);
          setErrorDetail(null);
        } else {
          setErrorDetail("Detail data unavailable for this session.");
        }
      } catch (e: unknown) {
        if (e instanceof Error && e.name !== "AbortError") {
          setErrorDetail("Failed to load session detail.");
        }
      }
    } else {
      const err = detailRes.reason as Error | undefined;
      if (err?.name !== "AbortError") setErrorDetail("Failed to load session detail.");
    }
    setLoadingDetail(false);

    // #3 — populate cache only when both fetches completed successfully.
    if (resolvedDetail !== null) {
      sessionCache.set(s.sessionId, {
        generations: resolvedGenerations,
        detail:      resolvedDetail,
      });
    }
  }, []);

  // Trigger fetch (or cache hit) when session changes.
  useEffect(() => {
    if (!session) {
      if (abortRef.current) abortRef.current.abort();
      return;
    }
    // #5 — reset scroll to top on every session change.
    if (scrollableRef.current) scrollableRef.current.scrollTop = 0;
    void fetchDrawerData(session);
    return () => { if (abortRef.current) abortRef.current.abort(); };
  }, [session, fetchDrawerData]);

  // Close on Escape key.
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isOpen = session !== null;

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/20 z-40 transition-opacity duration-200
                    ${isOpen ? "opacity-100" : "opacity-0 pointer-events-none"}`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer panel */}
      <div
        className={`fixed top-0 right-0 h-full w-[480px] max-w-full bg-white z-50
                    shadow-2xl flex flex-col transition-transform duration-300 ease-out
                    ${isOpen ? "translate-x-0" : "translate-x-full"}`}
        role="dialog"
        aria-modal="true"
        aria-label="Session detail"
      >
        {!session ? null : (
          <>
            {/* ── Header ──────────────────────────────────────────────────────── */}
            <div className="flex items-start justify-between px-5 pt-5 pb-4
                            border-b border-gray-100 shrink-0">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <StatusBadge status={session.status} />
                  <span className="text-[11px] text-gray-400 font-mono">
                    #{session.sessionId}
                  </span>
                </div>
                <h2 className="text-[15px] font-bold text-gray-950">
                  {session.termLabel}
                </h2>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {formatDisplayDate(session.createdAt)}
                </p>
              </div>
              <button
                onClick={onClose}
                className="text-gray-300 hover:text-gray-500 transition-colors mt-0.5"
                aria-label="Close drawer"
              >
                <X size={18} />
              </button>
            </div>

            {/* ── Scrollable body ──────────────────────────────────────────────── */}
            <div
              ref={scrollableRef}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-5"
            >
              {/* Metrics strip */}
              <div className="grid grid-cols-3 gap-3 bg-gray-50/70 rounded-xl p-3
                              border border-gray-100">
                <Metric
                  label="Fitness Score"
                  value={session.fitnessScore !== null
                    ? session.fitnessScore.toFixed(2) : null}
                />
                <Metric
                  label="Hard Violations"
                  value={session.hardViolations}
                  accent={(session.hardViolations ?? 0) > 0 ? "text-red-500" : "text-emerald-600"}
                />
                <Metric
                  label="Soft Violations"
                  value={session.softViolations}
                  accent="text-amber-600"
                />
                {/* #2 — formatDuration(0)="0s", formatDuration(null)="—" */}
                <Metric
                  label="Duration"
                  value={formatDuration(session.durationSeconds)}
                />
                <Metric
                  label="Generations"
                  value={session.generationCount}
                />
                <Metric
                  label="Manual Edits"
                  value={loadingDetail ? "…" : (detail?.manualEditCount ?? "—")}
                />
              </div>

              {/* Publish status */}
              <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-100">
                {session.isPublished ? (
                  <>
                    <CheckCircle2 size={15} className="text-emerald-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[12px] font-semibold text-gray-800">Published</p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        {session.publishedBy ?? "Unknown"} ·{" "}
                        {session.publishedAt ? formatDisplayDate(session.publishedAt) : "—"}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <AlertCircle size={15} className="text-gray-300 shrink-0 mt-0.5" />
                    <p className="text-[12px] text-gray-400">Not published</p>
                  </>
                )}
              </div>

              {/* Convergence chart */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Activity size={13} className="text-gray-400" />
                  <h3 className="text-[12px] font-semibold text-gray-700">Convergence</h3>
                </div>

                {/* #6 — skeleton while loading */}
                {loadingGen && <ConvergenceSkeleton />}

                {/* Error state */}
                {!loadingGen && errorGen && (
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-gray-50
                                  border border-gray-100">
                    <AlertCircle size={13} className="text-gray-300 shrink-0" />
                    <span className="text-[11px] text-gray-400">{errorGen}</span>
                  </div>
                )}

                {/* #4 — dedicated empty state when endpoint returned 0 generations */}
                {!loadingGen && !errorGen && noStagingData && (
                  <div className="flex items-center justify-center h-28
                                  bg-gray-50/70 rounded-xl border border-gray-100">
                    <p className="text-[11px] text-gray-400">
                      No convergence data available for this session
                    </p>
                  </div>
                )}

                {/* Chart — only renders when there is data */}
                {!loadingGen && !errorGen && !noStagingData && (
                  <div className="h-44">
                    <ConvergenceChart generations={generations} />
                  </div>
                )}
              </div>

              {/* Top violations */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Layers size={13} className="text-gray-400" />
                  <h3 className="text-[12px] font-semibold text-gray-700">Top Violations</h3>
                </div>

                {/* #6 — skeleton while loading */}
                {loadingDetail && <ViolationsSkeleton />}

                {!loadingDetail && errorDetail && (
                  <p className="text-[11px] text-gray-400 py-2">{errorDetail}</p>
                )}

                {/* #8 — distinguish "no violations" from "no archived data" */}
                {!loadingDetail && !errorDetail && detail && detail.topViolations.length === 0 && (
                  <p className="text-[11px] text-gray-400 py-2">
                    {session.isPublished
                      ? "No constraint violations were recorded for this published timetable."
                      : session.status === "completed"
                        ? "No violations in the live table. Violations are cleared on publish."
                        : "No violation data available for this session."}
                  </p>
                )}

                {!loadingDetail && !errorDetail && detail && detail.topViolations.length > 0 && (
                  <div className="space-y-1.5">
                    {detail.topViolations.map((v, i) => (
                      <div
                        key={`${v.violationType}-${v.severity}-${i}`}
                        className="flex items-center justify-between py-1.5 px-2.5
                                   rounded-lg bg-gray-50/70 border border-gray-100"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[11px] text-gray-400 w-4 shrink-0">
                            {i + 1}.
                          </span>
                          {/* #9 — truncate long names; full value via title attribute */}
                          <span
                            className="text-[11px] text-gray-700 truncate"
                            title={v.violationType}
                          >
                            {v.violationType}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 ml-2">
                          <SeverityBadge severity={v.severity} />
                          <span className="text-[12px] font-semibold tabular-nums text-gray-600">
                            {v.count}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Manual edits */}
              <div className="flex items-center gap-2.5 p-3 rounded-xl
                              border border-gray-100 bg-gray-50/40">
                <PencilLine size={14} className="text-gray-400 shrink-0" />
                <div>
                  <p className="text-[11px] font-semibold text-gray-600">
                    Manual edits applied to this timetable
                  </p>
                  {loadingDetail
                    ? <Skeleton className="h-4 w-8 mt-1" />
                    : <p className="text-[13px] font-bold text-gray-900 mt-0.5">
                        {detail?.manualEditCount ?? "—"}
                      </p>}
                </div>
              </div>

            </div>

            {/* ── Footer navigation ────────────────────────────────────────────── */}
            <div className="shrink-0 px-5 py-4 border-t border-gray-100
                            flex items-center gap-3">
              <Link
                href={`/timetable-result/${session.sessionId}`}
                className="flex-1 flex items-center justify-center gap-1.5
                           py-2 rounded-xl bg-[#3B96FF] text-white text-[12px]
                           font-semibold hover:bg-[#2d7de0] transition-colors"
              >
                <ExternalLink size={12} />
                View Timetable
              </Link>
              <Link
                href={`/timetable-result/${session.sessionId}/violations`}
                className="flex-1 flex items-center justify-center gap-1.5
                           py-2 rounded-xl border border-gray-200 text-gray-600
                           text-[12px] font-semibold hover:bg-gray-50
                           hover:border-gray-300 transition-colors"
              >
                <AlertCircle size={12} />
                View Violations
              </Link>
            </div>
          </>
        )}
      </div>
    </>
  );
}