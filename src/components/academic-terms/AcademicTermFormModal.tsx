"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface AcademicTerm {
  termId:    number;
  label:     string;
  startDate: string;
  endDate:   string;
  isCurrent: boolean;
}

interface AcademicTermFormModalProps {
  isOpen:       boolean;
  onClose:      () => void;
  onSuccess:    () => void;
  termToEdit?:  AcademicTerm | null;
}

export default function AcademicTermFormModal({
  isOpen,
  onClose,
  onSuccess,
  termToEdit,
}: AcademicTermFormModalProps) {
  const [formData, setFormData] = useState({
    label:     "",
    startDate: "",
    endDate:   "",
    isCurrent: false,
  });

  const [submitting,  setSubmitting]  = useState(false);
  const [error,       setError]       = useState<string | null>(null);

  const submitLockRef = useRef(false);

  // Sync form on edit/open
  useEffect(() => {
    if (termToEdit) {
      setFormData({
        label:     termToEdit.label,
        startDate: termToEdit.startDate.slice(0, 10),
        endDate:   termToEdit.endDate.slice(0, 10),
        isCurrent: termToEdit.isCurrent,
      });
    } else {
      setFormData({ label: "", startDate: "", endDate: "", isCurrent: false });
    }
    setError(null);
  }, [termToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    const url    = termToEdit ? `/api/academic-terms?id=${termToEdit.termId}` : "/api/academic-terms";
    const method = termToEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const payload = {
        label:     formData.label.trim(),
        startDate: formData.startDate,
        endDate:   formData.endDate,
        isCurrent: formData.isCurrent,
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
        throw new Error(resData.message || "Failed to save academic term.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving the academic term.");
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
            {termToEdit ? "Edit Academic Term" : "Create Academic Term"}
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
              Term Label *
            </label>
            <input
              type="text"
              required
              autoFocus
              placeholder="e.g., Fall 2025, Spring 2026"
              value={formData.label}
              onChange={(e) => setFormData({ ...formData, label: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Start Date *
              </label>
              <input
                type="date"
                required
                value={formData.startDate}
                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                End Date *
              </label>
              <input
                type="date"
                required
                value={formData.endDate}
                min={formData.startDate || undefined}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-gray-200 cursor-pointer hover:border-[#3B96FF] transition-all">
            <input
              id="isCurrent"
              type="checkbox"
              checked={formData.isCurrent}
              onChange={(e) => setFormData({ ...formData, isCurrent: e.target.checked })}
              className="w-4 h-4 accent-[#3B96FF]"
            />
            <div>
              <label htmlFor="isCurrent" className="text-[13px] font-bold text-gray-700 cursor-pointer block">
                Set as Current Term
              </label>
              <span className="text-[11px] text-gray-400 font-medium">
                Any previously active term will be automatically deactivated.
              </span>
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
              disabled={submitting}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{termToEdit ? "Save Changes" : "Create Term"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}