"use client";

import React, { useState, useEffect } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface Department {
  departmentId: number;
  name:         string;
  code:         string;
}

interface Faculty {
  facultyId:      number;
  employeeCode:   string;
  fullName:       string;
  designation:    string | null;
  maxWeeklyHours: number;
  facultyType:    "permanent" | "visiting" | "contractual";
  isActive:       boolean;
  user?: {
    email: string;
  };
}

interface FacultyFormModalProps {
  isOpen:         boolean;
  onClose:        () => void;
  onSuccess:      () => void;
  facultyToEdit?: Faculty | null;
}

const FACULTY_TYPES = [
  { value: "permanent",   label: "Permanent" },
  { value: "visiting",    label: "Visiting" },
  { value: "contractual", label: "Contractual" },
] as const;

const DESIGNATIONS = [
  "Lecturer",
  "Assistant Professor",
  "Associate Professor",
  "Professor",
];

export default function FacultyFormModal({
  isOpen,
  onClose,
  onSuccess,
  facultyToEdit,
}: FacultyFormModalProps) {
  const [formData, setFormData] = useState({
    email:          "",
    password:       "",
    employeeCode:   "",
    fullName:       "",
    designation:    "",
    maxWeeklyHours: 12,
    facultyType:    "permanent" as Faculty["facultyType"],
    departmentId:   0,
  });

  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState<string | null>(null);

  // Fetch departments on modal open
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

  // Sync form on edit/open
  useEffect(() => {
    if (facultyToEdit) {
      setFormData({
        email:          facultyToEdit.user?.email ?? "",
        password:       "",            // never pre-fill password
        employeeCode:   facultyToEdit.employeeCode,
        fullName:       facultyToEdit.fullName,
        designation:    facultyToEdit.designation ?? "",
        maxWeeklyHours: facultyToEdit.maxWeeklyHours,
        facultyType:    facultyToEdit.facultyType,
        departmentId:   0,             // not shown on edit
      });
    } else {
      setFormData({
        email: "", password: "", employeeCode: "", fullName: "",
        designation: "", maxWeeklyHours: 12,
        facultyType: "permanent", departmentId: 0,
      });
    }
  }, [facultyToEdit, isOpen]);

  // Auto-adjust maxWeeklyHours default when facultyType changes
  const handleTypeChange = (type: Faculty["facultyType"]) => {
    const defaults = { permanent: 12, visiting: 6, contractual: 9 };
    setFormData((prev) => ({
      ...prev,
      facultyType:    type,
      maxWeeklyHours: defaults[type],
    }));
  };

  if (!isOpen) return null;

  const isEdit = !!facultyToEdit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const url    = isEdit ? `/api/faculty?id=${facultyToEdit!.facultyId}` : "/api/faculty";
    const method = isEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      let payload: Record<string, unknown>;

      if (isEdit) {
        // PUT: faculty fields only — no email/password
        payload = {
          employeeCode:   formData.employeeCode.trim(),
          fullName:       formData.fullName.trim(),
          designation:    formData.designation.trim() || null,
          maxWeeklyHours: Number(formData.maxWeeklyHours),
          facultyType:    formData.facultyType,
        };
      } else {
        // POST: include email, password, optional departmentId
        payload = {
          email:          formData.email.trim().toLowerCase(),
          password:       formData.password,
          employeeCode:   formData.employeeCode.trim(),
          fullName:       formData.fullName.trim(),
          designation:    formData.designation.trim() || null,
          maxWeeklyHours: Number(formData.maxWeeklyHours),
          facultyType:    formData.facultyType,
          ...(formData.departmentId ? { departmentId: formData.departmentId } : {}),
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
        throw new Error(resData.message || "Failed to save faculty member.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {isEdit ? "Edit Faculty Member" : "Add Faculty Member"}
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

          {/* User account fields — create only */}
          {!isEdit && (
            <>
              <div>
                <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  placeholder="faculty@university.edu"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
                />
              </div>
              <div>
                <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                  Initial Password *
                </label>
                <input
                  type="password"
                  required
                  placeholder="Minimum 6 characters"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
                />
              </div>
            </>
          )}

          {/* On edit, show email as read-only context */}
          {isEdit && (
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Email
              </label>
              <div className="w-full px-4 py-2.5 rounded-xl border border-gray-100 bg-gray-50 text-[13px] font-medium text-gray-500">
                {facultyToEdit?.user?.email}
                <span className="text-[11px] text-gray-400 ml-2">(managed via account settings)</span>
              </div>
            </div>
          )}

          {/* Faculty identity fields */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Employee Code *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., EMP0042"
                value={formData.employeeCode}
                onChange={(e) => setFormData({ ...formData, employeeCode: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Faculty Type *
              </label>
              <select
                required
                value={formData.facultyType}
                onChange={(e) => handleTypeChange(e.target.value as Faculty["facultyType"])}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
              >
                {FACULTY_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Full Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Dr. Ahmad Khan"
              value={formData.fullName}
              onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Designation
              </label>
              <select
                value={formData.designation}
                onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
              >
                <option value="">Select designation</option>
                {DESIGNATIONS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Max Weekly Hours *
              </label>
              <input
                type="number"
                required
                min={1}
                max={40}
                value={formData.maxWeeklyHours}
                onChange={(e) => setFormData({ ...formData, maxWeeklyHours: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
          </div>

          {/* Initial department assignment — create only */}
          {!isEdit && (
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Primary Department <span className="text-gray-400 font-normal normal-case">(optional)</span>
              </label>
              <select
                value={formData.departmentId}
                onChange={(e) => setFormData({ ...formData, departmentId: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
              >
                <option value={0}>No department assignment</option>
                {departments.map((d) => (
                  <option key={d.departmentId} value={d.departmentId}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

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
              <span>{isEdit ? "Save Changes" : "Add Faculty Member"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}