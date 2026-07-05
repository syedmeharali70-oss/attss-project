"use client";

import React, { useState, useEffect } from "react";
import { X, Loader2, Plus } from "lucide-react";

interface Course {
  courseId:     number;
  code:         string;
  name:         string;
  courseType:   string;
  creditTheory: number;
  creditLab:    number;
  isActive:     boolean;
}

interface CurriculumCourseMapping {
  curriculumId:   number;
  courseId:       number;
  semesterNumber: number;
  isElective:     boolean;
  course?: Course;
}

interface CurriculumCourseFormModalProps {
  isOpen:          boolean;
  onClose:         () => void;
  onSuccess:       () => void;
  curriculumId:    number;        // always required — context set by page
  totalSemesters:  number;        // from selected curriculum's program
  existingCourseIds: number[];    // already-mapped course IDs to filter dropdown
  mappingToEdit?:  CurriculumCourseMapping | null;
}

export default function CurriculumCourseFormModal({
  isOpen,
  onClose,
  onSuccess,
  curriculumId,
  totalSemesters,
  existingCourseIds,
  mappingToEdit,
}: CurriculumCourseFormModalProps) {
  const [formData, setFormData] = useState({
    courseId:       0,
    semesterNumber: 1,
    isElective:     false,
  });

  const [availableCourses, setAvailableCourses] = useState<Course[]>([]);
  const [loading,          setLoading]          = useState(false);
  const [error,            setError]            = useState<string | null>(null);

  // Fetch active courses, then filter out already-mapped ones client-side
  useEffect(() => {
    if (!isOpen) return;
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/courses?isActive=true", {
      headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          // Filter out courses already mapped to this curriculum,
          // except the one currently being edited
          const alreadyMapped = mappingToEdit
            ? existingCourseIds.filter((id) => id !== mappingToEdit.courseId)
            : existingCourseIds;
          setAvailableCourses(res.data.filter((c: Course) => !alreadyMapped.includes(c.courseId)));
        }
      })
      .catch(() => setAvailableCourses([]));
  }, [isOpen, existingCourseIds, mappingToEdit]);

  // Sync form data on edit/open
  useEffect(() => {
    if (mappingToEdit) {
      setFormData({
        courseId:       mappingToEdit.courseId,
        semesterNumber: mappingToEdit.semesterNumber,
        isElective:     mappingToEdit.isElective,
      });
    } else {
      setFormData({ courseId: 0, semesterNumber: 1, isElective: false });
    }
  }, [mappingToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (!mappingToEdit && !formData.courseId) {
      setError("Please select a course.");
      setLoading(false);
      return;
    }

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      let url:    string;
      let method: string;
      let payload: Record<string, unknown>;

      if (mappingToEdit) {
        // PUT: only semesterNumber and isElective
        url    = `/api/curriculum-courses?curriculumId=${curriculumId}&courseId=${mappingToEdit.courseId}`;
        method = "PUT";
        payload = {
          semesterNumber: formData.semesterNumber,
          isElective:     formData.isElective,
        };
      } else {
        // POST: full payload
        url    = "/api/curriculum-courses";
        method = "POST";
        payload = {
          curriculumId,
          courseId:       formData.courseId,
          semesterNumber: formData.semesterNumber,
          isElective:     formData.isElective,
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
        throw new Error(resData.message || "Failed to save curriculum course mapping.");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving.");
    } finally {
      setLoading(false);
    }
  };

  // Build semester options from the program's totalSemesters
  const semesterOptions = Array.from({ length: totalSemesters }, (_, i) => i + 1);

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">
            {mappingToEdit ? "Edit Course Mapping" : "Add Course to Curriculum"}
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

          {/* Course selector — hidden on edit since PK is immutable */}
          {!mappingToEdit && (
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Course *
              </label>
              <select
                required
                value={formData.courseId}
                onChange={(e) => setFormData({ ...formData, courseId: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
              >
                <option value={0} disabled>Select a course</option>
                {availableCourses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
              {availableCourses.length === 0 && (
                <p className="text-[11px] text-gray-400 mt-1">
                  All active courses are already mapped to this curriculum.
                </p>
              )}
            </div>
          )}

          {/* On edit, show the course name as read-only context */}
          {mappingToEdit && (
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Course
              </label>
              <div className="w-full px-4 py-2.5 rounded-xl border border-gray-100 bg-gray-50 text-[13px] font-medium text-gray-500">
                {mappingToEdit.course?.code} — {mappingToEdit.course?.name}
                <span className="text-[11px] text-gray-400 ml-2">(cannot be changed)</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Semester *
              </label>
              <select
                required
                value={formData.semesterNumber}
                onChange={(e) => setFormData({ ...formData, semesterNumber: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
              >
                {semesterOptions.map((s) => (
                  <option key={s} value={s}>Semester {s}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col justify-end">
              <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
                Elective
              </label>
              <label className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-gray-200 cursor-pointer hover:border-[#3B96FF] transition-all">
                <input
                  type="checkbox"
                  checked={formData.isElective}
                  onChange={(e) => setFormData({ ...formData, isElective: e.target.checked })}
                  className="w-4 h-4 accent-[#3B96FF]"
                />
                <span className="text-[13px] font-medium text-gray-700">Mark as elective</span>
              </label>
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
              <span>{mappingToEdit ? "Save Changes" : "Add Course"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}