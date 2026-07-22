"use client";

/**
 * src/components/timetable-result/TimetableGrid.tsx
 *
 * Renders the timetable as a flat, scrollable table ordered by
 * Monday → Saturday, time slot, then section. Override entries are visually
 * distinguished with an amber left border and badge.
 *
 * When a session is 'completed' or 'published' and the caller provides
 * onEditEntry / onSwapRequest, each row shows hover-revealed action buttons:
 *   ✎ (Edit)  — opens the EditEntryModal for that entry
 *   ⇌ (Swap)  — initiates two-entry swap selection
 *
 * Entries where isManuallyEdited = true are marked with a small ✎ badge in
 * the Status column so administrators can see which entries differ from the
 * original scheduler output.
 */

import React from "react";
import { AlertTriangle, Pencil, ArrowLeftRight } from "lucide-react";
import type { TimetableEntry } from "./TimetableFilters";

interface TimetableGridProps {
  entries:        TimetableEntry[];
  sessionStatus?: string;
  onEditEntry?:   (entry: TimetableEntry) => void;
  onSwapRequest?: (entry: TimetableEntry) => void;
  swapPending?:   TimetableEntry | null;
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

const DAY_ORDER: Record<string, number> = {
  Monday: 0, Tuesday: 1, Wednesday: 2, Thursday: 3, Friday: 4, Saturday: 5,
};

interface DayGroup {
  day:     string;
  entries: TimetableEntry[];
}

function groupByDay(entries: TimetableEntry[]): DayGroup[] {
  const sorted = [...entries].sort((a, b) => {
    const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 9) - (DAY_ORDER[b.dayOfWeek] ?? 9);
    if (dayDiff !== 0) return dayDiff;
    const timeDiff = a.startTime.localeCompare(b.startTime);
    if (timeDiff !== 0) return timeDiff;
    return a.sectionLabel.localeCompare(b.sectionLabel);
  });

  const map = new Map<string, TimetableEntry[]>();
  for (const e of sorted) {
    const arr = map.get(e.dayOfWeek) ?? [];
    arr.push(e);
    map.set(e.dayOfWeek, arr);
  }

  return [...map.entries()].map(([day, entries]) => ({ day, entries }));
}

export default function TimetableGrid({
  entries,
  sessionStatus,
  onEditEntry,
  onSwapRequest,
  swapPending,
}: TimetableGridProps) {
  const canEdit =
    (sessionStatus === "completed" || sessionStatus === "published") &&
    !!onEditEntry;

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
      {swapPending && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-[#E6F2FF] border-b border-[#C8E0FF] text-[12px] font-bold text-[#3B96FF]">
          <ArrowLeftRight size={13} />
          Swap started — click a second entry to complete the swap, or press Escape to cancel.
        </div>
      )}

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
              <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[90px]">Status</th>
              {canEdit && (
                <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider w-[72px] text-right">Edit</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {groups.map(({ day, entries: dayEntries }) => (
              <React.Fragment key={day}>
                <tr>
                  <td
                    colSpan={canEdit ? 8 : 7}
                    className="py-2 px-4 text-[11px] font-bold text-[#3B96FF] bg-[#F0F7FF] uppercase tracking-widest border-y border-[#E6F2FF]"
                  >
                    {day}
                  </td>
                </tr>
                {dayEntries.map((entry) => (
                  <TimetableEntryRow
                    key={entry.entryId}
                    entry={entry}
                    canEdit={canEdit}
                    isSwapPending={swapPending?.entryId === entry.entryId}
                    onEdit={onEditEntry}
                    onSwap={onSwapRequest}
                  />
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
  entry:         TimetableEntry;
  canEdit:       boolean;
  isSwapPending: boolean;
  onEdit?:       (entry: TimetableEntry) => void;
  onSwap?:       (entry: TimetableEntry) => void;
}

function TimetableEntryRow({ entry, canEdit, isSwapPending, onEdit, onSwap }: TimetableEntryRowProps) {
  const isOverride       = entry.isOverride;
  const isManuallyEdited = entry.isManuallyEdited;
  const hasViolations    = (entry.violations?.length ?? 0) > 0;

  const rowBg = isSwapPending
    ? "bg-[#E6F2FF] border-l-2 border-l-[#3B96FF]"
    : isOverride
    ? "bg-amber-50/40 hover:bg-amber-50/70 border-l-2 border-l-amber-400"
    : "hover:bg-gray-50/60";

  return (
    <tr className={`transition-colors group ${rowBg}`}>
      <td className="py-3.5 px-4 whitespace-nowrap">
        <span className="text-[12px] font-bold text-gray-700 block">{entry.startTime}</span>
        <span className="text-[10px] text-gray-400">{entry.endTime}</span>
      </td>

      <td className="py-3.5 px-4">
        <span className="text-[12px] font-bold text-gray-800 block">
          {entry.programCode}-Sem{entry.semesterNumber}{entry.sectionLabel}
        </span>
        <span className="text-[10px] text-gray-400">{entry.shift}</span>
      </td>

      <td className="py-3.5 px-4">
        <span className="text-[12px] font-bold text-[#3B96FF] block">{entry.courseCode}</span>
        <span className="text-[11px] text-gray-400 font-normal max-w-[180px] truncate block" title={entry.courseName}>
          {entry.courseName}
        </span>
      </td>

      <td className="py-3.5 px-4">
        <span className="text-[12px] font-semibold text-gray-700 block">{entry.facultyFullName}</span>
        <span className="text-[10px] text-gray-400">{entry.facultyEmployeeCode}</span>
      </td>

      <td className="py-3.5 px-4">
        <span className="text-[12px] font-semibold text-gray-700 block">
          {entry.buildingCode}-{entry.roomNumber}
        </span>
        <span className="text-[10px] text-gray-400 capitalize">{entry.roomType.replace("_", " ")}</span>
      </td>

      <td className="py-3.5 px-4 text-center">
        <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize ${ENTRY_TYPE_COLORS[entry.entryType] ?? "bg-gray-50 text-gray-500 border-gray-200"}`}>
          {entry.entryType}
        </span>
      </td>

      <td className="py-3.5 px-4">
        <div className="flex flex-col gap-1">
          {isOverride && (
            <div className="group/tip relative inline-block">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border bg-amber-50 text-amber-600 border-amber-200 cursor-help">
                <AlertTriangle size={10} />
                Override
              </span>
              {hasViolations && (
                <div className="absolute bottom-full left-0 mb-2 w-64 bg-gray-900 text-white text-[11px] rounded-xl p-3 shadow-lg opacity-0 group-hover/tip:opacity-100 transition-opacity pointer-events-none z-10">
                  <p className="font-bold mb-1.5 text-[10px] uppercase tracking-wider text-gray-400">Violations</p>
                  {entry.violations?.map((v) => (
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
          )}
          {isManuallyEdited && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border bg-teal-50 text-teal-600 border-teal-200 w-fit">
              <Pencil size={9} />
              Edited
            </span>
          )}
          {!isOverride && !isManuallyEdited && (
            <span className="text-[10px] text-gray-300 font-medium">—</span>
          )}
        </div>
      </td>

      {canEdit && (
        <td className="py-3.5 px-4 text-right">
          <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => onEdit?.(entry)}
              className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-[#3B96FF] transition-colors"
              title="Edit this entry"
            >
              <Pencil size={13} />
            </button>
            <button
              onClick={() => onSwap?.(entry)}
              className={`p-1.5 rounded-lg transition-colors ${
                isSwapPending
                  ? "bg-[#3B96FF] text-white"
                  : "text-gray-400 hover:bg-gray-100 hover:text-[#3B96FF]"
              }`}
              title={isSwapPending ? "First entry selected — click another to swap" : "Start a swap with this entry"}
            >
              <ArrowLeftRight size={13} />
            </button>
          </div>
        </td>
      )}
    </tr>
  );
}