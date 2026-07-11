"use client";

/**
 * src/components/timetable-result/SwapEntriesModal.tsx
 *
 * Confirmation modal for swapping one field (faculty, room, or slot) between
 * two timetable entries. The admin selects both entries by clicking them in
 * the TimetableGrid; the parent page passes them here once both are chosen.
 *
 * Submits POST /api/timetable-entries/swap.
 * On success, calls onSuccess(updatedEntryA, updatedEntryB) so the parent
 * page can update both entries in-place without a full reload.
 */

import { useState, useRef, useCallback } from "react";
import { X, ArrowLeftRight, AlertCircle } from "lucide-react";
import type { TimetableEntry } from "./TimetableFilters";

type SwapField = "faculty" | "room" | "slot";

interface SwapEntriesModalProps {
  entryA:         TimetableEntry;
  entryB:         TimetableEntry;
  onClose:        () => void;
  onSuccess:      (updatedA: TimetableEntry, updatedB: TimetableEntry) => void;
  getAuthHeaders: () => Record<string, string>;
}

const SWAP_FIELD_LABELS: Record<SwapField, string> = {
  faculty: "Faculty assignment",
  room:    "Room assignment",
  slot:    "Time slot",
};

export default function SwapEntriesModal({
  entryA,
  entryB,
  onClose,
  onSuccess,
  getAuthHeaders,
}: SwapEntriesModalProps) {
  const [swapField,  setSwapField]  = useState<SwapField>("slot");
  const [editReason, setEditReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error,      setError]      = useState<string | null>(null);
  const lockRef = useRef(false);

  const handleSwap = useCallback(async () => {
    if (submitting || lockRef.current) return;
    lockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const res  = await fetch("/api/timetable-entries/swap", {
        method:  "POST",
        headers: getAuthHeaders(),
        body:    JSON.stringify({
          entryIdA:   entryA.entryId,
          entryIdB:   entryB.entryId,
          swapField,
          editReason: editReason.trim() || null,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.message ?? "Failed to swap entries.");
        return;
      }

      // Build updated local entry shapes from the API response.
      // The API returns only FK IDs. Display fields are derived from the swap
      // partner's original values: A's new display = B's old display and vice versa.
      const updatedA: TimetableEntry = {
        ...entryA,
        // IDs from API response
        facultyId:           data.data.entryA.facultyId,
        roomId:              data.data.entryA.roomId,
        slotId:              data.data.entryA.slotId,
        isManuallyEdited:    data.data.entryA.isManuallyEdited,
        // Display fields: take from the entry that held the value before the swap
        ...(swapField === 'faculty' && {
          facultyFullName:     entryB.facultyFullName,
          facultyEmployeeCode: entryB.facultyEmployeeCode,
        }),
        ...(swapField === 'room' && {
          roomNumber:  entryB.roomNumber,
          buildingCode: entryB.buildingCode,
          buildingName: entryB.buildingName,
          roomType:    entryB.roomType,
        }),
        ...(swapField === 'slot' && {
          dayOfWeek:    entryB.dayOfWeek,
          startTime:    entryB.startTime,
          endTime:      entryB.endTime,
          durationMins: entryB.durationMins,
        }),
      };
      const updatedB: TimetableEntry = {
        ...entryB,
        facultyId:           data.data.entryB.facultyId,
        roomId:              data.data.entryB.roomId,
        slotId:              data.data.entryB.slotId,
        isManuallyEdited:    data.data.entryB.isManuallyEdited,
        ...(swapField === 'faculty' && {
          facultyFullName:     entryA.facultyFullName,
          facultyEmployeeCode: entryA.facultyEmployeeCode,
        }),
        ...(swapField === 'room' && {
          roomNumber:  entryA.roomNumber,
          buildingCode: entryA.buildingCode,
          buildingName: entryA.buildingName,
          roomType:    entryA.roomType,
        }),
        ...(swapField === 'slot' && {
          dayOfWeek:    entryA.dayOfWeek,
          startTime:    entryA.startTime,
          endTime:      entryA.endTime,
          durationMins: entryA.durationMins,
        }),
      };

      onSuccess(updatedA, updatedB);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
      lockRef.current = false;
    }
  }, [submitting, swapField, editReason, entryA, entryB, getAuthHeaders, onSuccess]);

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full border border-gray-100 text-gray-700">

        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center">
          <div className="flex items-center gap-2.5">
            <ArrowLeftRight size={15} className="text-[#3B96FF]" />
            <h3 className="text-[14px] font-bold text-gray-950">Swap Entries</h3>
          </div>
          <button onClick={onClose} disabled={submitting} className="text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-50">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">

          {/* Error */}
          {error && (
            <div className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Entry pair */}
          <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-center">
            <EntryCard label="Entry A" entry={entryA} />
            <div className="text-gray-300">
              <ArrowLeftRight size={18} />
            </div>
            <EntryCard label="Entry B" entry={entryB} />
          </div>

          {/* Swap field selector */}
          <div>
            <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-2">What to swap</p>
            <div className="flex gap-2">
              {(["slot", "faculty", "room"] as SwapField[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setSwapField(f)}
                  disabled={submitting}
                  className={`flex-1 py-2 rounded-xl text-[12px] font-bold border transition-all ${
                    swapField === f
                      ? "bg-[#3B96FF] text-white border-[#3B96FF]"
                      : "bg-white text-gray-500 border-gray-200 hover:border-[#3B96FF] hover:text-[#3B96FF]"
                  } disabled:opacity-50`}
                >
                  {SWAP_FIELD_LABELS[f].split(" ")[0]}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-gray-400 mt-1.5">{SWAP_FIELD_LABELS[swapField]} will be exchanged between the two entries.</p>
          </div>

          {/* Edit reason */}
          <div>
            <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1.5">
              Reason <span className="text-gray-300 font-normal normal-case">(optional)</span>
            </label>
            <input
              type="text"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              maxLength={500}
              disabled={submitting}
              placeholder="e.g. Lab equipment issue in original room"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[12px] text-gray-700 placeholder-gray-300 bg-white focus:outline-none focus:border-[#3B96FF] transition-all disabled:opacity-50"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-50 flex justify-end gap-3 bg-gray-50/50">
          <button
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-[12px] font-bold text-gray-500 hover:text-gray-700 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSwap}
            disabled={submitting}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#3B96FF] text-white text-[12px] font-bold hover:bg-[#1A6FD4] transition-colors disabled:opacity-50"
          >
            {submitting ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Swapping…
              </>
            ) : (
              <>
                <ArrowLeftRight size={13} />
                Confirm Swap
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Mini entry card ────────────────────────────────────────────────────────────

function EntryCard({ label, entry }: { label: string; entry: TimetableEntry }) {
  return (
    <div className="bg-gray-50 rounded-xl p-3 text-[11px] space-y-0.5">
      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">{label}</p>
      <p className="font-bold text-gray-800">{entry.courseCode}</p>
      <p className="text-gray-500">{entry.programCode}-Sem{entry.semesterNumber}{entry.sectionLabel}</p>
      <p className="text-gray-400">{entry.dayOfWeek} {entry.startTime}–{entry.endTime}</p>
      <p className="text-gray-400 truncate">{entry.facultyFullName}</p>
      <p className="text-gray-400">{entry.buildingCode}-{entry.roomNumber}</p>
    </div>
  );
}