"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus, AlertCircle } from "lucide-react";

interface FacultyOption {
  facultyId:    number;
  employeeCode: string;
  fullName:     string;
  isActive:     boolean;
}

interface TimeSlotOption {
  slotId:       number;
  dayOfWeek:    string;
  startTime:    string;
  endTime:      string;
  slotLabel:    string;
  durationMins: number;
  isActive:     boolean;
}

interface FacultyAvailability {
  facultyId:        number;
  slotId:           number;
  availabilityType: "preferred" | "available" | "unavailable";
  faculty?: { fullName: string; employeeCode: string };
  timeSlot?: { slotLabel: string; dayOfWeek: string };
}

interface FacultyAvailabilityFormModalProps {
  isOpen:          boolean;
  onClose:         () => void;
  onSuccess:       () => void;
  facultyId:       number;                  // set by page selector
  existingSlotIds: number[];                // already-assigned slots for this faculty
  recordToEdit?:   FacultyAvailability | null;
}

const AVAILABILITY_TYPE_OPTIONS = [
  { value: "available",   label: "Available",   description: "Can be scheduled in this slot" },
  { value: "preferred",   label: "Preferred",   description: "Prefers to teach in this slot" },
  { value: "unavailable", label: "Unavailable", description: "Cannot be scheduled in this slot" },
] as const;

const AVAILABILITY_COLORS: Record<string, string> = {
  preferred:   "border-emerald-200 bg-emerald-50 text-emerald-700",
  available:   "border-blue-200 bg-blue-50 text-blue-700",
  unavailable: "border-red-200 bg-red-50 text-red-700",
};

export default function FacultyAvailabilityFormModal({
  isOpen,
  onClose,
  onSuccess,
  facultyId,
  existingSlotIds,
  recordToEdit,
}: FacultyAvailabilityFormModalProps) {
  const [formData, setFormData] = useState({
    slotId:           0,
    availabilityType: "available" as "preferred" | "available" | "unavailable",
  });

  const [slots,        setSlots]        = useState<TimeSlotOption[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError,   setSlotsError]   = useState<string | null>(null);
  const [submitting,   setSubmitting]   = useState(false);
  const [error,        setError]        = useState<string | null>(null);

  const submitLockRef = useRef(false);

  // Fetch active time slots, filter out already-assigned ones (except on edit)
  useEffect(() => {
    if (!isOpen) return;

    setSlotsLoading(true);
    setSlotsError(null);

    const controller = new AbortController();
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/time-slots?isActive=true", {
      headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          const alreadyAssigned = recordToEdit
            ? existingSlotIds.filter((id) => id !== recordToEdit.slotId)
            : existingSlotIds;
          setSlots(res.data.filter((s: TimeSlotOption) => !alreadyAssigned.includes(s.slotId)));
        } else {
          setSlotsError(res.message || "Failed to load time slots.");
        }
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        setSlotsError("Network error while loading time slots.");
      })
      .finally(() => setSlotsLoading(false));

    return () => controller.abort();
  }, [isOpen, existingSlotIds, recordToEdit]);

  // Sync form on edit/open
  useEffect(() => {
    if (recordToEdit) {
      setFormData({
        slotId:           recordToEdit.slotId,
        availabilityType: recordToEdit.availabilityType,
      });
    } else {
      setFormData({ slotId: 0, availabilityType: "available" });
    }
    setError(null);
  }, [recordToEdit, isOpen]);

  if (!isOpen) return null;

  const isEdit = !!recordToEdit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    if (!isEdit && !formData.slotId) {
      setError("Please select a time slot.");
      setSubmitting(false);
      submitLockRef.current = false;
      return;
    }

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      let url:    string;
      let method: string;
      let payload: Record<string, unknown>;

      if (isEdit) {
        url     = `/api/faculty-availability?facultyId=${facultyId}&slotId=${recordToEdit!.slotId}`;
        method  = "PUT";
        payload = { availabilityType: formData.availabilityType };
      } else {
        url     = "/api/faculty-availability";
        method  = "POST";
        payload = {
          facultyId,
          slotId:           formData.slotId,
          availabilityType: formData.availabilityType,
        };
      }

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify(payload),
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to save availability record.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving.");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const noSlotsAvailable = !slotsLoading && !slotsError && slots.length === 0 && !isEdit;

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {isEdit ? "Edit Availability" : "Add Availability Record"}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              {error}
            </div>
          )}

          {slotsError && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 text-amber-700 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{slotsError}</span>
            </div>
          )}

          {/* Time slot selector — hidden on edit since PK is immutable */}
          {!isEdit && (
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Time Slot *
              </label>
              <select
                required
                value={formData.slotId}
                disabled={slotsLoading}
                onChange={(e) => setFormData({ ...formData, slotId: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
              >
                <option value={0} disabled>
                  {slotsLoading ? "Loading time slots..." : "Select a time slot"}
                </option>
                {slots.map((s) => (
                  <option key={s.slotId} value={s.slotId}>
                    {s.dayOfWeek} · {s.startTime}–{s.endTime} · {s.slotLabel}
                  </option>
                ))}
              </select>
              {noSlotsAvailable && (
                <p className="text-[11px] text-gray-400 mt-1.5">
                  All active time slots already have availability records for this faculty member.
                </p>
              )}
            </div>
          )}

          {/* On edit: show slot as read-only context */}
          {isEdit && (
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Time Slot
              </label>
              <div className="w-full px-4 py-2.5 rounded-xl border border-gray-100 bg-gray-50 text-[13px] font-medium text-gray-500">
                {recordToEdit?.timeSlot?.dayOfWeek} · {recordToEdit?.timeSlot?.slotLabel}
                <span className="text-[11px] text-gray-400 ml-2">(cannot be changed)</span>
              </div>
            </div>
          )}

          {/* Availability type selection */}
          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-2 uppercase tracking-wider">
              Availability Type *
            </label>
            <div className="space-y-2">
              {AVAILABILITY_TYPE_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className={`flex items-start gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-all ${
                    formData.availabilityType === opt.value
                      ? AVAILABILITY_COLORS[opt.value]
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="availabilityType"
                    value={opt.value}
                    checked={formData.availabilityType === opt.value}
                    onChange={() => setFormData({ ...formData, availabilityType: opt.value })}
                    className="mt-0.5 accent-[#3B96FF]"
                  />
                  <div>
                    <span className="text-[13px] font-bold block">{opt.label}</span>
                    <span className="text-[11px] font-normal opacity-75">{opt.description}</span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-50">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 text-gray-600 rounded-xl text-[13px] font-bold hover:bg-gray-50 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (slotsLoading && !isEdit) || (noSlotsAvailable && !isEdit)}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{isEdit ? "Save Changes" : "Add Record"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}