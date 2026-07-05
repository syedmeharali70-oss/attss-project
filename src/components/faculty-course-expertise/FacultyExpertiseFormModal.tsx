"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus, AlertCircle } from "lucide-react";

interface Course {
  courseId:     number;
  code:         string;
  name:         string;
  courseType:   string;
  creditTheory: number;
  creditLab:    number;
  isActive:     boolean;
}

interface FacultyExpertiseFormModalProps {
  isOpen:             boolean;
  onClose:            () => void;
  onSuccess:          () => void;
  facultyId:          number;
  existingCourseIds:  number[];
}

export default function FacultyExpertiseFormModal({
  isOpen,
  onClose,
  onSuccess,
  facultyId,
  existingCourseIds,
}: FacultyExpertiseFormModalProps) {
  const [courseId,          setCourseId]          = useState(0);
  const [availableCourses,  setAvailableCourses]  = useState<Course[]>([]);
  const [coursesLoading,    setCoursesLoading]    = useState(false);
  const [coursesError,      setCoursesError]      = useState<string | null>(null);
  const [submitting,        setSubmitting]        = useState(false);
  const [error,             setError]             = useState<string | null>(null);

  // Guards against a second submit firing before React commits `submitting`.
  const submitLockRef = useRef(false);

  // Fetch active courses, filter out already-assigned ones.
  // AbortController prevents a stale response from setting state after the
  // modal is closed or reopened with different existingCourseIds.
  useEffect(() => {
    if (!isOpen) return;

    setCourseId(0);
    setError(null);
    setCoursesError(null);
    setCoursesLoading(true);

    const controller = new AbortController();
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    const token = match ? match[2] : "";
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/courses?isActive=true", {
      headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setAvailableCourses(res.data.filter((c: Course) => !existingCourseIds.includes(c.courseId)));
        } else {
          setCoursesError(res.message || "Failed to load courses.");
        }
      })
      .catch((err) => {
        if (err.name === "AbortError") return; // expected on unmount/close, not a real error
        setCoursesError("Network error while loading courses.");
      })
      .finally(() => setCoursesLoading(false));

    return () => controller.abort();
  }, [isOpen, existingCourseIds]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Synchronous lock — closes the gap between a rapid double-click and
    // React committing the `submitting` state, which is not synchronous.
    if (submitLockRef.current) return;
    submitLockRef.current = true;

    setSubmitting(true);
    setError(null);

    if (!courseId) {
      setError("Please select a course.");
      setSubmitting(false);
      submitLockRef.current = false;
      return;
    }

    try {
      const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
      const token = match ? match[2] : "";
      const role  = localStorage.getItem("role") || "ADMIN";

      const response = await fetch("/api/faculty-course-expertise", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify({ facultyId, courseId }),
      });

      const resData = await response.json();
      if (!response.ok || !resData.success) {
        throw new Error(resData.message || "Failed to add course expertise.");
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

  const noCoursesAvailable = !coursesLoading && !coursesError && availableCourses.length === 0;

  return (
    <div className="fixed inset-0 bg-gray-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] max-w-lg w-full overflow-hidden border border-gray-100 text-gray-700">

        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-white">
          <h3 className="text-[14px] font-bold text-gray-950">Add Course Expertise</h3>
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

          {coursesError && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 text-amber-700 text-[12px] font-medium rounded-xl">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{coursesError}</span>
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-gray-600 mb-1.5 uppercase tracking-wider">
              Course *
            </label>
            <select
              required
              value={courseId}
              disabled={coursesLoading}
              onChange={(e) => setCourseId(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all disabled:bg-gray-50 disabled:text-gray-400"
            >
              <option value={0} disabled>
                {coursesLoading ? "Loading courses..." : "Select a course"}
              </option>
              {availableCourses.map((c) => (
                <option key={c.courseId} value={c.courseId}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
            {coursesLoading && (
              <p className="text-[11px] text-gray-400 mt-1 flex items-center gap-1.5">
                <Loader2 size={11} className="animate-spin" />
                Fetching available courses...
              </p>
            )}
            {noCoursesAvailable && (
              <p className="text-[11px] text-gray-400 mt-1">
                All active courses are already mapped to this faculty member.
              </p>
            )}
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
              disabled={submitting || coursesLoading || noCoursesAvailable}
              className="px-5 py-2 bg-[#3B96FF] text-white rounded-xl text-[13px] font-bold hover:bg-[#2585FA] shadow-[0_4px_12px_rgba(59,150,255,0.15)] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>Add Expertise</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}