"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface TimeSlot {
  slotId:       number;
  dayOfWeek:    "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday";
  startTime:    string;
  endTime:      string;
  slotLabel:    string;
  durationMins: number;
  isActive:     boolean;
}

interface TimeSlotFormModalProps {
  isOpen:        boolean;
  onClose:       () => void;
  onSuccess:     () => void;
  slotToEdit?:   TimeSlot | null;
}

const DAYS_OF_WEEK = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;

/** Compute HH:MM duration display from two HH:MM strings. */
function computeDuration(start: string, end: string): number | null {
  if (!start || !end) return null;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return null;
  const diff = (eh * 60 + em) - (sh * 60 + sm);
  return diff > 0 ? diff : null;
}

export default function TimeSlotFormModal({
  isOpen,
  onClose,
  onSuccess,
  slotToEdit,
}: TimeSlotFormModalProps) {
  const [formData, setFormData] = useState({
    dayOfWeek: "Monday" as TimeSlot["dayOfWeek"],
    startTime: "",
    endTime:   "",
    slotLabel: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  const submitLockRef = useRef(false);

  // Live-computed duration for display — no separate state, derived from form
  const computedDuration = computeDuration(formData.startTime, formData.endTime);

  // Auto-generate a slot label from dayOfWeek + startTime when creating
  const autoLabel = (
    day: string,
    start: string
  ): string => (start ? `${day.slice(0, 3)} ${start}` : "");

  // Sync form on edit/open
  useEffect(() => {
    if (slotToEdit) {
      setFormData({
        dayOfWeek: slotToEdit.dayOfWeek,
        startTime: slotToEdit.startTime,
        endTime:   slotToEdit.endTime,
        slotLabel: slotToEdit.slotLabel,
      });
    } else {
      setFormData({ dayOfWeek: "Monday", startTime: "", endTime: "", slotLabel: "" });
    }
    setError(null);
  }, [slotToEdit, isOpen]);

  if (!isOpen) return null;

  const handleStartTimeChange = (val: string) => {
    setFormData((prev) => ({
      ...prev,
      startTime: val,
      // Auto-fill label on create if it hasn't been manually edited
      slotLabel: !slotToEdit && (!prev.slotLabel || prev.slotLabel === autoLabel(prev.dayOfWeek, prev.startTime))
        ? autoLabel(prev.dayOfWeek, val)
        : prev.slotLabel,
    }));
  };

  const handleDayChange = (day: TimeSlot["dayOfWeek"]) => {
    setFormData((prev) => ({
      ...prev,
      dayOfWeek: day,
      slotLabel: !slotToEdit && (!prev.slotLabel || prev.slotLabel === autoLabel(prev.dayOfWeek, prev.startTime))
        ? autoLabel(day, prev.startTime)
        : prev.slotLabel,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    const url    = slotToEdit ? `/api/time-slots?id=${slotToEdit.slotId}` : "/api/time-slots";
    const method = slotToEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const payload = {
        dayOfWeek: formData.dayOfWeek,
        startTime: formData.startTime,
        endTime:   formData.endTime,
        slotLabel: formData.slotLabel.trim(),
      };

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
        throw new Error(resData.message || "Failed to save time slot.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving the time slot.");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {slotToEdit ? "Edit Time Slot" : "Create Time Slot"}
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

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Day of Week *
            </label>
            <select
              required
              value={formData.dayOfWeek}
              onChange={(e) => handleDayChange(e.target.value as TimeSlot["dayOfWeek"])}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
            >
              {DAYS_OF_WEEK.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Start Time *
              </label>
              <input
                type="time"
                required
                value={formData.startTime}
                onChange={(e) => handleStartTimeChange(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                End Time *
              </label>
              <input
                type="time"
                required
                value={formData.endTime}
                onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          {/* Live duration display — derived, not editable */}
          {computedDuration !== null && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F5F9FF] border border-[#E6F2FF]">
              <span className="text-[11px] font-bold text-[#3B96FF] uppercase tracking-wider">Duration</span>
              <span className="text-[12px] font-bold text-gray-700">{computedDuration} minutes</span>
              <span className="text-[11px] text-gray-400 font-medium">— computed automatically</span>
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Slot Label *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Mon 08:00, Period 1"
              value={formData.slotLabel}
              onChange={(e) => setFormData({ ...formData, slotLabel: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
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
              disabled={submitting}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{slotToEdit ? "Save Changes" : "Create Slot"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}