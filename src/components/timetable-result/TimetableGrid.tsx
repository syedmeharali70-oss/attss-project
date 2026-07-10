"use client";

/**
 * src/components/timetable-result/TimetableGrid.tsx
 *
 * Renders the timetable as a flat, scrollable table ordered by
 * Monday → Saturday, time slot, then section. Override entries are visually
 * distinguished with an amber left border and badge.
 *
 * The grid is intentionally a flat list (not a 2D day/time matrix) because:
 *   1. The number of sections and rooms can vary widely — a matrix would be
 *      very wide for large schedules.
 *   2. The flat list works correctly with all filter combinations.
 *   3. Phase 23 (Export) maps directly to this flat structure.
 */

import React from "react";
import { AlertTriangle } from "lucide-react";
import type { TimetableEntry } from "./TimetableFilters";

interface TimetableGridProps {
  entries: TimetableEntry[];
}

const ENTRY_TYPE_COLORS: Record<string, string> = {
  theory:   "bg-blue-50 text-blue-700 border-blue-100",
  lab:      "bg-emerald-50 text-emerald-700 border-emerald-100",
  tutorial: "bg-purple-50 text-purple-700 border-purple-100",
};

const SEVERITY_COLORS: Record<string, string> = {
  hard: "bg-red-50 text-red-600 border-red-100",
  soft: "bg-amber-50 text-amber-600 border-amber-100",
};

// Group entries by day for visual day headers
const DAY_ORDER: Record<string, number> = {
  Monday: 0, Tuesday: 1, Wednesday: 2, Thursday: 3, Friday: 4, Saturday: 5,
};

interface DayGroup {
  day:     string;
  entries: TimetableEntry[];
}

function groupByDay(entries: TimetableEntry[]): DayGroup[] {
  // Defensive sort: Day → Start Time → Section label.
  // Ensures correct grid order even if the caller or API returns entries in a
  // different sequence (e.g., after future caching or reordering changes).
  const sorted = [...entries].sort((a, b) => {
    const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 9) - (DAY_ORDER[b.dayOfWeek] ?? 9);
    if (dayDiff !== 0) return dayDiff;
    const timeDiff = a.startTime.localeCompare(b.startTime);   // HH:MM → lexicographic = chronological
    if (timeDiff !== 0) return timeDiff;
    return a.sectionLabel.localeCompare(b.sectionLabel);
  });

  const map = new Map<string, TimetableEntry[]>();
  for (const e of sorted) {
    const arr = map.get(e.dayOfWeek) ?? [];
    arr.push(e);
    map.set(e.dayOfWeek, arr);
  }

  // Preserve the insertion order from the sorted array (Map preserves insertion
  // order in JS), so day groups already appear in Monday → Saturday order.
  return [...map.entries()].map(([day, entries]) => ({ day, entries }));
}

export default function TimetableGrid({ entries }: TimetableGridProps) {
  if (entries.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="text-center py-16 px-6">
          <p className="text-[13px] font-bold text-gray-500 mb-1">No entries match your filters</p>
          <p className="text-[12px] text-gray-400">Adjust or clear the filters to see results.</p>
        </div>
      </div>
    );
  }

  const groups = groupByDay(entries);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50/70">
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[90px]">Time</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Section</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Course</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Faculty</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Room</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center w-[80px]">Type</th>
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[70px]">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {groups.map(({ day, entries: dayEntries }) => (
              <React.Fragment key={day}>
                {/* Day separator row */}
                <tr>
                  <td
                    colSpan={7}
                    className="py-2 px-4 text-[11px] font-bold text-[#3B96FF] bg-[#F0F7FF] uppercase tracking-widest border-y border-[#E6F2FF]"
                  >
                    {day}
                  </td>
                </tr>
                {/* Entry rows for this day */}
                {dayEntries.map((entry) => (
                  <TimetableEntryRow key={entry.entryId} entry={entry} />
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Entry row ─────────────────────────────────────────────────────────────────

interface TimetableEntryRowProps {
  entry: TimetableEntry;
}

function TimetableEntryRow({ entry }: TimetableEntryRowProps) {
  const isOverride    = entry.isOverride;
  const hasViolations = entry.violations.length > 0;

  return (
    <tr
      className={`transition-colors group ${
        isOverride
          ? "bg-amber-50/40 hover:bg-amber-50/70 border-l-2 border-l-amber-400"
          : "hover:bg-gray-50/60"
      }`}
    >
      {/* Time slot */}
      <td className="py-3.5 px-4 whitespace-nowrap">
        <span className="text-[12px] font-bold text-gray-700 block">{entry.startTime}</span>
        <span className="text-[10px] text-gray-400">{entry.endTime}</span>
      </td>

      {/* Section */}
      <td className="py-3.5 px-4">
        <span className="text-[12px] font-bold text-gray-800 block">
          {entry.programCode}-Sem{entry.semesterNumber}{entry.sectionLabel}
        </span>
        <span className="text-[10px] text-gray-400">{entry.shift}</span>
      </td>

      {/* Course */}
      <td className="py-3.5 px-4">
        <span className="text-[12px] font-bold text-[#3B96FF] block">{entry.courseCode}</span>
        <span className="text-[11px] text-gray-400 font-normal max-w-[180px] truncate block" title={entry.courseName}>
          {entry.courseName}
        </span>
      </td>

      {/* Faculty */}
      <td className="py-3.5 px-4">
        <span className="text-[12px] font-semibold text-gray-700 block">{entry.facultyFullName}</span>
        <span className="text-[10px] text-gray-400">{entry.facultyEmployeeCode}</span>
      </td>

      {/* Room */}
      <td className="py-3.5 px-4">
        <span className="text-[12px] font-semibold text-gray-700 block">
          {entry.buildingCode}-{entry.roomNumber}
        </span>
        <span className="text-[10px] text-gray-400 capitalize">{entry.roomType.replace("_", " ")}</span>
      </td>

      {/* Entry type badge */}
      <td className="py-3.5 px-4 text-center">
        <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize ${ENTRY_TYPE_COLORS[entry.entryType] ?? "bg-gray-50 text-gray-500 border-gray-200"}`}>
          {entry.entryType}
        </span>
      </td>

      {/* Status / violations */}
      <td className="py-3.5 px-4">
        {isOverride ? (
          <div className="group/tip relative inline-block">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border bg-amber-50 text-amber-600 border-amber-200 cursor-help">
              <AlertTriangle size={10} />
              Override
            </span>
            {/* Violations tooltip */}
            {hasViolations && (
              <div className="absolute bottom-full left-0 mb-2 w-64 bg-gray-900 text-white text-[11px] rounded-xl p-3 shadow-lg opacity-0 group-hover/tip:opacity-100 transition-opacity pointer-events-none z-10">
                <p className="font-bold mb-1.5 text-[10px] uppercase tracking-wider text-gray-400">Violations</p>
                {entry.violations.map((v) => (
                  <div key={v.violationId} className="flex items-start gap-1.5 mb-1 last:mb-0">
                    <span className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 mt-0.5 ${SEVERITY_COLORS[v.severity] ?? ""}`}>
                      {v.severity}
                    </span>
                    <span className="text-gray-300 leading-tight">{v.description ?? v.violationType}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <span className="text-[10px] text-gray-300 font-medium">—</span>
        )}
      </td>
    </tr>
  );
}