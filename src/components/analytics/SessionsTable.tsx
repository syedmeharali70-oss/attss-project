"use client";

/**
 * src/components/analytics/SessionsTable.tsx
 *
 * Sessions table for the analytics dashboard.
 * Sorting and pagination are server-side; the parent manages state and
 * passes current values down as props.
 *
 * CSV export uses the dedicated /api/analytics/sessions/export endpoint
 * (via a plain <a download> link built by the parent from current filters),
 * so the export always covers the full filtered dataset — not just the
 * current page.
 *
 * Print Report triggers window.print(); the print stylesheet in
 * analytics_page.tsx hides interactive controls and keeps the table.
 */

import React from "react";
import { Download, Printer, ChevronUp, ChevronDown } from "lucide-react";
import { formatDisplayDate, formatDuration } from "@/lib/analyticsDateHelpers";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AnalyticsSession {
  sessionId:       number;
  termId:          number;
  termLabel:       string;
  status:          string;
  fitnessScore:    number | null;
  hardViolations:  number | null;
  softViolations:  number | null;
  generationCount: number | null;
  durationSeconds: number | null;
  createdAt:       string;
  isPublished:     boolean;
  publishedAt:     string | null;
  publishedBy:     string | null;
}

export type SortKey = 'createdAt' | 'fitnessScore' | 'hardViolations' | 'softViolations';
export type SortDir = 'asc' | 'desc';

interface Props {
  sessions:     AnalyticsSession[];
  // Pagination
  page:         number;
  pageSize:     number;
  totalCount:   number;
  totalPages:   number;
  // Sorting (server-side — parent manages state)
  sortBy:       SortKey;
  sortDir:      SortDir;
  onSort:       (key: SortKey) => void;
  onPageChange: (page: number) => void;
  // Row interaction
  onRowClick:   (session: AnalyticsSession) => void;
  // Full-dataset export URL (built by parent from current filters)
  exportUrl:    string;
}

// ── Badge constants ───────────────────────────────────────────────────────────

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

// ── Sort icon ─────────────────────────────────────────────────────────────────

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ChevronDown size={12} className="text-gray-300 ml-0.5" />;
  return dir === "asc"
    ? <ChevronUp   size={12} className="text-[#3B96FF] ml-0.5" />
    : <ChevronDown size={12} className="text-[#3B96FF] ml-0.5" />;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function SessionsTable({
  sessions, page, pageSize, totalCount, totalPages,
  sortBy, sortDir, onSort, onPageChange, onRowClick, exportUrl,
}: Props) {

  function th(label: string, key?: SortKey, cls = "text-left") {
    // aria-sort communicates the current sort direction to screen readers.
    // Only the active sort column gets "ascending" or "descending";
    // sortable-but-inactive columns get "none".
    const ariaSortValue = !key
      ? undefined
      : sortBy === key
        ? (sortDir === "asc" ? "ascending" : "descending")
        : "none";
    return (
      <th
        role={key ? "columnheader" : undefined}
        aria-sort={ariaSortValue}
        className={`py-2.5 px-3 text-[11px] font-semibold text-gray-500 uppercase
                    tracking-wide whitespace-nowrap ${cls}
                    ${key ? "cursor-pointer select-none hover:text-gray-700" : ""}`}
        onClick={key ? () => onSort(key) : undefined}
      >
        <span className="inline-flex items-center">
          {label}
          {key && <SortIcon active={sortBy === key} dir={sortDir} />}
        </span>
      </th>
    );
  }

  // ── Empty state ─────────────────────────────────────────────────────────────
  if (sessions.length === 0 && totalCount === 0) {
    return (
      <div className="analytics-table-section">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[13px] font-bold text-gray-800">Sessions <span className="text-gray-400 font-normal">(0)</span></h2>
        </div>
        <div className="text-center py-14 rounded-xl border border-gray-100">
          <p className="text-[13px] font-semibold text-gray-400">No sessions match the current filters</p>
          <p className="text-[11px] text-gray-300 mt-1">Try clearing some filters or widening the date range</p>
        </div>
      </div>
    );
  }

  const from = (page - 1) * pageSize + 1;
  const to   = Math.min(page * pageSize, totalCount);

  return (
    <div className="analytics-table-section">
      {/* Section header */}
      <div className="flex items-center justify-between mb-4 print:hidden">
        <h2 className="text-[13px] font-bold text-gray-800">
          Sessions{" "}
          <span className="text-gray-400 font-normal">({totalCount})</span>
        </h2>
        <div className="flex items-center gap-2">
          {/* Export CSV — links to the dedicated export endpoint (full dataset) */}
          <a
            href={exportUrl}
            download
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200
                       text-[11px] font-semibold text-gray-500 hover:text-[#3B96FF]
                       hover:border-[#3B96FF]/30 transition-all no-underline"
          >
            <Download size={12} />
            Export CSV
          </a>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200
                       text-[11px] font-semibold text-gray-500 hover:text-gray-700
                       hover:border-gray-300 transition-all"
          >
            <Printer size={12} />
            Print Report
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50/70">
              {th("Term")}
              {th("Status")}
              {th("Fitness", "fitnessScore", "text-right")}
              {th("Hard ↓", "hardViolations", "text-right")}
              {th("Soft",   "softViolations", "text-right")}
              {th("Duration", undefined, "text-right")}
              {th("Run Date", "createdAt")}
              {th("Published")}
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr
                key={s.sessionId}
                onClick={() => onRowClick(s)}
                className="border-b border-gray-50 hover:bg-[#F8FAFF] cursor-pointer
                           transition-colors last:border-0"
              >
                <td className="py-3 px-3 text-[12px] font-medium text-gray-700">
                  {s.termLabel}
                </td>
                <td className="py-3 px-3">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-md border
                                   text-[11px] font-semibold ${STATUS_STYLES[s.status] ?? ""}`}>
                    {STATUS_LABELS[s.status] ?? s.status}
                  </span>
                </td>
                <td className="py-3 px-3 text-[12px] text-right tabular-nums text-gray-700">
                  {s.fitnessScore !== null ? s.fitnessScore.toFixed(2) : "—"}
                </td>
                <td className={`py-3 px-3 text-[12px] text-right tabular-nums font-semibold ${
                  (s.hardViolations ?? 0) > 0 ? "text-red-500" : "text-emerald-600"
                }`}>
                  {s.hardViolations ?? "—"}
                </td>
                <td className="py-3 px-3 text-[12px] text-right tabular-nums text-amber-600">
                  {s.softViolations ?? "—"}
                </td>
                <td className="py-3 px-3 text-[12px] text-right tabular-nums text-gray-500">
                  {formatDuration(s.durationSeconds)}
                </td>
                <td className="py-3 px-3 text-[12px] text-gray-500 whitespace-nowrap">
                  {formatDisplayDate(s.createdAt)}
                </td>
                <td className="py-3 px-3 text-[12px] text-gray-500">
                  {s.isPublished
                    ? <span className="text-emerald-600 font-semibold">✓ Published</span>
                    : <span className="text-gray-300">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between mt-4 px-1 print:hidden">
        <p className="text-[12px] text-gray-400">
          Showing{" "}
          <span className="font-semibold text-gray-700">{from}–{to}</span>
          {" "}of{" "}
          <span className="font-semibold text-gray-700">{totalCount}</span>
          {" "}session{totalCount !== 1 ? "s" : ""}
        </p>
        <div className="flex items-center gap-1">
          <button onClick={() => onPageChange(1)} disabled={page <= 1}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px] font-medium
                       text-gray-400 hover:text-gray-600 disabled:opacity-40
                       disabled:cursor-not-allowed transition-all"
            aria-label="First page">«</button>
          <button onClick={() => onPageChange(page - 1)} disabled={page <= 1}
            className="px-3 py-1.5 rounded-lg border border-gray-200 text-[12px] font-medium
                       text-gray-500 hover:text-gray-700 disabled:opacity-40
                       disabled:cursor-not-allowed transition-all">Prev</button>
          <span className="px-3 text-[12px] text-gray-500 min-w-[70px] text-center">
            {page} / {totalPages}
          </span>
          <button onClick={() => onPageChange(page + 1)} disabled={page >= totalPages}
            className="px-3 py-1.5 rounded-lg border border-gray-200 text-[12px] font-medium
                       text-gray-500 hover:text-gray-700 disabled:opacity-40
                       disabled:cursor-not-allowed transition-all">Next</button>
          <button onClick={() => onPageChange(totalPages)} disabled={page >= totalPages}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px] font-medium
                       text-gray-400 hover:text-gray-600 disabled:opacity-40
                       disabled:cursor-not-allowed transition-all"
            aria-label="Last page">»</button>
        </div>
      </div>
    </div>
  );
}