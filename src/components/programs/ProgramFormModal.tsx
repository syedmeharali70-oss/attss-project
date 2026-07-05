"use client";

import React, { useState, useEffect } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface Department {
  departmentId: number;
  name: string;
  code: string;
}

interface Program {
  programId:      number;
  departmentId:   number;
  name:           string;
  code:           string;
  totalSemesters: number;
  isActive:       boolean;
}

interface ProgramFormModalProps {
  isOpen:         boolean;
  onClose:        () => void;
  onSuccess:      () => void;
  programToEdit?: Program | null;
}

export default function ProgramFormModal({
  isOpen,
  onClose,
  onSuccess,
  programToEdit,
}: ProgramFormModalProps) {
  const [formData, setFormData] = useState({
    departmentId:   0,
    name:           "",
    code:           "",
    totalSemesters: 8,
  });

  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState<string | null>(null);

  // Fetch department list when modal opens
  useEffect(() => {
    if (!isOpen) return;

    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/departments", {
      headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
    })
      .then((r) => r.json())
      .then((res) => { if (res.success) setDepartments(res.data); })
      .catch(() => setDepartments([]));
  }, [isOpen]);

  // Sync form when edit mode changes or modal opens
  useEffect(() => {
    if (programToEdit) {
      setFormData({
        departmentId:   programToEdit.departmentId,
        name:           programToEdit.name,
        code:           programToEdit.code,
        totalSemesters: programToEdit.totalSemesters,
      });
    } else {
      setFormData({ departmentId: 0, name: "", code: "", totalSemesters: 8 });
    }
  }, [programToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (!formData.departmentId) {
      setError("Please select a department.");
      setLoading(false);
      return;
    }

    const url    = programToEdit ? `/api/programs?id=${programToEdit.programId}` : "/api/programs";
    const method = programToEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const payload = {
        departmentId:   formData.departmentId,
        name:           formData.name.trim(),
        code:           formData.code.trim().toUpperCase(),
        totalSemesters: Number(formData.totalSemesters),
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
        throw new Error(resData.message || "Failed to save program.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving the program.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {programToEdit ? "Edit Program" : "Create New Program"}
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
              Department *
            </label>
            <select
              required
              value={formData.departmentId}
              onChange={(e) => setFormData({ ...formData, departmentId: Number(e.target.value) })}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
            >
              <option value={0} disabled>Select a department</option>
              {departments.map((d) => (
                <option key={d.departmentId} value={d.departmentId}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Program Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., BS Computer Science"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Program Code *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., BSCS"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Total Semesters *
              </label>
              <input
                type="number"
                required
                min={1}
                max={12}
                value={formData.totalSemesters}
                onChange={(e) => setFormData({ ...formData, totalSemesters: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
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
              disabled={loading}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{programToEdit ? "Save Changes" : "Create Program"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}