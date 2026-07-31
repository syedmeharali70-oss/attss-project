"use client";

/**
 * src/components/faculty-workload/FacultyWorkloadPolicyFormModal.tsx
 *
 * Edit modal for one faculty member's FacultyWorkloadPolicy — max weekly
 * hours override, max courses per semester, contract dates, contract
 * reference, and notes. Upserts via PUT /api/faculty-workload-policy.
 *
 * Follows the same structure and styling as SectionFormModal.tsx. Uses
 * apiFetch (HttpOnly cookie auth) — the project's established standard.
 */

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Save } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

export interface FacultyWorkloadRow {
  facultyId:               number;
  employeeCode:            string;
  fullName:                string;
  facultyType:             string;
  baseMaxWeeklyHours:      number;
  effectiveMaxWeeklyHours: number;
  maxCoursesPerSem:        number | null;
  contractStart:           string | null;
  contractEnd:             string | null;
  contractRef:             string | null;
  notes:                   string | null;
}

interface FacultyWorkloadPolicyFormModalProps {
  isOpen:          boolean;
  onClose:         () => void;
  onSuccess:       () => void;
  facultyToEdit:   FacultyWorkloadRow | null;
}

// Date input fields need "YYYY-MM-DD"; API returns full ISO timestamps.
const toDateInputValue = (iso: string | null): string => (iso ? iso.slice(0, 10) : "");

export default function FacultyWorkloadPolicyFormModal({
  isOpen,
  onClose,
  onSuccess,
  facultyToEdit,
}: FacultyWorkloadPolicyFormModalProps) {
  const [formData, setFormData] = useState({
    maxWeeklyHours:   "" as number | "",
    maxCoursesPerSem: "" as number | "",
    contractStart:    "",
    contractEnd:      "",
    contractRef:      "",
    notes:            "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [error,      setError]      = useState<string | null>(null);

  const submitLockRef = useRef(false);

  useEffect(() => {
    if (facultyToEdit) {
      setFormData({
        maxWeeklyHours:   facultyToEdit.baseMaxWeeklyHours === facultyToEdit.effectiveMaxWeeklyHours && !facultyToEdit.contractRef
          ? "" // no override currently set — leave blank rather than pre-filling the base value as if it were an override
          : facultyToEdit.effectiveMaxWeeklyHours,
        maxCoursesPerSem: facultyToEdit.maxCoursesPerSem ?? "",
        contractStart:    toDateInputValue(facultyToEdit.contractStart),
        contractEnd:      toDateInputValue(facultyToEdit.contractEnd),
        contractRef:      facultyToEdit.contractRef ?? "",
        notes:            facultyToEdit.notes ?? "",
      });
    }
    setError(null);
  }, [facultyToEdit, isOpen]);

  if (!isOpen || !facultyToEdit) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const payload = {
        maxWeeklyHours:   formData.maxWeeklyHours === "" ? null : Number(formData.maxWeeklyHours),
        maxCoursesPerSem: formData.maxCoursesPerSem === "" ? null : Number(formData.maxCoursesPerSem),
        contractStart:    formData.contractStart || null,
        contractEnd:      formData.contractEnd || null,
        contractRef:      formData.contractRef.trim() || null,
        notes:            formData.notes.trim() || null,
      };

      const response = await apiFetch(`/api/faculty-workload-policy?facultyId=${facultyToEdit.facultyId}`, {
        method:  "PUT",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(payload),
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to save workload policy.");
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

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <div>
            <h3 className="text-[14px] font-bold text-gray-950">Edit Workload Policy</h3>
            <p className="text-[11px] text-gray-400 font-medium mt-0.5">
              {facultyToEdit.fullName} · {facultyToEdit.employeeCode}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Max Weekly Hours
              </label>
              <input
                type="number"
                min={1}
                max={40}
                placeholder={`Base: ${facultyToEdit.baseMaxWeeklyHours}h`}
                value={formData.maxWeeklyHours}
                onChange={(e) => setFormData({ ...formData, maxWeeklyHours: e.target.value === "" ? "" : Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
              <p className="text-[11px] text-gray-400 mt-1 font-medium">
                Leave blank to use this faculty's base cap ({facultyToEdit.baseMaxWeeklyHours}h).
              </p>
            </div>

            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Max Courses / Semester
              </label>
              <input
                type="number"
                min={1}
                max={20}
                placeholder="No limit"
                value={formData.maxCoursesPerSem}
                onChange={(e) => setFormData({ ...formData, maxCoursesPerSem: e.target.value === "" ? "" : Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Contract Start
              </label>
              <input
                type="date"
                value={formData.contractStart}
                onChange={(e) => setFormData({ ...formData, contractStart: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Contract End
              </label>
              <input
                type="date"
                value={formData.contractEnd}
                onChange={(e) => setFormData({ ...formData, contractEnd: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
              {facultyToEdit.facultyType === "permanent" && (
                <p className="text-[11px] text-gray-400 mt-1 font-medium">
                  Permanent faculty typically have no contract end date.
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Contract Reference <span className="text-gray-400 font-normal normal-case">(optional)</span>
            </label>
            <input
              type="text"
              placeholder="e.g., HR-2026-0142"
              value={formData.contractRef}
              onChange={(e) => setFormData({ ...formData, contractRef: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Notes <span className="text-gray-400 font-normal normal-case">(optional)</span>
            </label>
            <input
              type="text"
              placeholder="Any additional context"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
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
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}