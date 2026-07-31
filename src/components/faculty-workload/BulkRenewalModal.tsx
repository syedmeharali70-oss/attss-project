"use client";

/**
 * src/components/faculty-workload/BulkRenewalModal.tsx
 *
 * Renews the contractEnd date for multiple faculty members in one action.
 * The faculty list is selected on the main page (checkboxes) and passed in
 * as props — this modal only confirms the new date and submits.
 *
 * Follows the same modal structure and styling as SectionFormModal.tsx /
 * CloneSectionsModal.tsx. Uses apiFetch, matching the project standard.
 */

import React, { useState, useRef, useEffect } from "react";
import { X, Loader2, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";

interface SelectedFacultySummary {
  facultyId: number;
  fullName:  string;
}

interface BulkRenewalModalProps {
  isOpen:           boolean;
  onClose:          () => void;
  onSuccess:        (renewedCount: number) => void;
  selectedFaculty:  SelectedFacultySummary[];
}

export default function BulkRenewalModal({
  isOpen,
  onClose,
  onSuccess,
  selectedFaculty,
}: BulkRenewalModalProps) {
  const [contractEnd, setContractEnd] = useState("");
  const [submitting,  setSubmitting]  = useState(false);
  const [error,       setError]       = useState<string | null>(null);

  const submitLockRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setContractEnd("");
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    if (!contractEnd) {
      setError("Please select a new contract end date.");
      setSubmitting(false);
      submitLockRef.current = false;
      return;
    }

    try {
      const response = await apiFetch("/api/faculty-workload-policy/bulk-renew", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facultyIds:  selectedFaculty.map((f) => f.facultyId),
          contractEnd,
        }),
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to renew contracts.");
      }

      onSuccess(resData.data.renewedCount);
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while renewing contracts.");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">Bulk Contract Renewal</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          <p className="text-[12px] text-gray-400 font-medium -mt-1">
            The new contract end date below will be applied to every faculty member listed here.
          </p>

          {error && (
            <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-[12px] font-medium rounded-xl">
              {error}
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Selected Faculty ({selectedFaculty.length})
            </label>
            <div className="max-h-40 overflow-y-auto rounded-xl border border-gray-200 divide-y divide-gray-50">
              {selectedFaculty.map((f) => (
                <div key={f.facultyId} className="px-3 py-2 text-[13px] font-medium text-gray-700">
                  {f.fullName}
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              New Contract End Date *
            </label>
            <input
              type="date"
              required
              value={contractEnd}
              onChange={(e) => setContractEnd(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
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
              disabled={submitting || selectedFaculty.length === 0}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              <span>{submitting ? "Renewing..." : `Renew ${selectedFaculty.length} Contract${selectedFaculty.length !== 1 ? "s" : ""}`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}