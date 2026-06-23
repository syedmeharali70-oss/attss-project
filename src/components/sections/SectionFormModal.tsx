"use client";

import React, { useState, useEffect } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface SectionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  sectionToEdit?: any;
}

export default function SectionFormModal({ isOpen, onClose, onSuccess, sectionToEdit }: SectionFormModalProps) {
  const [formData, setFormData] = useState({
    sectionName: "",
    program: "",
    semester: 1,
    strength: 50,
    shift: "MORNING"
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync or reset data when modal open status changes or edit mode triggers
  useEffect(() => {
    if (sectionToEdit) {
      setFormData({
        sectionName: sectionToEdit.sectionName || "",
        program: sectionToEdit.program || "",
        semester: Number(sectionToEdit.semester) || 1,
        strength: Number(sectionToEdit.strength) || 50,
        shift: sectionToEdit.shift || "MORNING"
      });
    } else {
      setFormData({
        sectionName: "",
        program: "",
        semester: 1,
        strength: 50,
        shift: "MORNING"
      });
    }
  }, [sectionToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const url = sectionToEdit ? `/api/sections?id=${sectionToEdit.id}` : "/api/sections";
    const method = sectionToEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role = localStorage.getItem("role") || "ADMIN";

      const payload = {
        sectionName: formData.sectionName.trim().toUpperCase(),
        program: formData.program.trim().toUpperCase(),
        semester: Number(formData.semester),
        strength: Number(formData.strength),
        shift: formData.shift
      };

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "x-user-role": role
        },
        body: JSON.stringify(payload)
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to process section record pipeline.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "System error encountered during operational persistence mapping.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">
        
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {sectionToEdit ? "Edit Structural Section Parameters" : "Create New Class Section Node"}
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

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Program Code *</label>
              <input
                type="text"
                required
                placeholder="e.g., BSCS, BBA"
                value={formData.program}
                onChange={(e) => setFormData({ ...formData, program: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Section Name *</label>
              <input
                type="text"
                required
                placeholder="e.g., A, B, 6B"
                value={formData.sectionName}
                onChange={(e) => setFormData({ ...formData, sectionName: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Semester Index *</label>
              <input
                type="number"
                required
                min={1}
                max={12}
                value={formData.semester}
                onChange={(e) => setFormData({ ...formData, semester: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Shift Allocation</label>
              <select
                value={formData.shift}
                onChange={(e) => setFormData({ ...formData, shift: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-semibold bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF]"
              >
                <option value="MORNING">MORNING Shift</option>
                <option value="EVENING">EVENING Shift</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">Student Capacity (Strength) *</label>
            <input
              type="number"
              required
              min={1}
              max={200}
              value={formData.strength}
              onChange={(e) => setFormData({ ...formData, strength: Number(e.target.value) })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-50 bg-white">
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
              <span>{sectionToEdit ? "Save Configuration" : "Instantiate Section"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}