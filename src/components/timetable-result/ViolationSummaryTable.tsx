"use client";

/**
 * src/components/timetable-result/ViolationSummaryTable.tsx
 *
 * Renders the per-type violation breakdown from the API's summary.byType array.
 *
 * Each row shows the violation type name, its severity badge, and the count.
 * Clicking a row sets the violationType filter on the parent page, so the
 * detail table narrows to that type instantly (client-side — no network call).
 * Clicking an already-selected row clears the filter.
 *
 * Hard violations are always listed before soft violations because the API
 * returns byType in severity-first, then alphabetical order.
 */

import React from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ByTypeRow {
  violationType: string;
  severity:      string;
  count:         number;
}

interface ViolationSummaryTableProps {
  byType:          ByTypeRow[];
  selectedType:    string;                       // '' = none selected
  onSelectType:    (type: string) => void;
}

// ── Severity badge colours — matches ViolationDetailTable ─────────────────────
const SEVERITY_BADGE: Record<string, string> = {
  hard: "bg-red-50 text-red-600 border-red-100",
  soft: "bg-amber-50 text-amber-600 border-amber-100",
};

// ── Type label formatter ──────────────────────────────────────────────────────
// Hard names are SCREAMING_SNAKE_CASE; soft names are snake_case.
// Converts either to human-readable: "FACULTY_DOUBLE_BOOKING" → "Faculty Double Booking"
function formatTypeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function ViolationSummaryTable({
  byType,
  selectedType,
  onSelectType,
}: ViolationSummaryTableProps) {
  if (byType.length === 0) {
    return null; // parent handles the zero-violation empty state
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-50">
        <h3 className="text-[14px] font-bold text-gray-950">Breakdown by Type</h3>
        <p className="text-[11px] text-gray-400 font-medium mt-0.5">
          Click a row to filter the table below
        </p>
      </div>

      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50/70">
            <th className="py-3 px-6 text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              Violation Type
            </th>
            <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[100px]">
              Severity
            </th>
            <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right w-[70px]">
              Count
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {byType.map((row) => {
            const isSelected = selectedType === row.violationType;
            return (
              <tr
                key={row.violationType}
                onClick={() => onSelectType(isSelected ? "" : row.violationType)}
                className={`cursor-pointer transition-colors ${
                  isSelected
                    ? "bg-[#E6F2FF]"
                    : "hover:bg-gray-50/60"
                }`}
              >
                {/* Type name */}
                <td className="py-3 px-6">
                  <div className="flex items-center gap-2">
                    {isSelected && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#3B96FF] shrink-0" />
                    )}
                    <span className={`text-[12px] font-semibold ${isSelected ? "text-[#3B96FF]" : "text-gray-700"}`}>
                      {formatTypeName(row.violationType)}
                    </span>
                    <span className="text-[10px] text-gray-400 font-mono hidden sm:inline">
                      {row.violationType}
                    </span>
                  </div>
                </td>

                {/* Severity badge */}
                <td className="py-3 px-4">
                  <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize ${SEVERITY_BADGE[row.severity] ?? "bg-gray-50 text-gray-500 border-gray-200"}`}>
                    {row.severity}
                  </span>
                </td>

                {/* Count */}
                <td className="py-3 px-4 text-right">
                  <span className={`text-[13px] font-bold ${row.severity === "hard" ? "text-red-600" : "text-amber-600"}`}>
                    {row.count}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}