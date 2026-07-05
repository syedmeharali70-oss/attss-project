"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import FacultyExpertiseFormModal from "@/components/faculty-course-expertise/FacultyExpertiseFormModal";
import { BadgeCheck, Plus, Trash2, AlertCircle } from "lucide-react";

interface FacultyOption {
  facultyId:    number;
  employeeCode: string;
  fullName:     string;
  isActive:     boolean;
}

interface ExpertiseMapping {
  facultyId: number;
  courseId:  number;
  course?: {
    courseId:     number;
    code:         string;
    name:         string;
    courseType:   string;
    creditTheory: number;
    creditLab:    number;
    isActive:     boolean;
  };
}

const COURSE_TYPE_COLORS: Record<string, string> = {
  pure_theory:    "bg-blue-50 text-blue-600 border-blue-100",
  hybrid:         "bg-purple-50 text-purple-600 border-purple-100",
  pure_practical: "bg-orange-50 text-orange-600 border-orange-100",
  short_course:   "bg-gray-50 text-gray-600 border-gray-100",
};

const COURSE_TYPE_LABELS: Record<string, string> = {
  pure_theory:    "Theory",
  hybrid:         "Hybrid",
  pure_practical: "Practical",
  short_course:   "Short",
};

export default function FacultyCourseExpertisePage() {
  const [facultyList,        setFacultyList]        = useState<FacultyOption[]>([]);
  const [facultyListError,   setFacultyListError]   = useState<string | null>(null);
  const [selectedFacultyId,  setSelectedFacultyId]  = useState<number>(0);
  const [mappings,           setMappings]           = useState<ExpertiseMapping[]>([]);
  const [loading,            setLoading]            = useState(false);
  const [mappingsError,      setMappingsError]      = useState<string | null>(null);
  const [isModalOpen,        setIsModalOpen]        = useState(false);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const selectedFaculty = facultyList.find((f) => f.facultyId === selectedFacultyId);

  // Fetch faculty for the selector on mount
  useEffect(() => {
    const token = getAuthToken();
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/faculty", {
      headers: {
        "Content-Type": "application/json",
        Authorization:  `Bearer ${token}`,
        "x-user-role":  role,
      },
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) {
          setFacultyList(res.data);
        } else {
          setFacultyListError(res.message || "Failed to load faculty list.");
        }
      })
      .catch(() => setFacultyListError("Network error while loading faculty list."));
  }, []);

  const fetchMappings = useCallback(async () => {
    if (!selectedFacultyId) {
      setMappings([]);
      return;
    }
    setLoading(true);
    setMappingsError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/faculty-course-expertise?facultyId=${selectedFacultyId}`, {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setMappings(result.data);
      } else {
        setMappings([]);
        setMappingsError(result.message || "Failed to load course expertise.");
      }
    } catch (err) {
      console.error("Failed to fetch faculty course expertise", err);
      setMappings([]);
      setMappingsError("Network error while loading course expertise.");
    } finally {
      setLoading(false);
    }
  }, [selectedFacultyId]);

  useEffect(() => {
    fetchMappings();
  }, [fetchMappings]);

  const handleDelete = async (courseId: number) => {
    if (!confirm("Remove this course expertise? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(
        `/api/faculty-course-expertise?facultyId=${selectedFacultyId}&courseId=${courseId}`,
        {
          method:  "DELETE",
          headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
        }
      );

      const result = await res.json();
      if (res.ok && result.success) {
        fetchMappings();
      } else {
        alert(result.message || "Unable to remove this expertise.");
      }
    } catch {
      alert("Network error while removing the expertise.");
    }
  };

  // Memoized so the array reference is stable across renders unless the
  // underlying mapping data actually changes — prevents the modal's fetch
  // effect (keyed on this array) from refiring on unrelated page re-renders.
  const existingCourseIds = useMemo(
    () => mappings.map((m) => m.courseId),
    [mappings]
  );

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <BadgeCheck size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Faculty Course Expertise</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage which courses each faculty member is qualified to teach
            </p>
          </div>
        </div>
        <button
          onClick={() => {
            if (!selectedFacultyId) {
              alert("Please select a faculty member first.");
              return;
            }
            setIsModalOpen(true);
          }}
          disabled={!selectedFacultyId}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
        >
          <Plus size={16} />
          <span>Add Expertise</span>
        </button>
      </div>

      {facultyListError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{facultyListError}</span>
        </div>
      )}

      {/* Faculty Selector */}
      <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <label className="block text-[12px] font-bold text-gray-600 mb-2 uppercase tracking-wider">
          Select Faculty Member *
        </label>
        <select
          value={selectedFacultyId}
          onChange={(e) => setSelectedFacultyId(Number(e.target.value))}
          className="w-full max-w-md px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value={0} disabled>Select a faculty member</option>
          {facultyList.map((f) => (
            <option key={f.facultyId} value={f.facultyId}>
              {f.employeeCode} — {f.fullName}{!f.isActive ? " (Inactive)" : ""}
            </option>
          ))}
        </select>
      </div>

      {/* Expertise Table */}
      {selectedFacultyId > 0 && (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-[14px] font-bold text-gray-950">Course Expertise</h3>
            <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
              Total: {mappings.length}
            </span>
          </div>

          {mappingsError && (
            <div className="flex items-start gap-2.5 p-3.5 mb-4 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{mappingsError}</span>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
              Loading course expertise...
            </div>
          ) : mappings.length === 0 && !mappingsError ? (
            <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
              No course expertise recorded for this faculty member yet.
            </div>
          ) : mappings.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/70">
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Course</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Type</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Credits</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                  {mappings.map((m) => (
                    <tr key={`${m.facultyId}-${m.courseId}`} className="hover:bg-gray-50/60 transition-colors group">
                      <td className="py-3.5 px-4">
                        <span className="text-[#3B96FF] font-bold text-[14px] block">{m.course?.code}</span>
                        <span className="text-[11px] text-gray-400 block font-normal">{m.course?.name}</span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${COURSE_TYPE_COLORS[m.course?.courseType ?? ""] ?? ""}`}>
                          {COURSE_TYPE_LABELS[m.course?.courseType ?? ""] ?? m.course?.courseType}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="text-[12px] text-gray-700 font-medium">
                          {m.course?.creditTheory}T
                          {(m.course?.creditLab ?? 0) > 0 && ` + ${m.course?.creditLab}L`}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {m.course?.isActive ? (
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
                          onClick={() => handleDelete(m.courseId)}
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

      {selectedFacultyId > 0 && (
        <FacultyExpertiseFormModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSuccess={fetchMappings}
          facultyId={selectedFacultyId}
          existingCourseIds={existingCourseIds}
        />
      )}
    </div>
  );
}