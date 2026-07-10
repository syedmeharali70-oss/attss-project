"use client";

/**
 * src/components/timetable-result/ViolationDetailTable.tsx
 *
 * Renders the full filtered list of constraint violations for a session.
 *
 * Each row shows severity, type, description, entry type, section, semester,
 * course, faculty, room, day, and time. Rows with entryId !== null include a
 * "View in Timetable" link that navigates to the timetable result page with the
 * section filter and override filter pre-applied, surfacing the affected entry.
 *
 * Rows where entryId is null (P2002-skipped genes) show "—" placeholders in
 * all entry-context columns — they never crash, never show broken links.
 *
 * The component is pure display — all filtering is applied by the parent page
 * before passing the `violations` prop. This keeps the component simple and
 * testable in isolation.
 */

import React from "react";
import Link  from "next/link";
import { ExternalLink } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ViolationRow {
  violationId:         number;
  sessionId:           number;
  severity:            string;
  violationType:       string;
  description:         string | null;
  entryId:             number | null;
  entryType:           string | null;
  sectionId:           number | null;
  sectionLabel:        string | null;
  semesterNumber:      number | null;
  courseCode:          string | null;
  courseName:          string | null;
  facultyFullName:     string | null;
  facultyEmployeeCode: string | null;
  roomNumber:          string | null;
  buildingCode:        string | null;
  dayOfWeek:           string | null;
  startTime:           string | null;
  endTime:             string | null;
}

interface ViolationDetailTableProps {
  violations: ViolationRow[];
  sessionId:  number;
}

// ── Badge colour maps ─────────────────────────────────────────────────────────

const SEVERITY_BADGE: Record<string, string> = {
  hard: "bg-red-50 text-red-600 border-red-100",
  soft: "bg-amber-50 text-amber-600 border-amber-100",
};

const ENTRY_TYPE_BADGE: Record<string, string> = {
  theory:   "bg-blue-50 text-blue-700 border-blue-100",
  lab:      "bg-emerald-50 text-emerald-700 border-emerald-100",
  tutorial: "bg-purple-50 text-purple-700 border-purple-100",
};

// ── Type label formatter ──────────────────────────────────────────────────────
function formatTypeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Null-safe cell ────────────────────────────────────────────────────────────
function Cell({ value }: { value: string | number | null }) {
  if (value === null || value === undefined) {
    return <span className="text-gray-300 font-medium">—</span>;
  }
  return <>{value}</>;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function ViolationDetailTable({
  violations,
  sessionId,
}: ViolationDetailTableProps) {
  if (violations.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="text-center py-16 px-6">
          <p className="text-[13px] font-bold text-gray-500 mb-1">No violations match your filters</p>
          <p className="text-[12px] text-gray-400">Adjust or clear the filters to see results.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50/70">
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[70px]">Severity</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Type</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Description</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[70px] text-center">Kind</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Section</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[60px]">Sem.</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Course</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Faculty</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Room</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[80px]">Day</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[80px]">Time</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[60px]"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {violations.map((v) => (
              <tr
                key={v.violationId}
                className={`transition-colors ${
                  v.severity === "hard"
                    ? "hover:bg-red-50/30"
                    : "hover:bg-amber-50/20"
                }`}
              >
                {/* Severity */}
                <td className="py-3 px-4">
                  <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize ${SEVERITY_BADGE[v.severity] ?? "bg-gray-50 text-gray-500 border-gray-200"}`}>
                    {v.severity}
                  </span>
                </td>

                {/* Type */}
                <td className="py-3 px-4">
                  <span className="text-[11px] font-semibold text-gray-700 block">
                    {formatTypeName(v.violationType)}
                  </span>
                  <span className="text-[10px] text-gray-400 font-mono hidden lg:block">
                    {v.violationType}
                  </span>
                </td>

                {/* Description */}
                <td className="py-3 px-4 max-w-[200px]">
                  <span
                    className="text-[11px] text-gray-600 block truncate"
                    title={v.description ?? undefined}
                  >
                    <Cell value={v.description} />
                  </span>
                </td>

                {/* Entry type badge */}
                <td className="py-3 px-4 text-center">
                  {v.entryType ? (
                    <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize ${ENTRY_TYPE_BADGE[v.entryType] ?? "bg-gray-50 text-gray-500 border-gray-200"}`}>
                      {v.entryType}
                    </span>
                  ) : (
                    <span className="text-gray-300 font-medium">—</span>
                  )}
                </td>

                {/* Section */}
                <td className="py-3 px-4">
                  <span className="text-[12px] font-semibold text-gray-700">
                    <Cell value={v.sectionLabel} />
                  </span>
                </td>

                {/* Semester */}
                <td className="py-3 px-4 text-center">
                  <span className="text-[12px] text-gray-600">
                    <Cell value={v.semesterNumber} />
                  </span>
                </td>

                {/* Course */}
                <td className="py-3 px-4">
                  <span className="text-[12px] font-semibold text-[#3B96FF] block">{v.courseCode ?? "—"}</span>
                  <span
                    className="text-[10px] text-gray-400 block truncate max-w-[140px]"
                    title={v.courseName ?? undefined}
                  >
                    {v.courseName ?? ""}
                  </span>
                </td>

                {/* Faculty */}
                <td className="py-3 px-4">
                  <span className="text-[11px] font-medium text-gray-700 block">
                    <Cell value={v.facultyFullName} />
                  </span>
                  {v.facultyEmployeeCode && (
                    <span className="text-[10px] text-gray-400 block">{v.facultyEmployeeCode}</span>
                  )}
                </td>

                {/* Room */}
                <td className="py-3 px-4">
                  <span className="text-[11px] font-medium text-gray-700">
                    {v.buildingCode && v.roomNumber
                      ? `${v.buildingCode}-${v.roomNumber}`
                      : "—"}
                  </span>
                </td>

                {/* Day */}
                <td className="py-3 px-4">
                  <span className="text-[11px] text-gray-600">
                    <Cell value={v.dayOfWeek} />
                  </span>
                </td>

                {/* Time */}
                <td className="py-3 px-4 whitespace-nowrap">
                  {v.startTime && v.endTime ? (
                    <span className="text-[11px] text-gray-600">
                      {v.startTime}–{v.endTime}
                    </span>
                  ) : (
                    <span className="text-gray-300 font-medium">—</span>
                  )}
                </td>

                {/* View in Timetable action */}
                <td className="py-3 px-4 text-right">
                  {v.entryId !== null && v.sectionId !== null ? (
                    <Link
                      href={`/timetable-result/${sessionId}?section=${v.sectionId}&override=true`}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#3B96FF] hover:text-[#1A6FD4] transition-colors"
                      title="View this section's overrides in the timetable grid"
                    >
                      <ExternalLink size={11} />
                      View
                    </Link>
                  ) : (
                    <span className="text-gray-300 text-[10px]">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}