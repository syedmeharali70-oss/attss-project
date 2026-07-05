"use client";

import React, { useState, useEffect, useCallback } from "react";
import CurriculumCourseFormModal from "@/components/curriculum-courses/CurriculumCourseFormModal";
import { ListChecks, Plus, Trash2, Edit } from "lucide-react";

interface CurriculumOption {
  curriculumId:  number;
  versionLabel:  string;
  isActive:      boolean;
  program?: {
    name:           string;
    code:           string;
    totalSemesters: number;
  };
}

interface CurriculumCourseMapping {
  curriculumId:   number;
  courseId:       number;
  semesterNumber: number;
  isElective:     boolean;
  course?: {
    courseId:      number;
    code:          string;
    name:          string;
    courseType:    string;
    creditTheory:  number;
    creditLab:     number;
    isActive:      boolean;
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

export default function CurriculumCoursesPage() {
  const [curricula,           setCurricula]           = useState<CurriculumOption[]>([]);
  const [selectedCurriculumId, setSelectedCurriculumId] = useState<number>(0);
  const [mappings,             setMappings]             = useState<CurriculumCourseMapping[]>([]);
  const [loading,              setLoading]              = useState(false);
  const [isModalOpen,          setIsModalOpen]          = useState(false);
  const [selectedMapping,      setSelectedMapping]      = useState<CurriculumCourseMapping | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  // Selected curriculum object (for totalSemesters + display)
  const selectedCurriculum = curricula.find((c) => c.curriculumId === selectedCurriculumId);

  // Fetch all curricula for the selector on mount
  useEffect(() => {
    const token = getAuthToken();
    const role  = localStorage.getItem("role") || "ADMIN";

    fetch("/api/curricula", {
      headers: {
        "Content-Type": "application/json",
        Authorization:  `Bearer ${token}`,
        "x-user-role":  role,
      },
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data)) {
          setCurricula(res.data);
        }
      })
      .catch(() => setCurricula([]));
  }, []);

  // Fetch course mappings whenever selected curriculum changes
  const fetchMappings = useCallback(async () => {
    if (!selectedCurriculumId) {
      setMappings([]);
      return;
    }
    setLoading(true);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/curriculum-courses?curriculumId=${selectedCurriculumId}`, {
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
      }
    } catch (err) {
      console.error("Failed to fetch curriculum courses", err);
      setMappings([]);
    } finally {
      setLoading(false);
    }
  }, [selectedCurriculumId]);

  useEffect(() => {
    fetchMappings();
  }, [fetchMappings]);

  const handleDelete = async (courseId: number) => {
    if (!confirm("Remove this course from the curriculum? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(
        `/api/curriculum-courses?curriculumId=${selectedCurriculumId}&courseId=${courseId}`,
        {
          method:  "DELETE",
          headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
        }
      );

      const result = await res.json();
      if (res.ok && result.success) {
        fetchMappings();
      } else {
        alert(result.message || "Unable to remove this course.");
      }
    } catch {
      alert("Network error while removing the course.");
    }
  };

  // IDs of courses already mapped — used to filter the modal dropdown
  const existingCourseIds = mappings.map((m) => m.courseId);

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <ListChecks size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Curriculum Courses</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Map courses to curriculum versions by semester
            </p>
          </div>
        </div>
        <button
          onClick={() => {
            if (!selectedCurriculumId) {
              alert("Please select a curriculum first.");
              return;
            }
            setSelectedMapping(null);
            setIsModalOpen(true);
          }}
          disabled={!selectedCurriculumId}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2 disabled:bg-blue-300 disabled:cursor-not-allowed"
        >
          <Plus size={16} />
          <span>Add Course</span>
        </button>
      </div>

      {/* Curriculum Selector */}
      <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <label className="block text-[12px] font-bold text-gray-600 mb-2 uppercase tracking-wider">
          Select Curriculum *
        </label>
        <select
          value={selectedCurriculumId}
          onChange={(e) => setSelectedCurriculumId(Number(e.target.value))}
          className="w-full max-w-md px-3 py-2.5 rounded-xl border border-gray-200 text-[13px] font-medium bg-white text-gray-700 focus:outline-none focus:border-[#3B96FF] transition-all"
        >
          <option value={0} disabled>Select a curriculum to view its courses</option>
          {curricula.map((c) => (
            <option key={c.curriculumId} value={c.curriculumId}>
              {c.program?.code} — {c.versionLabel}{c.isActive ? " (Active)" : " (Inactive)"}
            </option>
          ))}
        </select>
        {selectedCurriculum && (
          <p className="text-[11px] text-gray-400 mt-2">
            {selectedCurriculum.program?.name} · {selectedCurriculum.program?.totalSemesters} semesters
          </p>
        )}
      </div>

      {/* Mappings Table */}
      {selectedCurriculumId > 0 && (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-[14px] font-bold text-gray-950">Mapped Courses</h3>
            <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
              Total: {mappings.length}
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
              Loading course mappings...
            </div>
          ) : mappings.length === 0 ? (
            <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
              No courses mapped to this curriculum yet. Add one to get started.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/70">
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Course</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Type</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Credits</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Semester</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Elective</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                    <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                  {mappings.map((m) => (
                    <tr key={`${m.curriculumId}-${m.courseId}`} className="hover:bg-gray-50/60 transition-colors group">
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
                        <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                          Sem {m.semesterNumber}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {m.isElective ? (
                          <span className="text-amber-600 bg-amber-50 border border-amber-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full inline-block">
                            Elective
                          </span>
                        ) : (
                          <span className="text-gray-500 bg-gray-50 border border-gray-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full inline-block">
                            Mandatory
                          </span>
                        )}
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
                      <td className="py-3.5 px-4 text-right space-x-1">
                        <button
                          onClick={() => { setSelectedMapping(m); setIsModalOpen(true); }}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Edit size={15} />
                        </button>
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
          )}
        </div>
      )}

      {selectedCurriculumId > 0 && (
        <CurriculumCourseFormModal
          isOpen={isModalOpen}
          onClose={() => { setIsModalOpen(false); setSelectedMapping(null); }}
          onSuccess={fetchMappings}
          curriculumId={selectedCurriculumId}
          totalSemesters={selectedCurriculum?.program?.totalSemesters ?? 8}
          existingCourseIds={existingCourseIds}
          mappingToEdit={selectedMapping}
        />
      )}
    </div>
  );
}