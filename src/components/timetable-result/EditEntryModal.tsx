"use client";

/**
 * src/components/timetable-result/EditEntryModal.tsx
 *
 * Modal for manually editing a single timetable entry's faculty, room, or
 * slot assignment. Submits PATCH /api/timetable-entries/[entryId].
 *
 * On success, calls onSuccess(updatedEntry) so the parent page can update
 * the entry in-place in the local entries state without a full reload.
 */

import { useState, useRef, useCallback } from "react";
import { X, Pencil, AlertCircle } from "lucide-react";
import type { TimetableEntry } from "./TimetableFilters";

export interface FacultyOption { facultyId: number; fullName: string; employeeCode: string; }
export interface RoomOption    { roomId: number; roomNumber: string; buildingCode: string; }
export interface SlotOption    { slotId: number; dayOfWeek: string; startTime: string; endTime: string; }

interface EditEntryModalProps {
  entry:          TimetableEntry;
  faculties:      FacultyOption[];
  rooms:          RoomOption[];
  slots:          SlotOption[];
  onClose:        () => void;
  onSuccess:      (updated: TimetableEntry) => void;
  getAuthHeaders: () => Record<string, string>;
}

export default function EditEntryModal({
  entry,
  faculties,
  rooms,
  slots,
  onClose,
  onSuccess,
  getAuthHeaders,
}: EditEntryModalProps) {
  const [facultyId,   setFacultyId]   = useState<number>(entry.facultyId);
  const [roomId,      setRoomId]      = useState<number>(entry.roomId);
  const [slotId,      setSlotId]      = useState<number>(entry.slotId);
  const [editReason,  setEditReason]  = useState("");
  const [submitting,  setSubmitting]  = useState(false);
  const [error,       setError]       = useState<string | null>(null);
  const lockRef = useRef(false);

  // Dirty check — at least one field must have changed
  const isDirty =
    facultyId !== entry.facultyId ||
    roomId    !== entry.roomId    ||
    slotId    !== entry.slotId;

  const handleSave = useCallback(async () => {
    if (submitting || lockRef.current || !isDirty) return;
    lockRef.current = true;
    setSubmitting(true);
    setError(null);

    const body: Record<string, number | string | null> = {};
    if (facultyId !== entry.facultyId) body.facultyId = facultyId;
    if (roomId    !== entry.roomId)    body.roomId    = roomId;
    if (slotId    !== entry.slotId)    body.slotId    = slotId;
    if (editReason.trim())             body.editReason = editReason.trim();

    try {
      const res  = await fetch(`/api/timetable-entries/${entry.entryId}`, {
        method:  "PATCH",
        headers: getAuthHeaders(),
        body:    JSON.stringify(body),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.message ?? "Failed to update entry.");
        return;
      }

      // Resolve display labels for changed fields from the local option lists.
      // The API response contains only FK IDs; the lists hold the display values.
      const newFaculty = faculties.find((f) => f.facultyId === data.data.facultyId);
      const newRoom    = rooms.find((r) => r.roomId === data.data.roomId);
      const newSlot    = slots.find((s) => s.slotId === data.data.slotId);

      const updatedEntry: TimetableEntry = {
        ...entry,
        facultyId:           data.data.facultyId,
        facultyFullName:     newFaculty?.fullName     ?? entry.facultyFullName,
        facultyEmployeeCode: newFaculty?.employeeCode ?? entry.facultyEmployeeCode,
        roomId:              data.data.roomId,
        roomNumber:          newRoom?.roomNumber   ?? entry.roomNumber,
        buildingCode:        newRoom?.buildingCode ?? entry.buildingCode,
        slotId:              data.data.slotId,
        dayOfWeek:           newSlot?.dayOfWeek ?? entry.dayOfWeek,
        startTime:           newSlot?.startTime ?? entry.startTime,
        endTime:             newSlot?.endTime   ?? entry.endTime,
        isManuallyEdited:    data.data.isManuallyEdited,
      };

      onSuccess(updatedEntry);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
      lockRef.current = false;
    }
  }, [submitting, isDirty, facultyId, roomId, slotId, editReason,
      entry, getAuthHeaders, onSuccess, faculties, rooms, slots]);

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-md w-full border border-gray-100 text-gray-700">

        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center">
          <div className="flex items-center gap-2.5">
            <Pencil size={15} className="text-[#3B96FF]" />
            <h3 className="text-[14px] font-bold text-gray-950">Edit Entry</h3>
          </div>
          <button onClick={onClose} disabled={submitting} className="text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-50">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {/* Context (read-only) */}
          <div className="bg-gray-50 rounded-xl p-3 text-[12px] text-gray-500 space-y-0.5">
            <p><span className="font-bold text-gray-700">{entry.courseCode}</span> — {entry.courseName}</p>
            <p>Section: <span className="font-bold text-gray-700">{entry.programCode}-Sem{entry.semesterNumber}{entry.sectionLabel}</span></p>
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Faculty */}
          <div>
            <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1.5">Faculty</label>
            <select
              value={facultyId}
              onChange={(e) => setFacultyId(parseInt(e.target.value, 10))}
              disabled={submitting}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[12px] text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all disabled:opacity-50"
            >
              {faculties.map((f) => (
                <option key={f.facultyId} value={f.facultyId}>
                  {f.fullName} ({f.employeeCode})
                </option>
              ))}
            </select>
          </div>

          {/* Room */}
          <div>
            <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1.5">Room</label>
            <select
              value={roomId}
              onChange={(e) => setRoomId(parseInt(e.target.value, 10))}
              disabled={submitting}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[12px] text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all disabled:opacity-50"
            >
              {rooms.map((r) => (
                <option key={r.roomId} value={r.roomId}>
                  {r.buildingCode}-{r.roomNumber}
                </option>
              ))}
            </select>
          </div>

          {/* Slot */}
          <div>
            <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1.5">Time Slot</label>
            <select
              value={slotId}
              onChange={(e) => setSlotId(parseInt(e.target.value, 10))}
              disabled={submitting}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[12px] text-gray-700 bg-white focus:outline-none focus:border-[#3B96FF] transition-all disabled:opacity-50"
            >
              {slots.map((s) => (
                <option key={s.slotId} value={s.slotId}>
                  {s.dayOfWeek} {s.startTime}–{s.endTime}
                </option>
              ))}
            </select>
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
              placeholder="e.g. Faculty requested room change"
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
            onClick={handleSave}
            disabled={submitting || !isDirty}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#3B96FF] text-white text-[12px] font-bold hover:bg-[#1A6FD4] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Saving…
              </>
            ) : (
              <>
                <Pencil size={13} />
                Save Changes
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}