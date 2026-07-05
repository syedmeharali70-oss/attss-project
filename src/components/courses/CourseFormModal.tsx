"use client";

import React, { useState, useEffect } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface Department {
  departmentId: number;
  name:         string;
  code:         string;
}

interface Course {
  courseId:              number;
  departmentId:          number;
  code:                  string;
  name:                  string;
  creditTheory:          number;
  creditLab:             number;
  courseType:            "pure_theory" | "hybrid" | "pure_practical" | "short_course";
  requiredEquipment:     string | null;
  maxStudentsPerSession: number;
  isActive:              boolean;
}

interface CourseFormModalProps {
  isOpen:        boolean;
  onClose:       () => void;
  onSuccess:     () => void;
  courseToEdit?: Course | null;
}

const COURSE_TYPES = [
  { value: "pure_theory",   label: "Pure Theory" },
  { value: "hybrid",        label: "Hybrid (Theory + Lab)" },
  { value: "pure_practical", label: "Pure Practical" },
  { value: "short_course",  label: "Short Course" },
] as const;

export default function CourseFormModal({
  isOpen,
  onClose,
  onSuccess,
  courseToEdit,
}: CourseFormModalProps) {
  const [formData, setFormData] = useState({
    departmentId:          0,
    code:                  "",
    name:                  "",
    creditTheory:          3,
    creditLab:             0,
    courseType:            "pure_theory" as Course["courseType"],
    requiredEquipment:     "",
    maxStudentsPerSession: 60,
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

  // Auto-adjust credit defaults when courseType changes
  const handleCourseTypeChange = (type: Course["courseType"]) => {
    setFormData((prev) => ({
      ...prev,
      courseType: type,
      creditTheory: type === "pure_practical" ? 0 : (type === "short_course" ? 2 : prev.creditTheory),
      creditLab:    (type === "pure_theory" || type === "short_course") ? 0 : prev.creditLab,
    }));
  };

  // Sync form on edit/open
  useEffect(() => {
    if (courseToEdit) {
      setFormData({
        departmentId:          courseToEdit.departmentId,
        code:                  courseToEdit.code,
        name:                  courseToEdit.name,
        creditTheory:          courseToEdit.creditTheory,
        creditLab:             courseToEdit.creditLab,
        courseType:            courseToEdit.courseType,
        requiredEquipment:     courseToEdit.requiredEquipment ?? "",
        maxStudentsPerSession: courseToEdit.maxStudentsPerSession,
      });
    } else {
      setFormData({
        departmentId: 0, code: "", name: "",
        creditTheory: 3, creditLab: 0,
        courseType: "pure_theory",
        requiredEquipment: "", maxStudentsPerSession: 60,
      });
    }
  }, [courseToEdit, isOpen]);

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

    const url    = courseToEdit ? `/api/courses?id=${courseToEdit.courseId}` : "/api/courses";
    const method = courseToEdit ? "PUT" : "POST";

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const payload: Record<string, unknown> = {
        departmentId:          formData.departmentId,
        code:                  formData.code.trim().toUpperCase(),
        name:                  formData.name.trim(),
        creditTheory:          Number(formData.creditTheory),
        creditLab:             Number(formData.creditLab),
        courseType:            formData.courseType,
        maxStudentsPerSession: Number(formData.maxStudentsPerSession),
      };

      if (formData.requiredEquipment.trim()) {
        payload.requiredEquipment = formData.requiredEquipment.trim();
      } else if (courseToEdit) {
        payload.requiredEquipment = null;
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
        throw new Error(resData.message || "Failed to save course.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving the course.");
    } finally {
      setLoading(false);
    }
  };

  const isPractical = formData.courseType === "pure_practical";
  const isTheory    = formData.courseType === "pure_theory" || formData.courseType === "short_course";

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {courseToEdit ? "Edit Course" : "Create New Course"}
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

          {/* Department */}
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

          {/* Code + Name */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Course Code *
              </label>
              <input
                type="text"
                required
                placeholder="e.g., CS101"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Course Type *
              </label>
              <select
                required
                value={formData.courseType}
                onChange={(e) => handleCourseTypeChange(e.target.value as Course["courseType"])}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
              >
                {COURSE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Full name */}
          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Course Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g., Data Structures & Algorithms"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
            />
          </div>

          {/* Credits */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Theory Credits *
              </label>
              <input
                type="number"
                required
                min={0}
                max={6}
                value={formData.creditTheory}
                disabled={isPractical}
                onChange={(e) => setFormData({ ...formData, creditTheory: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800 disabled:bg-gray-50 disabled:text-gray-400"
              />
              {isPractical && (
                <p className="text-[11px] text-gray-400 mt-1">Pure practical — theory credits locked to 0</p>
              )}
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Lab Credits *
              </label>
              <input
                type="number"
                required
                min={0}
                max={6}
                value={formData.creditLab}
                disabled={isTheory}
                onChange={(e) => setFormData({ ...formData, creditLab: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800 disabled:bg-gray-50 disabled:text-gray-400"
              />
              {isTheory && (
                <p className="text-[11px] text-gray-400 mt-1">Theory/short course — lab credits locked to 0</p>
              )}
            </div>
          </div>

          {/* Max students + Equipment */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Max Students/Session *
              </label>
              <input
                type="number"
                required
                min={1}
                value={formData.maxStudentsPerSession}
                onChange={(e) => setFormData({ ...formData, maxStudentsPerSession: Number(e.target.value) })}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium focus:outline-none focus:border-[#3B96FF] transition-all text-gray-800"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Required Equipment <span className="text-gray-400 font-normal normal-case">(optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g., Computers, Projector"
                value={formData.requiredEquipment}
                onChange={(e) => setFormData({ ...formData, requiredEquipment: e.target.value })}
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
              <span>{courseToEdit ? "Save Changes" : "Create Course"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}