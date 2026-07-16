"use client";

/**
 * src/components/audit-log/AuditLogTable.tsx
 *
 * Paginated audit log table with expandable JSON detail rows.
 *
 * Expansion state lives in the parent (AuditLogPage) and is passed in via
 * expandedIds / onToggleExpanded so that re-renders caused by the same-page
 * data refresh do not collapse rows the admin has opened.
 */

import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AuditLogRow {
  logId:       number;
  entityType:  string;
  entityId:    number;
  action:      string;
  performedAt: string;  // UTC ISO 8601 from API
  termId:      number | null;
  sessionId:   number | null;
  oldValue:    unknown;
  newValue:    unknown;
  metadata:    unknown;
  performedBy: { userId: number; name: string };
}

interface Props {
  rows:              AuditLogRow[];
  total:             number;
  page:              number;
  pageSize:          number;
  totalPages:        number;
  filtersActive:     boolean;
  expandedIds:       Set<number>;
  onToggleExpanded:  (logId: number) => void;
  onPageChange:      (page: number) => void;
}

// ── Shared badge constants (exported for reuse) ───────────────────────────────

export const ACTION_STYLES: Record<string, string> = {
  manual_edit:     "bg-blue-50    text-blue-700    border-blue-100",
  swap:            "bg-indigo-50  text-indigo-700  border-indigo-100",
  rollback:        "bg-amber-50   text-amber-700   border-amber-100",
  session_run:     "bg-gray-100   text-gray-600    border-gray-200",
  publish:         "bg-emerald-50 text-emerald-700 border-emerald-100",
  clone:           "bg-purple-50  text-purple-700  border-purple-100",
  version_created: "bg-teal-50    text-teal-700    border-teal-100",
};

export const ACTION_LABELS: Record<string, string> = {
  manual_edit:     "Manual Edit",
  swap:            "Swap",
  rollback:        "Rollback",
  session_run:     "Session Run",
  publish:         "Publish",
  clone:           "Clone",
  version_created: "Version Saved",
};

// ── Timestamp formatting ──────────────────────────────────────────────────────

/**
 * Format a UTC ISO string for display.
 * Explicit timeZone: "UTC" + en-GB locale ensures all admins see the
 * same value regardless of browser timezone.
 */
function formatAuditTimestamp(iso: string): string {
  return (
    new Date(iso).toLocaleString("en-GB", {
      timeZone: "UTC",
      year:     "numeric",
      month:    "short",
      day:      "numeric",
      hour:     "2-digit",
      minute:   "2-digit",
      second:   "2-digit",
      hour12:   false,
    }) + " UTC"
  );
}

// ── JSON detail block with lazy collapsible preview ───────────────────────────

const MAX_PREVIEW_LINES = 10;

function JsonDetail({ label, value }: { label: string; value: unknown }) {
  const [expanded, setExpanded] = useState(false);

  if (value === null || value === undefined) return null;

  const full   = JSON.stringify(value, null, 2);
  const lines  = full.split("\n");
  const isLong = lines.length > MAX_PREVIEW_LINES;
  const shown  = isLong && !expanded
    ? lines.slice(0, MAX_PREVIEW_LINES).join("\n") + "\n…"
    : full;

  return (
    <div className="first:mt-0 mt-2">
      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-1">
        {label}
      </p>
      <pre className="text-[11px] text-gray-700 bg-gray-50 rounded-lg p-2.5
                      overflow-x-auto border border-gray-100 leading-relaxed">
        {shown}
      </pre>
      {isLong && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="mt-1 text-[11px] font-medium text-[#3B96FF] hover:underline"
        >
          {expanded ? "Show less" : `Show all ${lines.length} lines`}
        </button>
      )}
    </div>
  );
}

// ── Action badge ──────────────────────────────────────────────────────────────

function ActionBadge({ action }: { action: string }) {
  const style = ACTION_STYLES[action] ?? "bg-gray-100 text-gray-600 border-gray-200";
  const label = ACTION_LABELS[action] ?? action;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${style}`}>
      {label}
    </span>
  );
}

// ── Table row ─────────────────────────────────────────────────────────────────

interface RowProps {
  row:             AuditLogRow;
  isExpanded:      boolean;
  onToggle:        () => void;
}

function AuditLogTableRow({ row, isExpanded, onToggle }: RowProps) {
  const hasDetail =
    (row.oldValue !== null && row.oldValue !== undefined) ||
    (row.newValue !== null && row.newValue !== undefined) ||
    (row.metadata !== null && row.metadata !== undefined);

  return (
    <>
      <tr className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
        <td className="py-3 pl-4 pr-2 w-8">
          {hasDetail ? (
            <button
              onClick={onToggle}
              className="text-gray-300 hover:text-gray-500 transition-colors"
              aria-label={isExpanded ? "Collapse detail" : "Expand detail"}
            >
              {isExpanded
                ? <ChevronDown size={14} />
                : <ChevronRight size={14} />}
            </button>
          ) : (
            <span className="w-4 inline-block" />
          )}
        </td>
        <td className="py-3 pr-4 text-[12px] text-gray-500 whitespace-nowrap font-mono">
          {formatAuditTimestamp(row.performedAt)}
        </td>
        <td className="py-3 pr-4">
          <ActionBadge action={row.action} />
        </td>
        <td className="py-3 pr-4 text-[12px] text-gray-700">
          <span className="font-medium">{row.entityType}</span>
          <span className="text-gray-400"> #{row.entityId}</span>
        </td>
        <td className="py-3 pr-4 text-[12px] text-gray-700">
          {row.performedBy.name}
        </td>
        <td className="py-3 pr-4 text-[11px] text-gray-400 font-mono">
          #{row.logId}
        </td>
      </tr>
      {isExpanded && hasDetail && (
        <tr className="border-b border-gray-50 bg-gray-50/30">
          <td colSpan={6} className="px-8 py-3 space-y-2">
            <JsonDetail label="Old Value" value={row.oldValue} />
            <JsonDetail label="New Value" value={row.newValue} />
            <JsonDetail label="Metadata"  value={row.metadata}  />
          </td>
        </tr>
      )}
    </>
  );
}

// ── Table ─────────────────────────────────────────────────────────────────────

export default function AuditLogTable({
  rows,
  total,
  page,
  pageSize,
  totalPages,
  filtersActive,
  expandedIds,
  onToggleExpanded,
  onPageChange,
}: Props) {

  if (rows.length === 0) {
    return (
      <div className="text-center py-16">
        {filtersActive ? (
          <>
            <p className="text-[13px] font-semibold text-gray-400">
              No audit events match the current filters
            </p>
            <p className="text-[11px] text-gray-300 mt-1">
              Try widening the date range or clearing some filters
            </p>
          </>
        ) : (
          <>
            <p className="text-[13px] font-semibold text-gray-400">
              No audit events recorded yet
            </p>
            <p className="text-[11px] text-gray-300 mt-1">
              Audit events appear here after admins perform actions
            </p>
          </>
        )}
      </div>
    );
  }

  const from = (page - 1) * pageSize + 1;
  const to   = Math.min(page * pageSize, total);

  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50/70">
              <th className="py-2.5 pl-4 pr-2 w-8" />
              <th className="py-2.5 pr-4 text-left text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                Date / Time (UTC)
              </th>
              <th className="py-2.5 pr-4 text-left text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                Action
              </th>
              <th className="py-2.5 pr-4 text-left text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                Entity
              </th>
              <th className="py-2.5 pr-4 text-left text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                Performed By
              </th>
              <th className="py-2.5 pr-4 text-left text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                Log ID
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <AuditLogTableRow
                key={row.logId}
                row={row}
                isExpanded={expandedIds.has(row.logId)}
                onToggle={() => onToggleExpanded(row.logId)}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between mt-4 px-1">
        <p className="text-[12px] text-gray-400">
          Showing{" "}
          <span className="font-semibold text-gray-600">{from}–{to}</span> of{" "}
          <span className="font-semibold text-gray-600">{total}</span>{" "}
          event{total !== 1 ? "s" : ""}
        </p>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onPageChange(1)}
            disabled={page <= 1}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px] font-medium
                       text-gray-400 hover:text-gray-600 hover:border-gray-300
                       disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            aria-label="First page"
          >«</button>
          <button
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
            className="px-3 py-1.5 rounded-lg border border-gray-200 text-[12px] font-medium
                       text-gray-500 hover:text-gray-700 hover:border-gray-300
                       disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >Prev</button>
          <span className="px-3 py-1.5 text-[12px] text-gray-500 min-w-[70px] text-center">
            {page} / {totalPages}
          </span>
          <button
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
            className="px-3 py-1.5 rounded-lg border border-gray-200 text-[12px] font-medium
                       text-gray-500 hover:text-gray-700 hover:border-gray-300
                       disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >Next</button>
          <button
            onClick={() => onPageChange(totalPages)}
            disabled={page >= totalPages}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-[11px] font-medium
                       text-gray-400 hover:text-gray-600 hover:border-gray-300
                       disabled:opacity-40 disabled:cursor-not-allowed transition-all"
            aria-label="Last page"
          >»</button>
        </div>
      </div>
    </div>
  );
}