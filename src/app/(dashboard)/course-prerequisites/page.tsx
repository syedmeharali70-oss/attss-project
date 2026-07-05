"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import CoursePrerequisiteFormModal from "@/components/course-prerequisites/CoursePrerequisiteFormModal";
import { GitMerge, Plus, Trash2, AlertCircle } from "lucide-react";

interface CourseOption {
  courseId:   number;
  code:       string;
  name:       string;
  courseType: string;
  isActive:   boolean;
}

interface CoursePrerequisite {
  courseId:             number;
  prerequisiteCourseId: number;
  course?: {
    courseId:   number;
    code:       string;
    name:       string;
    courseType: string;
    isActive:   boolean;
  };
  prerequisiteCourse?: {
    courseId:   number;
    code:       string;
    name:       string;
    courseType: string;
    isActive:   boolean;
  };
}

const COURSE_TYPE_LABELS: Record<string, string> = {
  pure_theory:    "Theory",
  hybrid:         "Hybrid",
  pure_practical: "Practical",
  short_course:   "Short",
};

const COURSE_TYPE_COLORS: Record<string, string> = {
  pure_theory:    "bg-blue-50 text-blue-600 border-blue-100",
  hybrid:         "bg-purple-50 text-purple-600 border-purple-100",
  pure_practical: "bg-orange-50 text-orange-600 border-orange-100",
  short_course:   "bg-gray-50 text-gray-600 border-gray-100",
};

export default function CoursePrerequisitesPage() {
  const [courseList,        setCourseList]        = useState<CourseOption[]>([]);
  const [courseListError,   setCourseListError]   = useState<string | null>(null);
  const [selectedCourseId,  setSelectedCourseId]  = useState<number>(0);
  const [prereqs,           setPrereqs]           = useState<CoursePrerequisite[]>([]);
  const [loading,           setLoading]           = useState(false);
  const [prereqsError,      setPrereqsError]      = useState<string | null>(null);
  const [isModalOpen,       setIsModalOpen]       = useState(false);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const selectedCourse = courseList.find((c) => c.courseId === selectedCourseId);

  // Fetch course list on mount
  useEffect(() => {
    const token = getAuthToken();
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/courses", {
      headers: {
        "Content-Type": "application/json",
        Authorization:  `Bearer ${token}`,
        "x-user-role":  role,
      },
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) setCourseList(res.data);
        else setCourseListError(res.message || "Failed to load courses.");
      })
      .catch(() => setCourseListError("Network error while loading courses."));
  }, []);

  const fetchPrereqs = useCallback(async () => {
    if (!selectedCourseId) {
      setPrereqs([]);
      return;
    }
    setLoading(true);
    setPrereqsError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(
        `/api/course-prerequisites?courseId=${selectedCourseId}`,
        {
          headers: {
            "Content-Type": "application/json",
            Authorization:  `Bearer ${token}`,
            "x-user-role":  role,
          },
        }
      );

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setPrereqs(result.data);
      } else {
        setPrereqs([]);
        setPrereqsError(result.message || "Failed to load prerequisites.");
      }
    } catch (err) {
      console.error("Failed to fetch course prerequisites", err);
      setPrereqs([]);
      setPrereqsError("Network error while loading prerequisites.");
    } finally {
      setLoading(false);
    }
  }, [selectedCourseId]);

  useEffect(() => {
    fetchPrereqs();
  }, [fetchPrereqs]);

  const handleDelete = async (courseId: number, prerequisiteCourseId: number) => {
    if (!confirm("Remove this prerequisite? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(
        `/api/course-prerequisites?courseId=${courseId}&prerequisiteCourseId=${prerequisiteCourseId}`,
        {
          method:  "DELETE",
          headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
        }
      );

      const result = await res.json();
      if (res.ok && result.success) {
        fetchPrereqs();
      } else {
        alert(result.message || "Unable to remove this prerequisite.");
      }
    } catch {
      alert("Network error while removing the prerequisite.");
    }
  };

  // Stable reference for modal's filter — prevents spurious course refetches
  const existingPrereqIds = useMemo(
    () => prereqs.map((p) => p.prerequisiteCourseId),
    [prereqs]
  );

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <GitMerge size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Course Prerequisites</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage prerequisite relationships between courses
            </p>
          </div>
        </div>
        <button
          onClick={() => {
            if (!selectedCourseId) {
              alert("Please select a course first.");
              return;
            }
            setIsModalOpen(true);
          }}
          disabled={!selectedCourseId}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
        >
          <Plus size={16} />
          <span>Add Prerequisite</span>
        </button>
      </div>

      {courseListError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{courseListError}</span>
        </div>
      )}

      {/* Course Selector */}
      <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <label className="block text-[12px] font-bold text-gray-600 mb-2 uppercase tracking-wider">
          Select Course *
        </label>
        <select
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(Number(e.target.value))}
          className="w-full max-w-md px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value={0} disabled>Select a course to manage its prerequisites</option>
          {courseList.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {c.code} — {c.name}{!c.isActive ? " (Inactive)" : ""}
            </option>
          ))}
        </select>
        {selectedCourse && (
          <p className="text-[11px] text-gray-400 mt-2">
            {prereqs.length} prerequisite{prereqs.length !== 1 ? "s" : ""} defined
          </p>
        )}
      </div>

      {/* Prerequisites Table */}
      {selectedCourseId > 0 && (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-[14px] font-bold text-gray-950">
              Prerequisites for{" "}
              <span className="text-[#3B96FF]">{selectedCourse?.code ?? "..."}</span>
            </h3>
            <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
              Total: {prereqs.length}
            </span>
          </div>

          {prereqsError && (
            <div className="flex items-start gap-2.5 p-3.5 mb-4 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{prereqsError}</span>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
              Loading prerequisites...
            </div>
          ) : prereqs.length === 0 && !prereqsError ? (
            <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
              No prerequisites defined for this course yet.
            </div>
          ) : prereqs.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/70">
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Prerequisite Course</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Type</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                  {prereqs.map((p) => (
                    <tr
                      key={`${p.courseId}-${p.prerequisiteCourseId}`}
                      className="hover:bg-gray-50/60 transition-colors group"
                    >
                      <td className="py-3.5 px-4">
                        <span className="text-[#3B96FF] font-bold text-[14px] block">
                          {p.prerequisiteCourse?.code ?? "—"}
                        </span>
                        <span className="text-[11px] text-gray-400 block font-normal">
                          {p.prerequisiteCourse?.name ?? "—"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${COURSE_TYPE_COLORS[p.prerequisiteCourse?.courseType ?? ""] ?? ""}`}>
                          {COURSE_TYPE_LABELS[p.prerequisiteCourse?.courseType ?? ""] ?? p.prerequisiteCourse?.courseType ?? "—"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {p.prerequisiteCourse?.isActive ? (
                          <span className="text-emerald-600 bg-emerald-50 border border-emerald-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full inline-block">
                            Active
                          </span>
                        ) : (
                          <span className="text-red-500 bg-red-50 border border-red-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full inline-block">
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => handleDelete(p.courseId, p.prerequisiteCourseId)}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}

      {selectedCourseId > 0 && (
        <CoursePrerequisiteFormModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSuccess={fetchPrereqs}
          courseId={selectedCourseId}
          existingPrereqIds={existingPrereqIds}
        />
      )}
    </div>
  );
}