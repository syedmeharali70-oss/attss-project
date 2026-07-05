"use client";

import React, { useState, useEffect } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface Program {
  programId: number;
  name:      string;
  code:      string;
}

interface Curriculum {
  curriculumId:  number;
  programId:     number;
  versionLabel:  string;
  effectiveFrom: string | null;
  isActive:      boolean;
}

interface CurriculumFormModalProps {
  isOpen:            boolean;
  onClose:           () => void;
  onSuccess:         () => void;
  curriculumToEdit?: Curriculum | null;
}

export default function CurriculumFormModal({
  isOpen,
  onClose,
  onSuccess,
  curriculumToEdit,
}: CurriculumFormModalProps) {
  const [formData, setFormData] = useState({
    programId:     0,
    versionLabel:  "",
    effectiveFrom: "",
  });

  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState<string | null>(null);

  // Fetch ACTIVE programs only — inactive programs cannot receive new curricula
  useEffect(() => {
    if (!isOpen) return;
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/programs?isActive=true", {
      headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
    })
      .then((r) => r.json())
      .then((res) => { if (res.success) setPrograms(res.data); })
      .catch(() => setPrograms([]));
  }, [isOpen]);

  // Sync form on edit/open
  useEffect(() => {
    if (curriculumToEdit) {
      setFormData({
        programId:     curriculumToEdit.programId,
        versionLabel:  curriculumToEdit.versionLabel,
        effectiveFrom: curriculumToEdit.effectiveFrom
          ? curriculumToEdit.effectiveFrom.slice(0, 10)
          : "",
      });
    } else {
      setFormData({ programId: 0, versionLabel: "", effectiveFrom: "" });
    }
  }, [curriculumToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (!formData.programId) {
      setError("Please select a program.");
      setLoading(false);
      return;
    }

    const url    = curriculumToEdit
      ? `/api/curricula?id=${curriculumToEdit.curriculumId}`
      : "/api/curricula";
    const method = curriculumToEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const payload: Record<string, unknown> = {
        programId:    formData.programId,
        versionLabel: formData.versionLabel.trim(),
      };

      if (formData.effectiveFrom) {
        payload.effectiveFrom = formData.effectiveFrom;
      } else if (curriculumToEdit) {
        // Explicitly clear the date when the field is blanked during edit
        payload.effectiveFrom = null;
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
        throw new Error(resData.message || "Failed to save curriculum.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving the curriculum.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {curriculumToEdit ? "Edit Curriculum" : "Create New Curriculum"}
          </h3>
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

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Program *
            </label>
            <select
              required
              value={formData.programId}
              onChange={(e) => setFormData({ ...formData, programId: Number(e.target.value) })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
            >
              <option value={0} disabled>Select an active program</option>
              {programs.map((p) => (
                <option key={p.programId} value={p.programId}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Version Label *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., v1.0, 2024-Revised"
              value={formData.versionLabel}
              onChange={(e) => setFormData({ ...formData, versionLabel: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Effective From{" "}
              <span className="text-gray-400 font-normal normal-case">(optional)</span>
            </label>
            <input
              type="date"
              value={formData.effectiveFrom}
              onChange={(e) => setFormData({ ...formData, effectiveFrom: e.target.value })}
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
              disabled={loading}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{curriculumToEdit ? "Save Changes" : "Create Curriculum"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}