"use client";

import React, { useState, useEffect, useCallback } from "react";
import SectionCourseAssignmentFormModal from "@/components/section-course-assignments/SectionCourseAssignmentFormModal";
import { BookOpen, Plus, Trash2, Edit, AlertCircle } from "lucide-react";

interface SectionCourseAssignment {
  assignmentId:          number;
  sessionId:             number;
  sectionId:             number;
  courseId:              number;
  facultyId:             number | null;
  roomId:                number | null;
  isElective:            boolean;
  isRepeat:              boolean;
  respectsFacultyPolicy: boolean;
  overrideNotes:         string | null;
  createdAt:             string;
  session?: {
    sessionId: number;
    status:    string;
    algorithm: string;
    term?: { label: string };
  };
  section?: {
    sectionId:      number;
    sectionLabel:   string;
    semesterNumber: number;
    curriculum?: { program?: { code: string; name: string } };
  };
  course?: {
    courseId:   number;
    code:       string;
    name:       string;
    courseType: string;
    isActive:   boolean;
  };
  faculty?: {
    facultyId:    number;
    employeeCode: string;
    fullName:     string;
  } | null;
  room?: {
    roomId:     number;
    roomNumber: string;
    building?:  { code: string };
  } | null;
}

const STATUS_COLORS: Record<string, string> = {
  pending:   "bg-gray-50 text-gray-600 border-gray-200",
  running:   "bg-blue-50 text-blue-600 border-blue-200",
  completed: "bg-emerald-50 text-emerald-600 border-emerald-100",
  failed:    "bg-red-50 text-red-500 border-red-100",
  published: "bg-purple-50 text-purple-600 border-purple-100",
};

export default function SectionCourseAssignmentsPage() {
  const [assignments,      setAssignments]      = useState<SectionCourseAssignment[]>([]);
  const [loading,          setLoading]          = useState(true);
  const [fetchError,       setFetchError]       = useState<string | null>(null);
  const [isModalOpen,      setIsModalOpen]      = useState(false);
  const [selectedAssignment, setSelectedAssignment] = useState<SectionCourseAssignment | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchAssignments = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/section-course-assignments", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setAssignments(result.data);
      } else {
        setAssignments([]);
        setFetchError(result.message || "Failed to load assignments.");
      }
    } catch (err) {
      console.error("Failed to fetch section course assignments", err);
      setAssignments([]);
      setFetchError("Network error while loading assignments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAssignments();
  }, [fetchAssignments]);

  const isEditable = (a: SectionCourseAssignment): boolean =>
    a.session?.status !== 'running' && a.session?.status !== 'published';

  const handleDelete = async (assignmentId: number) => {
    if (!confirm("Delete this assignment? This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/section-course-assignments?id=${assignmentId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchAssignments();
      } else {
        alert(result.message || "Unable to delete this assignment.");
      }
    } catch {
      alert("Network error while deleting the assignment.");
    }
  };

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <BookOpen size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Section Course Assignments</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Pre-generation input for scheduling — assign courses to sections with optional faculty and room hints
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedAssignment(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Add Assignment</span>
        </button>
      </div>

      {fetchError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl text-[12px] font-medium bg-red-50 text-red-600 border border-red-100">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Assignment Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total: {assignments.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading assignments...
          </div>
        ) : assignments.length === 0 && !fetchError ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No assignments yet. Create assignments before running the generator.
          </div>
        ) : assignments.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Session</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Section</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Course</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Faculty Hint</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Room Hint</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Flags</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {assignments.map((a) => (
                  <tr key={a.assignmentId} className="hover:bg-gray-50/60 transition-colors group">
                    <td className="py-3.5 px-4">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-block mb-0.5 ${STATUS_COLORS[a.session?.status ?? ""] ?? ""}`}>
                        {a.session?.status ?? "?"}
                      </span>
                      <span className="text-[11px] text-gray-500 block font-normal">
                        {a.session?.term?.label ?? `Session #${a.sessionId}`}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-[12px] font-bold text-gray-700 block">
                        {a.section?.curriculum?.program?.code}-Sem{a.section?.semesterNumber}{a.section?.sectionLabel}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-[#3B96FF] font-bold block">{a.course?.code ?? "—"}</span>
                      <span className="text-[11px] text-gray-400 font-normal">{a.course?.name ?? "—"}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      {a.faculty ? (
                        <span className="text-[12px] text-gray-700 font-medium">{a.faculty.fullName}</span>
                      ) : (
                        <span className="text-[11px] text-gray-300 font-medium">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {a.room ? (
                        <span className="text-[12px] text-gray-700 font-medium">
                          {a.room.building?.code}-{a.room.roomNumber}
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-300 font-medium">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                    <div className="flex items-center justify-center gap-1 flex-wrap">
                        {a.isElective && (
                        <span
                            title="Elective — student may opt out"
                            className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-600 border border-amber-100 cursor-default"
                        >
                            E
                        </span>
                        )}
                        {a.isRepeat && (
                        <span
                            title="Repeat — student is retaking this course"
                            className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-orange-50 text-orange-600 border border-orange-100 cursor-default"
                        >
                            R
                        </span>
                        )}
                        {!a.respectsFacultyPolicy && (
                        <span
                            title="Override — faculty workload policy bypassed"
                            className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-red-50 text-red-500 border border-red-100 cursor-default"
                        >
                            OVR
                        </span>
                        )}
                    </div>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1">
                      {isEditable(a) && (
                        <>
                          <button
                            onClick={() => { setSelectedAssignment(a); setIsModalOpen(true); }}
                            className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                          >
                            <Edit size={15} />
                          </button>
                          <button
                            onClick={() => handleDelete(a.assignmentId)}
                            className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <SectionCourseAssignmentFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedAssignment(null); }}
        onSuccess={fetchAssignments}
        assignmentToEdit={selectedAssignment}
      />
    </div>
  );
}