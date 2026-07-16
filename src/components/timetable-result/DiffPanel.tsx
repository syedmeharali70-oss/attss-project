"use client";

/**
 * src/components/timetable-result/DiffPanel.tsx
 *
 * Slide-over panel showing the structured diff between two TimetableVersion
 * snapshots. Calls GET /api/timetable-versions/[versionId]/diff?compareWith=[versionId].
 *
 * Groups results into three sections:
 *   • Changed   — entries in both versions with different assignments
 *   • Only in A — entries in version A absent in B
 *   • Only in B — entries in version B absent in A
 *
 * Display names (faculty, room, slot) come from the API's dimension joins.
 */

import React, { useEffect, useState } from "react";
import { X, GitCompare, ArrowRight, AlertCircle, Loader2 } from "lucide-react";

// ── Types mirroring the diffService response ──────────────────────────────────

interface FacultyDisplay { facultyId: number; fullName: string; employeeCode: string; }
interface RoomDisplay    { roomId: number; roomNumber: string; building: { code: string }; }
interface SlotDisplay    { slotId: number; dayOfWeek: string; startTime: string; durationMins: number; }
interface SectionDisplay { sectionLabel: string; semesterNumber: number; }
interface CourseDisplay  { code: string; name: string; }

interface ChangedField<T> { before: T; after: T; }

interface DiffOnlyEntry {
  entryId:  number;
  section:  SectionDisplay;
  course:   CourseDisplay;
  faculty:  FacultyDisplay;
  room:     RoomDisplay;
  slot:     SlotDisplay;
}

interface DiffChangedEntry {
  entryId:  number;
  section:  SectionDisplay;
  course:   CourseDisplay;
  faculty:  ChangedField<FacultyDisplay> | null;
  room:     ChangedField<RoomDisplay>    | null;
  slot:     ChangedField<SlotDisplay>    | null;
}

interface VersionMeta {
  versionId:     number;
  versionNumber: number;
  label:         string;
  entryCount:    number;
}

interface DiffData {
  versionA:       VersionMeta;
  versionB:       VersionMeta;
  onlyInA:        DiffOnlyEntry[];
  onlyInB:        DiffOnlyEntry[];
  changed:        DiffChangedEntry[];
  unchangedCount: number;
  summary:        { changedCount: number; onlyInACount: number; onlyInBCount: number; unchangedCount: number };
}

// ── Props ─────────────────────────────────────────────────────────────────────

export interface DiffPanelProps {
  versionIdA:     number;
  versionIdB:     number;
  getAuthHeaders: () => Record<string, string>;
  onClose:        () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function slotLabel(slot: SlotDisplay): string {
  const t = new Date(slot.startTime);
  return `${slot.dayOfWeek} ${t.getUTCHours().toString().padStart(2, "0")}:${t.getUTCMinutes().toString().padStart(2, "0")}`;
}

function OnlyEntryRow({ entry }: { entry: DiffOnlyEntry }) {
  return (
    <div className="py-2.5 border-b border-gray-50 last:border-0">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] font-semibold text-gray-700">
          {entry.section.sectionLabel} · Sem {entry.section.semesterNumber}
        </span>
        <span className="text-[10px] text-gray-400">#{entry.entryId}</span>
      </div>
      <p className="text-[11px] text-gray-500">{entry.course.code} — {entry.course.name}</p>
      <p className="text-[11px] text-gray-400 mt-0.5">
        {entry.faculty.fullName} · {entry.room.building.code}-{entry.room.roomNumber} · {slotLabel(entry.slot)}
      </p>
    </div>
  );
}

function ChangedRow({ entry }: { entry: DiffChangedEntry }) {
  return (
    <div className="py-2.5 border-b border-gray-50 last:border-0">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] font-semibold text-gray-700">
          {entry.section.sectionLabel} · Sem {entry.section.semesterNumber}
        </span>
        <span className="text-[10px] text-gray-400">#{entry.entryId}</span>
      </div>
      <p className="text-[11px] text-gray-500 mb-1.5">{entry.course.code} — {entry.course.name}</p>
      {entry.faculty && (
        <div className="flex items-center gap-1.5 text-[11px] mb-1">
          <span className="text-gray-400 w-12 shrink-0">Faculty</span>
          <span className="text-gray-600">{entry.faculty.before.fullName}</span>
          <ArrowRight size={10} className="text-gray-300 shrink-0" />
          <span className="text-[#3B96FF] font-medium">{entry.faculty.after.fullName}</span>
        </div>
      )}
      {entry.room && (
        <div className="flex items-center gap-1.5 text-[11px] mb-1">
          <span className="text-gray-400 w-12 shrink-0">Room</span>
          <span className="text-gray-600">{entry.room.before.building.code}-{entry.room.before.roomNumber}</span>
          <ArrowRight size={10} className="text-gray-300 shrink-0" />
          <span className="text-[#3B96FF] font-medium">{entry.room.after.building.code}-{entry.room.after.roomNumber}</span>
        </div>
      )}
      {entry.slot && (
        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="text-gray-400 w-12 shrink-0">Slot</span>
          <span className="text-gray-600">{slotLabel(entry.slot.before)}</span>
          <ArrowRight size={10} className="text-gray-300 shrink-0" />
          <span className="text-[#3B96FF] font-medium">{slotLabel(entry.slot.after)}</span>
        </div>
      )}
    </div>
  );
}

// ── Panel ─────────────────────────────────────────────────────────────────────

export default function DiffPanel({ versionIdA, versionIdB, getAuthHeaders, onClose }: DiffPanelProps) {
  const [data,    setData]    = useState<DiffData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(
      `/api/timetable-versions/${versionIdA}/diff?compareWith=${versionIdB}`,
      { headers: getAuthHeaders() },
    )
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success) { setError(json.message ?? "Failed to load diff."); return; }
        setData(json.data);
      })
      .catch(() => { if (!cancelled) setError("Network error. Please try again."); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [versionIdA, versionIdB, getAuthHeaders]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />

      {/* Panel */}
      <div className="relative w-full max-w-xl h-full bg-white shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between p-5 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#EEF5FF] flex items-center justify-center">
              <GitCompare size={16} className="text-[#3B96FF]" />
            </div>
            <div>
              <h2 className="text-[14px] font-bold text-gray-950">Compare Versions</h2>
              {data && (
                <p className="text-[11px] text-gray-400 mt-0.5">
                  V{data.versionA.versionNumber} "{data.versionA.label}"
                  {" vs "}
                  V{data.versionB.versionNumber} "{data.versionB.label}"
                </p>
              )}
            </div>
          </div>
          <button onClick={onClose} className="text-gray-300 hover:text-gray-500 transition-colors mt-0.5">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading && (
            <div className="flex items-center justify-center h-32 text-gray-400">
              <Loader2 size={20} className="animate-spin mr-2" />
              <span className="text-[12px]">Loading diff…</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-100">
              <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
              <span className="text-[12px] text-red-600">{error}</span>
            </div>
          )}

          {data && !loading && (
            <div className="space-y-6">
              {/* Summary chips */}
              <div className="flex flex-wrap gap-2">
                {[
                  { label: `${data.summary.changedCount} changed`,    color: "bg-amber-50 text-amber-700 border-amber-100" },
                  { label: `${data.summary.onlyInACount} only in V${data.versionA.versionNumber}`, color: "bg-red-50 text-red-600 border-red-100" },
                  { label: `${data.summary.onlyInBCount} only in V${data.versionB.versionNumber}`, color: "bg-emerald-50 text-emerald-700 border-emerald-100" },
                  { label: `${data.summary.unchangedCount} unchanged`, color: "bg-gray-50 text-gray-500 border-gray-100" },
                ].map((chip) => (
                  <span key={chip.label} className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${chip.color}`}>
                    {chip.label}
                  </span>
                ))}
              </div>

              {/* Identical state */}
              {data.summary.changedCount === 0 &&
               data.summary.onlyInACount === 0 &&
               data.summary.onlyInBCount === 0 && (
                <p className="text-[12px] text-gray-400 text-center py-8">
                  These two versions are identical.
                </p>
              )}

              {/* Changed entries */}
              {data.changed.length > 0 && (
                <div>
                  <h3 className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-3">
                    Changed ({data.changed.length})
                  </h3>
                  <div className="bg-white rounded-xl border border-amber-100 px-4">
                    {data.changed.map((e) => <ChangedRow key={e.entryId} entry={e} />)}
                  </div>
                </div>
              )}

              {/* Only in A */}
              {data.onlyInA.length > 0 && (
                <div>
                  <h3 className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-3">
                    Only in V{data.versionA.versionNumber} ({data.onlyInA.length})
                  </h3>
                  <div className="bg-white rounded-xl border border-red-100 px-4">
                    {data.onlyInA.map((e) => <OnlyEntryRow key={e.entryId} entry={e} />)}
                  </div>
                </div>
              )}

              {/* Only in B */}
              {data.onlyInB.length > 0 && (
                <div>
                  <h3 className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-3">
                    Only in V{data.versionB.versionNumber} ({data.onlyInB.length})
                  </h3>
                  <div className="bg-white rounded-xl border border-emerald-100 px-4">
                    {data.onlyInB.map((e) => <OnlyEntryRow key={e.entryId} entry={e} />)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}