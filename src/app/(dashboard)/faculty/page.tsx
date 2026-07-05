"use client";

import React, { useState, useEffect, useCallback } from "react";
import FacultyFormModal from "@/components/faculty/FacultyFormModal";
import { Users, Plus, Trash2, Edit } from "lucide-react";

interface Faculty {
  facultyId:      number;
  employeeCode:   string;
  fullName:       string;
  designation:    string | null;
  maxWeeklyHours: number;
  facultyType:    "permanent" | "visiting" | "contractual";
  isActive:       boolean;
  user?: {
    userId:   number;
    email:    string;
    isActive: boolean;
  };
  workloadPolicy?: {
    maxWeeklyHours:   number | null;
    maxCoursesPerSem: number | null;
    contractEnd:      string | null;
  } | null;
  facultyDepartments?: Array<{
    isPrimary:  boolean;
    department: { departmentId: number; name: string; code: string };
  }>;
  _count?: {
    courseExpertise:          number;
    facultyDepartments:       number;
    availability:             number;
    timetableEntries:         number;
    sectionCourseAssignments: number;
  };
}

const FACULTY_TYPE_COLORS: Record<string, string> = {
  permanent:   "bg-emerald-50 text-emerald-600 border-emerald-100",
  visiting:    "bg-blue-50 text-blue-600 border-blue-100",
  contractual: "bg-amber-50 text-amber-600 border-amber-100",
};

const FACULTY_TYPE_LABELS: Record<string, string> = {
  permanent:   "Permanent",
  visiting:    "Visiting",
  contractual: "Contractual",
};

export default function FacultyPage() {
  const [faculty,        setFaculty]        = useState<Faculty[]>([]);
  const [loading,        setLoading]        = useState(true);
  const [isModalOpen,    setIsModalOpen]    = useState(false);
  const [selectedFaculty, setSelectedFaculty] = useState<Faculty | null>(null);

  const getAuthToken = () => {
    if (typeof window === "undefined") return "";
    const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
    return match ? match[2] : "";
  };

  const fetchFaculty = useCallback(async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch("/api/faculty", {
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
      });

      const result = await res.json();
      if (result.success && Array.isArray(result.data)) {
        setFaculty(result.data);
      } else {
        setFaculty([]);
      }
    } catch (err) {
      console.error("Failed to fetch faculty", err);
      setFaculty([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFaculty();
  }, [fetchFaculty]);

  const toggleActive = async (member: Faculty) => {
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/faculty?id=${member.facultyId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization:  `Bearer ${token}`,
          "x-user-role":  role,
        },
        body: JSON.stringify({ isActive: !member.isActive }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchFaculty();
      } else {
        alert(result.message || "Failed to update faculty status.");
      }
    } catch {
      alert("Network error while updating faculty status.");
    }
  };

  const handleDelete = async (facultyId: number) => {
    if (!confirm("Delete this faculty member? Their login account will be deactivated. This cannot be undone.")) return;
    try {
      const token = getAuthToken();
      const role  = localStorage.getItem("role") || "ADMIN";

      const res = await fetch(`/api/faculty?id=${facultyId}`, {
        method:  "DELETE",
        headers: { Authorization: `Bearer ${token}`, "x-user-role": role },
      });

      const result = await res.json();
      if (res.ok && result.success) {
        fetchFaculty();
      } else {
        alert(result.message || "Unable to delete this faculty member.");
      }
    } catch {
      alert("Network error while deleting the faculty member.");
    }
  };

  // Resolve effective max hours (policy override takes precedence)
  const effectiveHours = (member: Faculty) =>
    member.workloadPolicy?.maxWeeklyHours ?? member.maxWeeklyHours;

  // Get primary department name
  const primaryDept = (member: Faculty) =>
    member.facultyDepartments?.find((fd) => fd.isPrimary)?.department;

  return (
    <div className="space-y-8 text-gray-700">

      {/* Header */}
      <div className="flex items-center justify-between bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)]">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#E6F2FF] rounded-xl text-[#3B96FF]">
            <Users size={22} />
          </div>
          <div>
            <h2 className="text-[16px] font-bold text-gray-950">Faculty</h2>
            <p className="text-[12px] text-gray-400 font-medium">
              Manage faculty members, workload limits, and department assignments
            </p>
          </div>
        </div>
        <button
          onClick={() => { setSelectedFaculty(null); setIsModalOpen(true); }}
          className="bg-[#3B96FF] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl shadow-[0_4px_12px_rgba(59,150,255,0.15)] hover:bg-[#2585FA] transition-all flex items-center gap-2"
        >
          <Plus size={16} />
          <span>Add Faculty</span>
        </button>
      </div>

      {/* Table */}
      <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-[0_4px_24px_rgba(0,0,0,0.01)] overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-gray-950">Faculty Registry</h3>
          <span className="text-[11px] font-bold text-[#3B96FF] bg-[#E6F2FF] px-2.5 py-1 rounded-full">
            Total: {faculty.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-[12px] text-gray-400 font-medium">
            Loading faculty...
          </div>
        ) : faculty.length === 0 ? (
          <div className="text-center py-16 text-gray-400 font-medium border-2 border-dashed border-gray-100 rounded-xl bg-gray-50/50">
            No faculty members found. Add one to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/70">
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Faculty Member</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider">Department</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Type</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Max Hrs/Week</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Expertise</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-center">Status</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-gray-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-[13px] font-semibold text-gray-700">
                {faculty.map((member) => {
                  const dept = primaryDept(member);
                  return (
                    <tr key={member.facultyId} className="hover:bg-gray-50/60 transition-colors group">
                      <td className="py-3.5 px-4">
                        <span className="text-[#3B96FF] font-bold text-[14px] block">{member.fullName}</span>
                        <span className="text-[11px] text-gray-400 block font-normal">
                          {member.employeeCode}
                          {member.designation && ` · ${member.designation}`}
                        </span>
                        <span className="text-[11px] text-gray-300 block font-normal">{member.user?.email}</span>
                      </td>
                      <td className="py-3.5 px-4">
                        {dept ? (
                          <>
                            <span className="text-[12px] font-bold text-gray-700 block">{dept.code}</span>
                            <span className="text-[11px] text-gray-400 font-normal">{dept.name}</span>
                          </>
                        ) : (
                          <span className="text-[11px] text-gray-300 font-normal">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border inline-block ${FACULTY_TYPE_COLORS[member.facultyType] ?? ""}`}>
                          {FACULTY_TYPE_LABELS[member.facultyType] ?? member.facultyType}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                          {effectiveHours(member)}h
                        </span>
                        {member.workloadPolicy?.maxWeeklyHours !== null &&
                         member.workloadPolicy?.maxWeeklyHours !== undefined && (
                          <span className="text-[10px] text-gray-400 block font-normal mt-0.5">(policy override)</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="text-[12px] text-gray-700 font-bold bg-gray-50 border border-gray-100 px-2.5 py-0.5 rounded-lg inline-block">
                          {member._count?.courseExpertise ?? 0} courses
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button onClick={() => toggleActive(member)}>
                          {member.isActive ? (
                            <span className="text-emerald-600 bg-emerald-50 border border-emerald-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">
                              Active
                            </span>
                          ) : (
                            <span className="text-red-500 bg-red-50 border border-red-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center justify-center max-w-[75px] mx-auto">
                              Inactive
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-1">
                        <button
                          onClick={() => { setSelectedFaculty(member); setIsModalOpen(true); }}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-[#3B96FF] opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          onClick={() => handleDelete(member.facultyId)}
                          className="p-1.5 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FacultyFormModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setSelectedFaculty(null); }}
        onSuccess={fetchFaculty}
        facultyToEdit={selectedFaculty}
      />
    </div>
  );
}