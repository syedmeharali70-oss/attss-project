"use client";

/**
 * src/app/(dashboard)/published-timetables/page.tsx
 *
 * Lists all published timetables ordered by publication date descending.
 * Each record includes term, publisher, fitness metrics, violation counts,
 * generation count, and notes. A "View Timetable" action navigates to
 * the timetable result page for the associated session.
 *
 * This page is READ-ONLY. No publish, delete, edit, or unpublish actions
 * are present — those belong to later roadmap phases.
 */

import React, { useState, useEffect, useCallback } from "react";
import { useRouter }                                from "next/navigation";
import {
  BookMarked,
  AlertCircle,
  TableProperties,
  ExternalLink,
  Download,
} from "lucide-react";
import { formatFitnessNullable } from "@/lib/formatFitness";
import { apiFetch }              from "@/lib/apiFetch";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PublishedTimetable {
  publishId:        number;
  sessionId:        number;
  termId:           number;
  termLabel:        string;
  publishedAt:      string;
  publishedByName:  string;
  notes:            string | null;
  fitnessScore:     number | null;
  hardViolations:   number;
  softViolations:   number;
  generationCount:  number | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year:  "numeric",
    month: "short",
    day:   "numeric",
    hour:  "2-digit",
    minute: "2-digit",
  });
}

// ── Page component ─────────────────────────────────────────────────────────────

export default function PublishedTimetablesPage() {
  const router = useRouter();

  const [records,    setRecords]    = useState<PublishedTimetable[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res  = await apiFetch("/api/published-timetables");
      const data = await res.json();

      if (!res.ok || !data.success) {
        setFetchError(data.message ?? "Failed to load published timetables.");
        return;
      }
      setRecords(Array.isArray(data.data) ? data.data : []);
    } catch {
      setFetchError("Network error while loading published timetables.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchRecords(); }, [fetchRecords]);

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-purple-50 rounded-xl text-purple-600">
            <BookMarked size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Published Timetables</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Official timetables that have been published for each academic term
            </p>
          </div>
        </div>
      </div>

      {/* Error banner */}
      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* List */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-50 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">All Publications</h3>
          {!loading && (
            <span className="text-[11px] font-bold text-purple-600 bg-purple-50 px-2.5 py-1 rounded-full">
              {records.length} {records.length === 1 ? "timetable" : "timetables"}
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading published timetables…
          </div>
        ) : records.length === 0 && !fetchError ? (
          <div className="text-center py-16 px-6 text-gray-400 font-medium">
            <BookMarked size={32} className="mx-auto mb-3 text-gray-200" />
            <p className="text-[13px] font-bold text-gray-500 mb-1">No published timetables yet</p>
            <p className="text-[12px]">
              Complete and publish a scheduling session to see it here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Term</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Published</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Published By</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Fitness</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Hard</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Soft</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center w-[80px]">Gen.</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Notes</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[160px]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {records.map((r) => (
                  <tr key={r.publishId} className="hover:bg-gray-50/60 transition-colors">

                    {/* Term */}
                    <td className="py-3.5 px-4">
                      <span className="text-[13px] font-bold text-gray-900 block">{r.termLabel}</span>
                      <span className="text-[10px] text-gray-400">Session #{r.sessionId}</span>
                    </td>

                    {/* Published At */}
                    <td className="py-3.5 px-4">
                      <span className="text-[12px] text-gray-600 font-medium whitespace-nowrap">
                        {formatDate(r.publishedAt)}
                      </span>
                    </td>

                    {/* Published By */}
                    <td className="py-3.5 px-4">
                      <span className="text-[12px] text-gray-600 font-medium">{r.publishedByName}</span>
                    </td>

                    {/* Fitness Score */}
                    <td className="py-3.5 px-4 text-right">
                      <span className="text-[12px] font-bold text-[#1A6FD4]">
                        {formatFitnessNullable(r.fitnessScore)}
                      </span>
                    </td>

                    {/* Hard Violations */}
                    <td className="py-3.5 px-4 text-center">
                      <span className={`text-[12px] font-bold ${r.hardViolations === 0 ? "text-emerald-600" : "text-red-600"}`}>
                        {r.hardViolations}
                      </span>
                    </td>

                    {/* Soft Violations */}
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] font-bold text-amber-600">{r.softViolations}</span>
                    </td>

                    {/* Generation Count */}
                    <td className="py-3.5 px-4 text-center">
                      <span className="text-[12px] text-gray-500">{r.generationCount ?? "—"}</span>
                    </td>

                    {/* Notes */}
                    <td className="py-3.5 px-4 max-w-[200px]">
                      {r.notes ? (
                        <span
                          className="text-[11px] text-gray-500 block truncate"
                          title={r.notes}
                        >
                          {r.notes}
                        </span>
                      ) : (
                        <span className="text-gray-300 text-[11px]">—</span>
                      )}
                    </td>

                    {/* View Timetable + Export — export links point to the existing,
                        already-authorized /api/export/timetable/[termId]/[format]
                        endpoint (ADMIN + FACULTY, self-restricted for FACULTY).
                        Reconnects the existing export infrastructure to the UI —
                        no new backend logic. */}
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-3">
                        <button
                          onClick={() => router.push(`/timetable-result/${r.sessionId}`)}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-[#3B96FF] hover:text-[#1A6FD4] transition-colors"
                          title={`View timetable for ${r.termLabel}`}
                        >
                          <ExternalLink size={11} />
                          View
                        </button>
                        <div className="flex items-center gap-1.5">
                          {(["csv", "excel", "pdf"] as const).map((fmt) => (
                            <a
                              key={fmt}
                              href={`/api/export/timetable/${r.termId}/${fmt}`}
                              download
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-gray-400
                                         hover:text-[#3B96FF] transition-colors no-underline"
                              title={`Export ${r.termLabel} as ${fmt.toUpperCase()}`}
                            >
                              <Download size={10} />
                              {fmt.toUpperCase()}
                            </a>
                          ))}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Navigation hint */}
      {!loading && records.length > 0 && (
        <div className="flex items-center gap-2 text-[12px] text-gray-400 font-medium">
          <TableProperties size={14} />
          <span>
            Click <strong>View</strong> to see the full timetable grid, convergence chart, and violation diagnostics.
          </span>
        </div>
      )}
    </div>
  );
}