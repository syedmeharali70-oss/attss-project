"use client";

/**
 * src/components/timetable-result/TimetableFilters.tsx
 *
 * Filter controls for the timetable grid. All filtering is client-side —
 * the parent page holds the full entry dataset and passes it here so filter
 * options can be derived without extra API calls.
 *
 * The parent controls the filter state and handles URL param persistence.
 */

import React, { useMemo } from "react";
import { SlidersHorizontal, X } from "lucide-react";

export interface FilterState {
  dayOfWeek:  string;
  sectionId:  string;   // "" = all, or stringified number
  facultyId:  string;
  roomId:     string;
  entryType:  string;
  isOverride: string;   // "" | "true" | "false"
}

export const EMPTY_FILTER: FilterState = {
  dayOfWeek:  "",
  sectionId:  "",
  facultyId:  "",
  roomId:     "",
  entryType:  "",
  isOverride: "",
};

export interface TimetableEntry {
  entryId:             number;
  sectionId:           number;
  sectionLabel:        string;
  programCode:         string;
  semesterNumber:      number;
  shift:               string;
  courseId:            number;
  courseCode:          string;
  courseName:          string;
  courseType:          string;
  facultyId:           number;
  facultyFullName:     string;
  facultyEmployeeCode: string;
  roomId:              number;
  roomNumber:          string;
  buildingCode:        string;
  buildingName:        string;
  dayOfWeek:           string;
  startTime:           string;
  endTime:             string;
  durationMins:        number;
  entryType:           string;
  isOverride:          boolean;
  isManuallyEdited:    boolean;
  sessionId:           number;
  slotId:              number;
  roomType:            string;
  curriculumVersionLabel: string;
  violations?: Array<{
    violationId:   number;
    severity:      string;
    violationType: string;
    description:   string | null;
  }>;
}

interface TimetableFiltersProps {
  entries:    TimetableEntry[];
  filter:     FilterState;
  onChange:   (next: FilterState) => void;
  resultCount: number;
}

const DAYS_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function TimetableFilters({
  entries,
  filter,
  onChange,
  resultCount,
}: TimetableFiltersProps) {
  // Derive unique options from the full entry dataset — no extra API calls
  const sections = useMemo(() => {
    const seen = new Map<number, string>();
    entries.forEach((e) => {
      if (!seen.has(e.sectionId)) {
        seen.set(e.sectionId, `${e.programCode}-Sem${e.semesterNumber}${e.sectionLabel}`);
      }
    });
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [entries]);

  const faculty = useMemo(() => {
    const seen = new Map<number, string>();
    entries.forEach((e) => {
      if (!seen.has(e.facultyId)) {
        seen.set(e.facultyId, `${e.facultyEmployeeCode} — ${e.facultyFullName}`);
      }
    });
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [entries]);

  const rooms = useMemo(() => {
    const seen = new Map<number, string>();
    entries.forEach((e) => {
      if (!seen.has(e.roomId)) {
        seen.set(e.roomId, `${e.buildingCode}-${e.roomNumber}`);
      }
    });
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [entries]);

  // Entry types present in this dataset — derived dynamically, not hardcoded.
  // Capitalises the first letter for display (theory → Theory).
  const entryTypes = useMemo(() => {
    const seen = new Set<string>();
    entries.forEach((e) => { if (e.entryType) seen.add(e.entryType); });
    return [...seen].sort();
  }, [entries]);

  const hasActiveFilter = Object.values(filter).some((v) => v !== "");

  const set = (key: keyof FilterState, value: string) =>
    onChange({ ...filter, [key]: value });

  const reset = () => onChange(EMPTY_FILTER);

  if (entries.length === 0) return null;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] p-5">

      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2 text-[13px] font-bold text-gray-700">
          <SlidersHorizontal size={15} className="text-[#3B96FF]" />
          Filters
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            {resultCount} {resultCount === 1 ? "entry" : "entries"}
          </span>
          {hasActiveFilter && (
            <button
              onClick={reset}
              className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-red-500 font-medium transition-colors"
            >
              <X size={12} />
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">

        {/* Day */}
        <select
          value={filter.dayOfWeek}
          onChange={(e) => set("dayOfWeek", e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-[12px] font-medium text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value="">All Days</option>
          {DAYS_ORDER.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>

        {/* Section */}
        <select
          value={filter.sectionId}
          onChange={(e) => set("sectionId", e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-[12px] font-medium text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value="">All Sections</option>
          {sections.map(([id, label]) => (
            <option key={id} value={String(id)}>{label}</option>
          ))}
        </select>

        {/* Faculty */}
        <select
          value={filter.facultyId}
          onChange={(e) => set("facultyId", e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-[12px] font-medium text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value="">All Faculty</option>
          {faculty.map(([id, label]) => (
            <option key={id} value={String(id)}>{label}</option>
          ))}
        </select>

        {/* Room */}
        <select
          value={filter.roomId}
          onChange={(e) => set("roomId", e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-[12px] font-medium text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value="">All Rooms</option>
          {rooms.map(([id, label]) => (
            <option key={id} value={String(id)}>{label}</option>
          ))}
        </select>

        {/* Entry type */}
        <select
          value={filter.entryType}
          onChange={(e) => set("entryType", e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-[12px] font-medium text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value="">All Types</option>
          {entryTypes.map((t) => (
            <option key={t} value={t}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </option>
          ))}
        </select>

        {/* Override */}
        <select
          value={filter.isOverride}
          onChange={(e) => set("isOverride", e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-[12px] font-medium text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value="">All Entries</option>
          <option value="true">Overrides only</option>
          <option value="false">No overrides</option>
        </select>

      </div>
    </div>
  );
}